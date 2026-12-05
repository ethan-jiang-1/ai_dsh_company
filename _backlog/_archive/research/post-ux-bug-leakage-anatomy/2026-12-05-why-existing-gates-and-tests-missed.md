---
topic: post-ux-bug-leakage-anatomy
intent: 逐层审计现有 72 门禁、307 Spec、面板 generator、静态审计与 CI 车道，用源码铁证回答「为什么全绿状态下仍漏放 144 个 Bug」
---

# 防线穿透审计：为什么 72 个门禁 + 307 份 Spec 全绿，仍漏出 144 个 Bug？

如果我们只看资产台账（`tests/CENSUS.generated.md`），本仓的防御体系堪称豪华：**72 个结构门禁**、**307 份 keyless spec**、**20 条冒烟车道**、**18 份门禁自测**、**TS AST 静态审计 R1–R5**、**`oxlint`**、**`pre-push` 增量覆盖**、**5 场景 keyless replay**。

但把现有防线逐层拆开、对照 `BUG-400`–`BUG-543` 的真实穿透路径，会发现 **7 个系统性盲区（其中 3 个甚至是防线自身制造的「假安全感」）**。

---

## 盲区一：门禁重心严重错配 —— 68.1% 的门禁在守「仓库簿记」，产品运行时契约几乎空白

全量盘点 `checks/gates/` 下全部 **72 个**结构门禁（`pnpm verify`）：

| 门禁类别 | 数量 | 占比 | 代表门禁 | 能否捕获 `BUG-400`–`543`？ |
|---|---:|---:|---|---|
| 仓库 / Git / 安全 / Vendor / 脚本元信息 / 测试元规则 | 27 | **37.5%** | `script-triggers`、`naming-contract`、`gate-wiring`、`vendor-pin`、`tracked-*`、`surface-coverage` | 仅极少数环境/结构类 |
| 文档 / 链接 / 导航 / UTF-8 字节预算 | 13 | **18.1%** | `md-links`、`doc-budget`、`bare-path`、`nav-count-claims`、`retired-*` | 0 |
| Notes / Backlog / 流程治理 | 9 | **12.5%** | `notes-format`、`notes-supersession`、`backlog-liveness`、`fix-evidence`、`guard-red-record` | 0（全是事后记账规则） |
| **小计：元治理 / 簿记门禁** | **49** | **68.1%** | — | **几乎不挡产品运行时缺陷** |
| Pack / Content / Preset / Replay / UI 金样静态结构 | 23 | 31.9% | `presets`、`pack-shape`、`content-single-home`、`replay-fixture-freshness`、`ui-expected-freshness` | 仅挡静态内容/清单漂移 |

**反思**：
- 72 个门禁全绿给团队带来了极强的**心理安全幻觉**（「门禁这么严应该稳了」），但实际上**三分之二以上的门禁都在维护仓库秩序、文档与流程合宪性**。
- `policy.md §P2` 给门禁总数设了上限（`MAX_GATES = 74`），这本身是正确的防膨胀机制——但因为 49 个槽位已被簿记门占满，产品核心运行面（客户端交互、Host 运行时契约、CSS 级联）反而几乎没有结构性硬闸。

---

## 盲区二：「自洽幻觉替身」+ 1,126 处测试类型逃逸，彻底击穿了 TypeScript 与「零 `vi.mock`」纪律

`docs/testing.md §3.2` 明确规定「keyless 层零未白名单模块 `vi.mock`」，且代码库中 `as any` 已被清零（0 处）。听起来很严格——但实盘全仓 AST/正则扫描揭示了惊人的绕过现实：

| 扫描目录 | 文件数 | `as any` | `as never` | `as unknown as` | `Record<string, unknown>` | 类型擦除合计 | `@deepseek-ai/*` 类型导入 |
|---|---:|---:|---:|---:|---:|---:|---:|
| `packages/company-pack/src/` | 178 | 0 | 13 | **84** | **77** | **174** | 247 |
| `tests/` | 316 | 0 | **657** | **304** | **165** | **1,126** | 129 |

