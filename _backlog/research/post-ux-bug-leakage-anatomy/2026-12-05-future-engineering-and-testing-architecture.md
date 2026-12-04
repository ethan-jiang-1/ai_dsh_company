---
topic: post-ux-bug-leakage-anatomy
intent: 提出高复利、低膨胀的防线与研发模式重构方案（遵守 policy §P0/§P2），含分阶段优先级、停止条件与待人拍板的核心取舍
---

# 今后怎么做更合理：从「堆门禁与补旧伤」转向「真契约、正交矩阵与热路径真浏览器」

要让逃逸率从 `~51 bugs/100 commits` 出现**实质性数量级下降**（而不只是把 72 个门禁堆到 90 个、把 307 份 spec 堆到 600 份），必须抓住最本质的杠杆。以下方案严格遵守本仓 `policy.md §P0`（零改 `vendor/dsh/`）与 `§P2`（不突破 `MAX_GATES` / `MAX_PROBES` 封顶），聚焦 **5 个高复利方向**。

---

## 一、五项高复利重构（按投入产出比排序）

### 方向 1：彻底消灭「自洽幻觉替身」—— 打通与 `vendor/dsh` 的真实契约测试（打掉 C1：~18% 缺陷 & 大多数 P0）

**现状病根**：测试里 1,126 处 `as never` / `as unknown as` / `Record<string, unknown>` 与源码里 174 处类型擦除，让我们在写错字段名、事件名、方法 `this` 绑定时完全无感。

**具体做法（高杠杆、零新门禁文件）**：
1. **在 `tests/support/` 下建立 DSH 真实契约夹具工厂（强消费 `vendor/dsh` 真实类型）**：
   - 所有 v4 会话事件（`tool/call`、`tool/result`、`user/message(user-question-reply)`、`approval/asked`、`turn/end`、`fork` 带 `inheritedEventCount`）、客户端 `SessionListState.byId`（强制真实字段 `parentId`，编译期禁写 `parentSessionId`）、`Session` 原型实例（保留 `this` 绑定校验，严禁用裸 `vi.fn()` 冒充类方法）、`SessionManager.subagentAddress` 约束，统一由消费 `vendor/dsh` 真实 TS 类型的工厂构造；
   - 任何消费 DSH 事件/投影的读模型（`attention.ts`、`company-session-pulse.ts`、`session-events.ts`、`attention-history.ts`）必须至少有一条用例**经由真实 DSH 上游生产者（`SessionStore` / `AgentPresets` / `UserQuestions` / `SessionManager`）产出输入**，而不是手拼 JSON 喂给自己。
2. **修复 `company-panel-contract-generator.spec.ts` 的「绕壳」根病**：
   - 停止在测试里手拼 `{ ...injected, t: options.t }` 伪造渲染器；改为经由 **`vendor/dsh` 真实的 `SlotRenderer` / `ScopedSlot` 渲染链路**挂载发现的每个公司面板，使 `kit.t` 与 `injected.t` 的真实覆盖顺序、`keepMounted` 生命周期、`locale/change` 响应链与生产 100% 同构。
3. **升级现有 `company-static-audit.mjs` R3（不新增门禁，扩展既有规则）**：
   - 对 `packages/company-pack/src/**` 增加 `as unknown as` 与未收窄 `Record<string, unknown>` 的**只降不升棘轮**（新代码零新增；现有 84 / 77 锁基线，逼迫新功能直引 `@deepseek-ai/*` 真实类型）；
   - 对 `tests/**` 关键契约目录（`tests/client/ux/`、`tests/client/presence/`、`tests/client/tabs/`、`tests/host/delegation/`）设立「**禁止对 DSH 上游接口使用 `as never` 造假对象**」棘轮，或强制使用 `satisfies` 校验夹具形状。

---

### 方向 2：用「六维正交世界矩阵」取代「单世界单测」（打掉 C2 + C4：~37% 缺陷）

