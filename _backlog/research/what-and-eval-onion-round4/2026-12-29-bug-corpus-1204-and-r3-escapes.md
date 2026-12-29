---
topic: 全量 1,204 张历史缺陷解剖、23 次 R1–R3 未建卡逃逸与 4 项遥测缺陷
intent: 从 HEAD 0de452e0 的全部冷热缺陷卡、ledger.json、git log 与 AST 正则扫描中还原缺陷真实生成机制，区分已关闭与仍敞开的水龙头
---

# 全量 1,204 张历史缺陷解剖与 R1–R3 逃逸取证（HEAD `0de452e0`）

> 基线：HEAD `0de452e0`（2,936 非 merge commits），100% 一手核对冷热全部 **1,217** 张缺陷卡（盘上 58 已修 + 2 撤回；`ledger.json` 7 个 epoch `parentSha` 经 `git cat-file --batch` 抽出全部 1,157 张冷卡）。

## 一、ID 空间精确对账（`BUG-001..1257`）

| 池 | 数量 | 说明 |
|---|---:|---|
| 已修（`status: 已修`） | **1,204** | 冷归档 1,146（`BUG-007..1197`）+ 盘上热卡 58（`BUG-1198..1257` 除 1241/1247） |
| 撤回 / 非缺陷 | **13** | 冷池 11（`BUG-001..006`、`140/150/288/431/940`）+ 热池 2（`BUG-1241/1247`） |
| 挂起（`suspended_bugs`） | **2** | `BUG-212`（P2，pre-push/release 尾部预算）、`BUG-754`（P1，受 §P0 vendor 锁阻） |
| 活跃未修 | **0** | 下一可用 ID = `BUG-1258` |
| 保留空洞 | **38** | `BUG-717..753`（37）+ `BUG-875`（1） |
| **合计** | **1,257** | `1,204 + 13 + 2 + 0 + 38 = 1,257` |

- **严重级**（N=1,204）：`P0 = 88 (7.3%)`、`P1 = 656 (54.5%)`、`P2 = 460 (38.2%)`。
- **命名守卫覆盖**（`tests/BUG-COVERAGE.generated.md`）：**1,099 / 1,204（91.3%）**（1,080 条标题守卫 + 19 条 `checks/lib/bug-graduation.json`）；105 条未覆盖全部早于 `2026-11-15` 棘轮生效日。
- **爆发波次 vs 日常回归**：51 个开卡日中，23 个高爆发扫描日（≥15 卡/天）产出 **1,068（88.7%）**；Dec 18–25 单周 **427 张（占全史 35.5%，峰值 Dec 23 = 134）**；低频日常（1–4 卡/天）仅 **34（2.8%）**。
- **FixBite 与同族复发**：**614 / 1,204（51.0%）** 引用严格更早的 `BUG-nnn`，其中 **190（15.8%）** 为显性因果回归（前次修复引入/遗漏/绕过/残留），**414（34.4%）** 为同族模板反复修补。

## 二、子系统与真实根因机制分桶（N=1,204）

按主责子系统（互斥）：`src/host/`（含 `src/index.ts`）**383（31.8%）**、`src/client/` **382（31.7%）**、`checks/`+`tools/`+`.github/`+`.githooks/` **240（19.9%）**、`src/lib/` **100（8.3%）**、`release/deploy/docker` **48（4.0%）**、`presets/content` **36（3.0%）**、`probes/` **15（1.2%）**。**合计 25.1%（303/1,204）属于工具/门禁/发布/探针自我制造的缺陷。**