**触目惊心的重叠**：类型逃逸最密集的文件，**与 `BUG-400`–`543` 的 Top 缺陷热点文件几乎一一重合**：
- 源码侧：`company-hq.tsx`（10 `as unknown as` + 10 `Record<string, unknown>`，命中 **12 个 bug**）、`AttentionTab.tsx`（9 + 7）、`workspace-text.ts`（8）、`for-each-agent.ts`（8）、`index.ts`（5，命中 **12 个 bug**）。
- 测试侧：`company-hq.spec.ts`（38 `as unknown as` + 10 `Record<string, unknown>`，仅 1 处 vendor 类型导入）、`company-turn-tail.spec.ts`（27，**0 处** vendor 类型导入）、`signoff-card.spec.ts`（25）、`ambient-chrome.spec.ts`（23 + 9，**0 处** vendor 类型导入）、`compliance-guards.spec.ts`（21）、`attention-tab.spec.ts`（21 `Record<string, unknown>`，**0 处** vendor 类型导入）。
- 而 `checks/lib/company-static-audit.mjs` 的 R3（`no-type-escape`）**只阻断 `src/` 里的 `undefined/null as never`**，既不扫 `tests/`，也不阻断 `as unknown as` 与 `Record<string, unknown>`！

**为什么这直接制造了 26+ 个上游契约 P0/P1 逃逸（含 `BUG-432` P0、`BUG-523` P0）？**
因为**「禁了模块级 `vi.mock`，却放任了参数注入的无类型假对象」**，形成了完整的**自洽幻觉闭环**：
1. **`BUG-432`（P0）**：`attention.ts` 猜测上游 `tool/result` 有顶层 `data.callId` 及影子事件 `user-questions/answered`；`attention.spec.ts` 用手写假对象喂同样形状的数据 → `typecheck` 绿、`vitest` 绿、覆盖率 100% → 一上真机所有已答问询永久挂死待办。
2. **`BUG-473`（P1）**：`workspace-text.ts` 与 `attention-history.ts` 把服务端 DTO 的 `parentSessionId` 写进客户端 `byId` 消费逻辑（真实 `vendor/dsh` 客户端 store 字段为 `parentId`）；单测直接传 `{ parentSessionId }` + 类型逃逸 → 完美自洽假绿。
3. **`BUG-533`（P1）**：`HqCultivationWorkshop` 把 `binding.session.rename` 解构出来离体调用，在真实 `vendor/dsh` `Session.prototype.rename` 上因 `this === undefined` 必抛 `TypeError` 并被 `.catch(() => {})` 静默吞掉；单测注入 `vi.fn()` 不依赖 `this` → 完美假绿。
4. **`BUG-540`（P1）**：`AttentionTab` 与 `CompanyHqPage` 传裸字符串 `childId` 给 `uiWorkspace.openSession(childId)`，真实 `SessionManager.retain` 抛 `unknown session`；单测 `openSession: vi.fn()` 来者不拒 → 完美假绿。
5. 同源连坐：`BUG-417`（`event.surface`）、`BUG-423`（`user-questions/request`）、`BUG-500`（字符串 `event.time` vs 真实数值 `at`）、`BUG-515`（`interrupt_agent` 的 `args.name` vs 真实 `args.target`）、`BUG-524`（`spawn_teammate` 不存在的 `member.id`）、`BUG-526`（fork 会话的 `inheritedEventCount` 前缀）、`BUG-458`（空会话 `past cursor -1`）。

> **本质教训**：`vi.mock` 不是唯一的假测试源头；**用本地影子接口 + `as never` / `as unknown as` 捏造 `vendor/dsh` 的数据结构和实例行为，本质上是在测试开发者脑中的「假 DSH」**。

---

## 盲区三：「名义原生、实质绕壳」—— 12-03 刚落地的两件前道守卫都被实盘击穿

12-03 的 `front-loaded-escape-prevention` 是非常正确的方向，但次日（12-04）立刻暴露了**实现层绕壳**导致的漏放：

### 铁证 1：`company-panel-contract-generator.spec.ts` 绕过真实 `SlotRenderer`，亲手掩盖了 `BUG-483`

对照 `tests/client/company-panel-contract-generator.spec.ts:272-285` 与真实 DSH `vendor/dsh/packages/client/ui-renderer/src/client/scoped-slots.tsx:639`：
- **真实 DSH 行为**：`renderEntry` 按 `{ ...kit, ...injected }` 展开 props——因此插件 `baseHubInject` 手动塞入的静态引用 `t: data.t`（来自 `ctx.locale.bind`）**覆盖**了槽位随语言热切动态换引用的 `kit.t`，直接导致右栏 `ArchiveHubTab` / `DeliverablesTab` 热切语言失灵（`BUG-483`）。
- **Generator 的写法**：它只用 `createClientTest` 取出了 `slots.entries(slot)`，随后**没有经由真实 `SlotRenderer` 渲染**，而是自己手拼了 `buildPanelProps`：
  ```ts
  return {
    ...,
    ...injected,
    ...hookProps,
    t: options.t, // ← 写在了 ...injected 之后！强行用新 t 覆盖了有 bug 的 injected.t！
  }
  ```