**现状病根**：每个新面板、新 Hook、新 Host 守卫都只在「单盘 × 主公司会话 × 静止状态」下被测过，于是每次探索测试只要一换到 `standard` 会话、次工作区、子代理、热切 preset/locale 就连环爆雷。

**具体做法**：
1. **在 `company-panel-contract-generator`（Client 侧）与新增一条 `host-world-matrix.spec.ts`（Host 侧）内置统一的「脏/多维世界种子」**，所有面板与所有 Host 能力自动过同一套 6 维矩阵，**新功能零配置自动受检**：
   - **W1 非公司 `standard` 会话**：断言零公司芯片、零公司按钮、零公司提示词注入、零 `.dsh-company/` 静默建文件；
   - **W2 双工作区（`ws-boot` + `ws-secondary`）**：断言在次工作区发斜杠命令、触发 `present`、打开 HQ 策略/培养/成品目录、切品牌名均精准锚定 `ws-secondary` 且不污染 `ws-boot`；
   - **W3 多角色与子代理/Fork 拓扑**：包含 `root(ceo)` + `subagent(parentId, cwd:undefined)` + `fork(inheritedEventCount > 0)` + `archived` 会话，断言待办传播、跳转结构化地址、过滤归档、不泄漏未命名工坊会话；
   - **W4 运行期热变更序列**：同一实例内连续执行 `agentPresets.select(ceo → worker → vp-eng → standard)` + `working_directory(cd subdir / cd outside)` + `locale(zh → en → zh)` + `keepMounted` 切会话 A→B→A（断言草稿/筛选/检查态按会话隔离重置，异步旧请求回包不串盘）；
   - **W5 物理文件系统对抗**：工作区内目录 symlink 指向盘外、文件 symlink 指向 `final.md`、macOS 大小写变体（`FINAL.md` / `Drafts/MRD.md`）、`/tmp`↔`/private/tmp` 别名根、目录占坑与损坏 `bundle.json` + 失去 lease 停写；
   - **W6 离线边界与异常投影**：`past cursor -1`、`timed ask pending:true`、后台 `workflow` 跨 `turn/end`、`null`/非对象 JSON。
2. **用单一架构缝消灭「逐文件复制防御代码」**：
   - 12-05 的两篇架构 Note 已经指明了正确模式：`injectEachAgent` 统一托管实时 `preset` 重挂（监听 `'tools/change'`，解决 10 个模块）、`resolvePhysicalPath` + `anchorRoot` 统一托管物理路径与 `cd` 锚点（解决 8 个模块）。
   - **今后立铁律（纳入既有静态审计 R5）**：凡 Host 侧校验路径、判断公司会话、读写公司盘、读取当前角色/工作区，**禁止业务模块直接调 `session.header.cwd` / `session.header.agentPreset` / `fs.existsSync` / `path.resolve` 做安全判据**，必须经由唯一权威原语（`paths.ts`、`for-each-agent.ts`、`company-root.ts`、`write-gate.ts`）——让一类漏洞在架构层整体绝迹。

---

### 方向 3：把「薄真浏览器几何/对比度/斜杠车道」接回 CI 热路径，给看门人装心跳（打掉 C5 + C8：~19% 缺陷）

**现状病根**：`ui-scene.entry.mjs` 在全部自动 CI 里运行次数 = 0；`client-load` 只看「没白屏报错」；4 条 E2E 车道静默坏了一周没人知道。