| 根因机制 | 主因数 | 占比 | 核心生成引擎 |
|---|---:|---:|---|
| 1. 测试/门禁/发布/CI 自缺陷 | **267** | 22.2% | 57+ 自研门禁、白名单绕过、`shipped-shape` 漂移（42 缺陷）、脆性夹具 |
| 2. 缺守卫 / 能力面 / 路径边界 | **164** | 13.6% | 手抄工具与命令防线、symlink/大小写/`..` 逃逸（`workspace-fence-rules.ts` 14 P0）、席位回退 |
| 3. UI 状态坍塌 / i18n / 布局 | **164** | 13.6% | `loading/empty/error` 折叠成“全空”、60+ hook 壳、双字典漂移 |
| 4. 重复读模型 / 投影与缓存漂移 | **153** | 12.7% | 多处独立读取同一 Markdown/JSON（catalog/presented/inbox/attention/hub-docs） |
| 5. 异步竞态 / 作用域泄漏 / ABA / 锁 | **128** | 10.6% | `A→B→A` 写回窜态、切换工作区残影、TOCTOU、timer/HMR 泄漏 |
| 6. 字符串/正则/Markdown-as-DB | **115** | 9.6% | **470 条 AST 正则**（R3 不降反升：`444 → 470`）+ 手拼斜杠命令 |
| 7. 缺 Schema / 原型 / 空值 / 边界 | **63** | 5.2% | 裸 `JSON.parse`、原型链、NaN/非法日期/非对象 JSON |
| 8. 提示词/Skill 矛盾与 Eval 失真 | **58** | 4.8% | T0 与 Skill 互搏、手册与 `Mb=1` 互搏、关键词假评测 |
| 9. DSH 上游 / 运行时 / OS 契约 | **50** | 4.2% | Cordis 生命周期、上游 DOM 变化（`BUG-1253`）、zstd v4、Node 24 |
| 10. 静默吞错 / 错文案 / 路径泄漏 | **42** | 3.5% | `catch` 吞错、收据泄漏宿主机路径、错误码文案错配 |

## 三、Top 15 复发模块（归一化历史统计，去测试文件）

| # | 模块 | BUGs | 波次(日) | CausFB | P0 | 最新 | 主要水龙头 |
|---:|---|---:|---:|---:|---:|---|---|
| 1 | `packages/company-pack/src/client/ux/company-hq.tsx` | 71 | 11 | **12** | 4 | 12-27 | 上帝壳 + ABA/作用域 + 状态坍塌 |
| 2 | `packages/company-pack/src/client/locales.ts` (+`.zh/.en`) | 70 | 16 | 4 | 1 | 12-27 | 每次 UI 修复连带、占位符与双语漂移 |
| 3 | `packages/company-pack/src/client/index.ts` | 50 | 15 | 7 | 6 | 12-27 | 935L 客户端装配与生命周期枢纽 |
| 4 | `packages/company-pack/src/host/cultivation/cultivation.ts` | 48 | **19** | 6 | 0 | 12-27 | **多波次头号负债（1,609L）**，零 codec + 裸工具 |
| 5 | 历史 `client/ui/styles.ts`（已拆迁） | 42 | 6 | 2 | 4 | 12-07 | CSS/窄视口/主题（12-07 后趋稳） |
| 6 | `tools/lib/release/shipped-shape.ts` | 42 | 5 | 2 | 0 | 12-23 | 硬编码发布白名单（拆文件即红） |
| 7 | `packages/company-pack/src/client/tabs/AttentionTab.tsx` | 34 | 12 | 2 | 0 | 12-27 | 重复轮询/历史扫描折叠 |
| 8 | `packages/company-pack/src/lib/presence/attention.ts` | 28 | 10 | 2 | 1 | 12-27 | 多源读模型聚合与去重 |
| 9 | `packages/company-pack/src/index.ts` | 27 | 15 | 4 | 5 | 12-21 | Host 装配与启动序 |
| 10 | `packages/company-pack/src/client/ux/company-resources.tsx` | 27 | 7 | 2 | 0 | 12-27 | 客户端 240 行 Markdown 截断正则 |
| 11 | `packages/company-pack/src/host/delegation/compliance-guards.ts` | 24 | 8 | 3 | 6 | 12-23 | **982L / 39 条正则（全仓最多）** |
| 12 | `packages/company-pack/src/host/fs/workspace-fence-rules.ts` | 23 | 10 | 6 | **14** | 12-23 | **P0 磁铁**，字符串黑名单军备竞赛 |
| 13 | `packages/company-pack/src/client/contract/attention-history.ts` | 19 | 5 | 1 | 0 | 12-07 | 历史分页与游标 |
| 14 | `packages/company-pack/src/lib/company/collaboration-inbox.ts` | 19 | 4 | 6 | 3 | 12-23 | 新建 4 天爆 19 缺陷（R3 W2 已补 Zod） |
| 15 | `packages/company-pack/src/host/ledger/presented-ledger.ts` | 18 | 11 | 5 | 1 | 12-24 | Markdown 台账解析与同步漂移 |

## 四、近两周（R1–R3）典型逃逸：为什么 57 门 + 5,290 测试没拦住？

Dec 25–29 出现 **46 次未建卡 `fix(...)` 提交**（其中 **23 次发生在 R1–R3 期间**，完全绕开缺陷账本）：