- 同时，`buildPanelProps` 还把 `renderSlot`、`renderFactorySlot`、`useProjection` 全部 stub 成空函数，且夹具只有 1 个工作区、1 个公司会话、0 个 `standard` 会话、0 个子代理、没有 `keepMounted` 切换保留态——于是 `BUG-483`（热切语言）、`BUG-489`（`MotionDossierTab` 切动议不重置）、`BUG-517`（`DeliverablesTab` 切会话不重置筛选）全部从它眼皮底下溜走。

### 铁证 2：`tool-surface-consistency.spec.ts` 仅做反引号词法扫描，漏掉语义承诺与跨契约字段漂移

`tests/presets/tool-surface-consistency.spec.ts:256` 只匹配反引号内的精确工具名（`` `([a-z][a-z0-9_]*)` ``），因此 12-04 同日即漏放：
- **`BUG-496`**：`worker-researcher` 写的是自然语言 `"search past sessions"` / `"session id"`（未反引号点名 `session_search`）；
- **`BUG-520`**：`quality-loop` 技能写的是 `node ... verdict-hash.mjs` 与 shell 动态测试（未反引号点名 `bash`）；
- **`BUG-519`**：`content/AGENTS.md` 教成员在 `meta.md` 写 `type:` 而非 `productType:`——这是**手册示例与 `requirements-check.ts` 解析器之间没有可执行样例对账（Doc-as-Test）**导致的，工具名扫描根本看不见。

---

## 盲区四：「单世界假设」—— 缺少 6 大正交环境维度矩阵

无论是写功能代码还是写单测，默认心智模型都是一个**极度简化的单世界**：
> 「启动主工作区 + 顶层 Lead 公司角色会话 + 未归档 + 创建后永不切 preset / 不 `cd` / 不热切语言 + 无 symlink 的理想 POSIX 盘 + 1440px 暗色宽屏」

但真实世界是 **6 个正交维度的笛卡尔积**。只要新功能漏掉其中任意一维，就会在探索测试中成片爆雷：

| 正交维度 | 代码中反复出现的错误假设 | 近期直接穿透的缺陷 |
|---|---|---|
| **D1 非公司 `standard` 会话** | 用「排除 support 黑名单」代替「必须命中公司角色白名单」；UI 槽不判 `isRoleId` | `BUG-417, 439, 446, 448, 455, 470, 532`（7 张） |
| **D2 多工作区 / 次工作区** | 把 `bootWorkspace` 当作全局唯一公司盘；用全局单例 `StartupStore` 或 `sessionList[0]` | `BUG-416, 444, 465, 466, 471, 481, 508, 518`（8 张） |
| **D3 子代理 / Teammate / Fork** | 假定每个会话都是根会话、有 `cwd`、事件从索引 0 开始、`turn/end` 即全部结束 | `BUG-450, 456, 473, 486, 493, 501, 524, 525, 526, 535, 540, 541`（12 张） |
| **D4 运行期状态热变更** | 在 `agent/created` / 组件挂载期把 `agentPreset` / `cwd` / `t` / `wikiRoot` 闭包冻结；`keepMounted: true` 切会话不重置局部 `useState` | `BUG-451, 452, 454, 455, 459, 475, 476, 477, 480, 483, 489, 517, 523(P0), 527(P0), 529, 542`（16 张） |
| **D5 对抗物理文件系统** | 8 个模块各自手写词法 `resolve` / `existsSync`，漏掉逐段 `realpathSync`、macOS `/tmp → /private/tmp` 别名与 APFS 大小写不敏感 | `BUG-429, 467, 497, 507, 508, 512, 513, 527(P0), 528, 530, 536`（11 张） |
| **D6 真浏览器视觉与级联** | `happy-dom` 不算真实 CSS 级联权重、实际渲染色对比度、`390px` 折行裁切、`z-index` 层叠与内嵌 flex 高度 | `BUG-402, 403, 412, 413, 414, 418, 419, 440, 441, 472, 487, 488`（12 张） |

---

## 盲区五：真浏览器车道在全套自动化中实际运行次数为 **0**，且「无人看守看门人」

核查三个自动执行点（`.githooks/pre-push`、`.github/workflows/ci.yml`、`.github/workflows/fresh-clone.yml`）与 `checks/lanes/keyless-lane.mjs`：