**具体做法**：
1. **升级 `ci.yml` 的 `macos-test-and-mount`（仅当 `run_mount == true` 即改动 `src/client/**` 或 `styles.ts` 或 `checks/lanes/**` 时触发）**：
   - 在已装好 Chromium 的同一 job 内，把 `client-load.entry.mjs` 升级/增配 **`ui-scene.entry.mjs --isolated --audit-layout --slash-check`**（隔离态、零外部依赖、~35–45 秒）：
     - 自动覆盖 **Light + Dark 双主题**下的计算色对比度（`getComputedStyle` WCAG `>= 4.5:1`，直接打死 `BUG-402/412/440/488` 这类 CSS 特异性/对比度回退）；
     - 自动覆盖 **`390px` 窄屏 + 桌面宽屏**的水平溢出、Modal 宽度边界、HoverCard 视口钳制、输入框吸底与品牌单行省略（直接打死 `BUG-413/414/441/472/487`）；
     - 自动跑通 5 个高频斜杠命令走查单（直接打死 `BUG-531`）；
     - 自动校验 `en` 隔离态零中文残留。
2. **修复 `fresh-clone.yml` 的 `--browser` 漏传**：每周巡检真正执行 `browser` 档，同时为 `attention-e2e` / `human-loop-e2e` 增加**无模型 DOM 选择器自检模式**（`--dry-selectors` 或并入 `ui-scene`），确保每次改右栏页签/ARIA 角色结构时，E2E 选择器不会再次静默腐烂一周（`BUG-538`）。
3. **建立「干净 `company`-only 环境隔离契约」**：所有开发与验证启动器一律默认 `--profile company` 且在干净临时 `DSH_HOME` 下跑隔离检查，杜绝开发机旧 `profiles/web` 残留掩盖启动缺陷（`BUG-537`）。

---

### 方向 4：重构 UI/UX 研发节奏与结构化探索协议（打掉「大爆炸交付 + 神文件 + 事后救火」）

**现状病根**：单日 +6,475 行 / 单提交 +3,323 行的 UI 大改，远超验证与盲审消化能力；探索式测试总在上线/归档后才临时起意做，且发现的大多是重复套路的边界错。

**具体做法**：
1. **UI/UX 改动强制「垂直小切片 + 契约先行」**：
   - 任何触及 >10 个文件或 >600 行新增的 UI/UX 特性，拆成独立可验收的垂直切片（如「Host 投影 + 真事件契约测试」→「Client 槽位接入 + 六维矩阵」→「视觉样式 + `ui-scene --audit-layout` 双主题窄屏」），**每片独立闭环、独立跑真浏览器与盲审**，禁止把 Host 状态机、Client 10 个组件、CSS 与 Preset 文案塞进同一个 42 文件提交。
2. **拆分两个最大神文件（按触发渐进拆，不搞无需求大重构）**：
   - `company-hq.tsx`（1,236 行，12 bugs）：拆离 `HqCultivationWorkshop`（独立会话生命周期/缓存/重命名控制器，脱离 UI 视图渲染）与总览/台账壳层；
   - `styles.ts`（2,034 行，13 bugs）：按域拆文件，并在 CSS 守卫里增加「覆写上游 `ui-primitives`（如 `Tag`、`Modal`、`HoverCard`）必须显式容器作用域 + 属性选择器特异性检查，并优先使用上游令牌而非硬编码暗/浅色」。
3. **把「探索式测试」从「事后救火」升级为「发版/大特性收口前的 10 分钟结构化探索协议」**：
   - 不再漫无目的地「点点看」，而是沉淀一份**高命中率 8 步对抗走查单**（可直接进 `close-out-definition` 面向 UI/UX 改动的收口要求）：
     1. 切 Light 主题 + 切 `390px` 窄屏，悬停侧栏脉冲/打开撤回 Modal/打开 HQ 培养工坊；
     2. 活体切换 `zh ↔ en`（保持右栏 `keepMounted` 页签打开不重挂）；
     3. 打开一个非公司 `standard` 会话，检查顶栏/侧栏/输入芯片/策略按钮/提示词零公司泄漏；
     4. 切到第二个公司工作区，跑 `/req check` 与打开 HQ 策略/成品/培养；
     5. 空会话内实时切换 `ceo → worker → vp-eng → standard` 确认工具面与守卫实时切换；
     6. 触发一次 `ask_user_question` 并回答完毕后刷新页面，确认待办清零；
     7. 查看含子代理与已归档会话的工作区，点击跨会话子代理待办跳转；
     8. 对新增/改动的文档示例（如 `meta.md`、`SKILL.md`）拿真实 parser/checker 跑一遍 **Doc-as-Test**（杜绝 `BUG-519`/`520`）。