| 逃逸事件 | 坏了什么 | 为何穿透既有防线 |
|---|---|---|
| `init_motion` 只读越权（`16808895 → 8e277573`） | 漏登 `tool-diet` 且缺 5 道防线，只读 preset 可写盘 | `host-composition.spec` 硬编码计数而非双向闭合；测试自带非法 `layers` |
| `defineCompanyHostTool` 死参数 `mutating`（`8e277573 → 1752607e`） | JSDoc 宣称封装五防线但未包裹 `execute()` | 单测只测了 helper 未测工厂包装；盲审后竟删了 `mutating` 而非接通防线 |
| `/cultivation revoke` 参数序反转与空断言（`7db50ca6 → 1752607e`） | `handleRevokeRule(roleId, slug)` 与 `revokeLine(slug, roleId)` 参数反序；补覆盖率测试仅断言 toast 长度 | 覆盖率棘轮 Goodhart 效应 + `/cultivation` 零 codec |
| `tools/release/release.ts:245` 旧 sha256 正则（`a4841ba3 → 7db50ca6`） | R3 W1 改手册后漏改另一处正则解析 | 重复正则解析 + `release.entry.ts` 不在 `pre-push` |
| `checks/gates/md-links.ts:43-50` 非对象 JSON 崩溃（`a4841ba3 → 1752607e`） | 合并 `link-debt` 时裸 `as Record<string, unknown>` 撞 `null`/数组崩溃 | `checks/` 门禁无 Zod/形状校验 |
| `compliance-guards.ts` 查错 methods 目录（`cf82784b`） | 查了包内 `contentDir` 而非运行时 `DSH_HOME` | 单测夹具配合错根自证 |
| `company-hq.tsx` 3 处 `A→B→A` ABA 竞态（`a1dfa35c`） | 字符串比较漏判回切原域 | 单测只测单向 `A→B` |
| `company-settings` 去引号失真（`b5d8f479`） | 字面值 `"auto"`/带引号被误当清空指令 | 客户端拼串与宿主解析不对称 |

## 五、`escape-ledger.ts` 的 4 项遥测失真（一手核验）

1. **热卡 58/58 被误判为 Class 12**（`tools/lib/repo/escape-ledger.ts:43-50`）：不只是 `>` 摘要行里的 `_backlog/bugs` 触发了 `backlog` 关键词——**`EXP-R4-6A` 实证**：剥掉 `_backlog/bugs` 后仍有 **36/58** 卡在 Class 12（`restoredToC9 = 12`），因正文前 1,200 字引用了 `README`，而 Rule #1（Class 12）优先级高于 Class 9！
2. **95.2% 历史 FixBites 归零**：`_backlog/_archive/escape-stats.json` 对 1,146 张冷卡零 `priorBugRefsByBug`（仅热卡有），导致头号老病模块在仪表盘显示 `FixBites = 0`；**`EXP-R4-6B`** 已证实 `ledger.json` 7 个 epoch 的 `parentSha` 覆盖全部 1,157 冷卡 ID，可精确回填。
3. **冷卡合成 ID 与路径分裂**：未归一化 `.mjs → .ts` 与搬家路径（如 `lib/prd-check.ts → lib/docs/prd-check.ts`）。
4. **按发现日计数 + 漏计 46 次未建卡 `fix(...)` 提交**。

## 六、HEAD `0de452e0` 水龙头开关总账

- **已真关闭（8 项）**：`src/` 静默/未过滤 `catch` 清零（0）；全局工具 `HOST_TOOL_TIERS` 双向闭合；4/5 斜杠命令族（除 `/cultivation`）对称 codec 落地（但 `/req|/prd|/delivery` 客户端半接线）；6 核心 `src/lib/` + `hub-store` 接入首处 Zod；414 逐文件覆盖率改为 v2（46 域 + 13 安全单钉）；编译期 `StrictCompanyT` 参数校验；Layer-1 预检抽入单源；超时脱敏 `failure-trace.ts`。
- **仍大敞口（6 项）**：① Markdown-as-DB 与 **470 条 AST 正则**（不降反升）；② **49/59 处裸 `JSON.parse`**（`src/client/` 零 Zod、网络 HTTP 入口未校）；③ `defineCompanyHostTool` 仅包 2/6 且不裹 `execute()`（`request_signoff` 缺 `sandboxPolicy`）；④ `/cultivation` 12 子命令零 codec；⑤ HQ 93 hooks（按正则粗计 / React hooks 72）+ 6,601L 疤痕测试 + **1.58%** 毕业率；⑥ 遥测失真 + 产品 Eval `pass^3 = 0` / EN `0/3` + 字符串路径黑名单（`workspace-fence-rules.ts` 14 P0）。