1. **`pre-push`**：出于速度考量（`BUG-406/407`），真浏览器车道全部移出 push 热路径，仅打印提醒文字。
2. **`ci.yml`（每次 push / PR）**：`macos-test-and-mount` 仅运行 `preset.entry.mjs` 与 **`client-load.entry.mjs`**。打开 `checks/lanes/client-load.entry.mjs:79-91` 可见，它**只检查三件事**：① 无 `Failed to load plugins` 横幅；② console 无 `failed to apply loader entry`；③ 品牌文本出现。**它不点任何页签、不开 HQ、不切 Light 主题、不缩 `390px`、不切英文、不测斜杠命令、不查对比度**！
3. **`fresh-clone.yml`（每周一）**：第 76 行安装了 Playwright Chromium，第 80 行仍只跑 `client-load.entry.mjs`；第 84 行跑 `node checks/lanes/keyless-lane.mjs --ci`——**没带 `--browser` 参数**！而 `keyless-lane.mjs:44` 写明：`if (asset.kind === 'browser' && !withBrowser) return '... SKIP'`！

**直接后果**：
- 本仓唯一具备真实页面页签/几何/对比度/斜杠验证能力的 **`ui-scene.entry.mjs`（含 `--audit-layout` 与 `--slash-check`），在所有自动 CI 中实际运行次数 = 0**！
- **「看门人」自己静默腐烂无人知晓**：
  - `BUG-531`：12-03 刚交付的 `ui-scene --isolated --slash-check` 确定性在第 1 步崩溃（`no element containing REQ-001`），因为交付时和 CI 里都没真正按隔离态跑通；
  - `BUG-537`：`startWeb()` 默认启 `web` profile 而非 `company`，导致 4 条车道在干净 `company` home 上全挂，仅因开发机残留旧 `profiles/web` 软链才被掩盖；
  - `BUG-538`：11-28 W1 改完右栏结构为 `OpsHubTab`（`作战室` + `role="tab"`）后，`attention-e2e.entry.mjs` 当场失效，却静默坏了整整 7 天直到 12-05 才发现；
  - `BUG-539`：`human-loop-e2e.entry.mjs` 存在差一假绿；`BUG-422/423` 四条审计/诊断脚本长期脱离 v3/v4 布局。

---

## 盲区六：大爆炸 UI 交付 + 神文件耦合 + 补丁式修复的「打地鼠循环」

1. **批量过大击穿认知与评审上限**：11-28 单日 `+6,475` 行（156 文件触碰）、12-04 单提交 `679701f5` `+3,323` 行（42 文件，横跨 Host/Client/Lib/Presets/Eval）。在如此巨大的 diff 上，无论是作者自查还是独立盲审，注意力都会被核心功能路径吸干，几乎不可能逐一核对 6 大正交维度、CSS 级联权重与上游字段拼写。
2. **神文件制造隐性耦合**：`styles.ts`（2,034 行，13 bugs）与 `company-hq.tsx`（1,236 行，12 bugs）把数十个组件的状态、缓存、会话生命周期和样式叠在一起，改 A 伤 B（如 `BUG-449` → `482/484/533/534`）。
3. **补丁惯性（Symptom Patching）取代架构缝收敛**：`companySessionPulse`（15 bugs）、物理路径与 symlink 守卫（19 bugs）都是因为在前 3–4 波里只做局部 `if` 补丁、直到第 5 波才痛下决心收敛成单一架构原语（如 12-05 的 `injectEachAgent` 监听 `'tools/change'` 事件与 `resolvePhysicalPath` + `anchorRoot`）。

---

## 盲区七：虚荣指标的假安心（覆盖率与事后 `BUG-nnn` 瘢痕的局限）

- **高覆盖率 ≠ 高检出率**：`BUG-432`、`BUG-473`、`BUG-483`、`BUG-533`、`BUG-540` 所在代码全都通过了 `pre-push` 增量覆盖（80%/70%）与全量 `coverage-ratchet`——因为用假 mock 跑通自己写错的分支，覆盖率一样是 100%。
- **430 个具名 `BUG-nnn` 单测是「防旧伤的瘢痕组织」，不是「防新伤的免疫系统」**：每轮修完 20–50 个 bug，我们新增 20–50 个精准复现旧伤的 `it('BUG-nnn ...')`；它们确保旧 bug 不回滚，但**只要下一次 UI/UX 改版引入新组件、新投影或新工作流，这 430 条旧伤单测 100% 绿灯放行**。
- **探索式测试为什么战果最丰？** 因为探索式测试天然打破了「自洽假 mock」「单世界假设」「happy-dom 盲区」三重幻想——它把代码直接丢进**真实的 DSH 进程 + 真实 Chromium + 真实/脏工作区 + 真实交互路径**里撞墙。问题不在于探索式测试太强，而在于**我们把探索式测试当成了交付后的救火队，而不是把它的发现能力体系化、低成本化、前移到开发与收口闭环中**。