4. **给 `content/` & `presets/` 补「可执行样例对账（Doc-as-Test）」**：
   - 从 `content/AGENTS.md`、模板文件与核心 `SKILL.md` 中抽取围栏示例块（如 `meta.md`、`prd.md`、`req.md` 示例），直接喂给真实的 `parseMeta` / `checkReq` / `checkPrd`——只要文档示例与解析器字段名漂移（如 `BUG-519` 的 `type` vs `productType`），keyless 单测毫秒级红灯；
   - `tool-surface-consistency.spec.ts` 扩展能力禁词表（如 `bash` 摘除后的 `node ... .mjs` / `shell` 动态命令、`session_search` 摘除后的 `search past sessions`），堵住自然语言绕过反引号的缝隙（`BUG-496`/`520`）。

---

### 方向 5：治理与指标纠偏 —— 停止「门禁数量通胀」与「虚荣覆盖率崇拜」

1. **门禁瘦身与重心转移（守住并主动压低 `MAX_GATES`）**：
   - 短期不再新增任何文档/簿记/流程类门禁；未来新增防御优先以**合并进 `company-static-audit.mjs`（R1–R5）**或**合并进通用生成器（Panel Generator / Host World Matrix）**的形式落地。
2. **用三个「真健康指标」替代虚荣指标（接入 `escape-rate-audit.mjs` 复盘视图）**：
   - **指标 A — 窗口逃逸率**（目标：从当前 `51.6 bugs/100 commits` 压降至 `< 15`，再压降至 `< 8`）；
   - **指标 B — 跨波次复发率**（同一模块/不变量在 14 天内 ≥3 次逃逸的链条数，目标：**归零**；当前有 **11 条**）；
   - **指标 C — 「假替身逃逸」与「测试类型逃逸存量」**（`tests/` 中 `as never` + `as unknown as` 存量从 961 只降不升，新文件 = 0；因假 mock 掩盖导致的上游契约逃逸目标：**归零**）。
3. **「三振收敛法则」**：任意模块或同一不变量在 14 天内连续发生 **第 2 次** 逃逸时，禁止再交第 3 个局部 `example` 补丁——必须强制触发一次架构缝收敛（抽单一权威原语 + 补静态禁止绕过规则 + 入六维正交矩阵）。

---

## 二、分阶段落地路线与反过度工程停止条件（Stop Rules）

### 推荐分阶段顺序（不做大爆炸式改造，每期独立验效）

| 阶段 | 核心交付（建议拆为独立小卡） | 预计打掉的缺陷比例 | 成本与风险 |
|---|---|---|---|
| **Phase 1（立刻止血，高杠杆）** | ① 修 `company-panel-contract-generator` 接入真 `SlotRenderer` + 修复 `t` 优先级绕壳；② `ci.yml` UI 变动面接入 `ui-scene --isolated --audit-layout --slash-check`（含双主题对比度 + `390px`）+ `fresh-clone.yml` 补 `--browser`；③ `content/AGENTS.md` 与模板加入 Doc-as-Test（直接喂 `parseMeta`/`checkReq`/`checkPrd`）+ 补自然语言已摘工具禁词 | 覆盖 **C5 + C7 + C8 + 部分 C4**（~30–35%） | 极低；零新门禁、零改 `vendor/dsh`、~1–2 天 |
| **Phase 2（核心治本，打死假 Mock 与单世界）** | ① 在 `tests/support/` 建立 DSH 真实契约夹具工厂（强消费 `vendor/dsh` 真实类型与真 `Session`/`SessionManager`/`AgentPresets` 实例）+ `company-static-audit.mjs` R3 锁定 `src/` `as unknown as`/`Record<string, unknown>` 棘轮与核心测试目录禁无类型 `as never`；② 建立 Host + Client **六维正交世界矩阵**（`standard` / 次工作区 / 子代理+`fork` / 热切 `preset`+`cd`+`locale` / symlink+APFS / 异常边界） | 覆盖 **C1 + C2 + C3 + C4**（~55–60%） | 中等；需逐批迁出最高风险的 5 个热点 spec（`company-hq`、`attention`、`company-session-pulse`、`workspace-text`、`compliance-guards`） |
| **Phase 3（长期复利，流程与神文件瘦身）** | ① 将「垂直小切片 + 8 步结构化探索走查单 + 三振收敛法则」写入 `dev-loop.md` 与 `close-out-definition`；② 借助下一次业务改动顺手拆分 `company-hq.tsx`（工坊会话控制器独立）与 `styles.ts`（按域拆模块）；③ `escape-rate-audit.mjs` 增加「跨波次复发链」与「测试类型逃逸存量」跟踪 | 防止反弹，巩固长期复利 | 低（随业务自然演进，不做纯为拆而拆的大重构） |

### 反过度工程停止条件（Stop Rules）

1. **禁止「以量充质」**：严禁把 `tests/` 中全部 316 个历史 spec 一次性重写去除 `as never`——只对**新增 spec**与**Top 6 高逃逸热点 spec**执行真契约迁移，其余老稳定模块保持基线棘轮不扰动。
2. **禁止把慢探针塞回 `pre-push`**：`pre-push` 保持秒级确定性；真浏览器 `ui-scene --audit-layout --slash-check` 只放进 `ci.yml`（且仅改动 client/lanes 时条件触发）与开发收口 `smoke:surface`，绝不重演 `BUG-406/407` 诱发 `--no-verify` 的悲剧。
3. **禁止为了治测试再堆新文档门禁**：`checks/gates/` 保持只降不升，不新增任何簿记类 gate。
4. **量化验收退出线**：Phase 1 + Phase 2 落地后，连续观察下一轮同等规模的 UI/UX 或功能变更（≥50 commits）：若合并后逃逸率未降至 `< 20 bugs/100 commits` 或仍出现假 mock 掩盖的上游契约 P0/P1，立即复盘哪一环未真正接通真实 DSH 运行时，而非继续叠加新工具。

---

## 三、待你拍板的 5 个关键取舍（下一步如何推进）

本研究已完成定性，但按本仓纪律**不自动立卡或开工实施**。请你确认以下取舍后，我们再按批准范围拆立 issue 卡逐阶段落地：

1. **是否认可先落 Phase 1（修 generator 绕壳 + `ui-scene` 进 CI + Doc-as-Test）作为第一张卡？**（投入最小、见效最快，且能立刻拦截未来所有 UI/CSS/斜杠回归）
2. **对 `tests/` 中的 `as never` / `as unknown as` 治理力度**：建议「新文件零容忍 + 仅迁移 Top 6 热点 spec + 其余锁棘轮不批量返工」，是否同意此边界？
3. **CI 耗时权衡**：在 `ci.yml` 的 `macos-test-and-mount`（仅触及 `packages/company-pack/**` 时运行）中，把 `client-load` 升级为 `ui-scene --isolated --audit-layout --slash-check` 会增加约 30–45 秒单次 CI 时长，但可彻底消除真浏览器 0 运行盲区，是否接受？
4. **UI/UX 研发纪律收紧**：是否同意在 `dev-loop.md` / `close-out-definition` 中把「UI/UX 垂直切片（单提交不跨四层堆数千行）+ 收口 8 步结构化探索走查单 + 同不变量二次复发强制收敛架构缝」固化为显式规则？
5. **神文件拆分时机**：`company-hq.tsx`（1,236 行）与 `styles.ts`（2,034 行）是现在单开清理卡拆，还是按「下次功能改动触及时顺手拆（Boy Scout Rule）」处理？建议后者以控制纯重构风险。
