---
topic: deep-modules-and-layout-harvest
intent: 逐条对照 02-deep-modules-and-layout 的五份材料与本仓现状，判定已有、可借、不搬及本轮处置
---

# `02-deep-modules-and-layout` 逐条消化矩阵

> 输入 = 仓外 `mattpocock-skills/_for_coding_agents/02-deep-modules-and-layout/` 五份（`INDEX.md`、`deepening.md`、`design-it-twice.md`、`directory-and-boundaries.md`、`hotspot-architecture-scan.md`，2026-12-26 读）。基线 = HEAD `ebd9318d`、工作树干净。
> 本页只回答：**哪些本仓已有、哪些值得吸收、哪些不适合本仓**。数量证据来自 [import-graph-audit.ts](./experiments/import-graph-audit.ts)（可复跑）。

判词：**已有** = 等价或更严的做法已经在仓里；**可借** = 判断型/流程型内容有净收益，但当评审透镜用，不立机械门禁；**不搬** = 与本仓结构或预算冲突，或需要无局部证据的大重排。

## 一、`INDEX.md` — 宪章与词表

| 条目 | 判定 | 本仓现状（可核） | 本轮处置 |
|---|---|---|---|
| 第一法：深模块是 **interface 的属性**，不是文件夹规范 | 已有实践，缺词 | 分层方向与 client 域图已有硬门禁：[src-layering.ts](../../../../checks/gates/src-layering.ts)；`src/README.md` 用「域 / 入口 / 镜像」说话，但没用 depth 词 | 不新建文档；本轮 hotspot 巡检直接借用该词表 |
| 第二法：机械锁胜过散文 | 已有 | 2026-12-26 `pnpm verify` 全绿，`gate-wiring ×58/58`；`src-layering` 头注带红→绿负例留证 | 不新增 gate（封顶 58/58） |
| 第三法：导航靠环境 | 已有 | 就近 `packages/company-pack/src/README.md`、`host/README.md`、`tests/README.md`；根 `AGENTS.md` 只留指针；查决定用 `pnpm notes:for <path>` | 无 |
| 8 词固定词表（Module / Interface / Implementation / Depth / Seam / Adapter / Leverage / Locality） | 可借（术语） | `docs/reference/glossary.md` 只做「本项目 ↔ DSH 官方」映射，没有设计词表；会话层 `codebase-design` skill 有这套词，但不进仓内 docs | 只在评审与研究里沿用，不另立 glossary 词条（一份词多处是第二种真相源） |
| Depth = interface 上的 **leverage**，拒绝「实现行数 ÷ 接口行数」 | 可借 | 本仓没有 depth 指标，也不该造比例尺 | 无 |
| **Deletion Test** 裁决存在权 | 已有 | [capability-addition-definition](../../../../.agents/skills/capability-addition-definition/SKILL.md) 的两次删除测试；`lib/shared` 的准入就是「删除测试后复杂度散回 ≥2 个域」[src-tests 对齐 Note](../../../../notes/implemented/architecture/2026-11-15-src-tests-dir-alignment.md) | 本轮 hotspot 过滤直接用 |
| 测试 seam 越少越靠上；**one adapter = hypothetical seam, two adapters = real seam** | 可借（未成文） | 491 个 spec/test 文件 → 955 条 test→src 直引 → 241/265 个源文件（90.9%）；`vi.mock` 只有 3 处、26 个文件用 `vi.spyOn`（测试主要用真实现/DI，天然贴这条） | 当评审 lens，**不加**「测试只能走入口」的 gate |
| The Interface Is the Test Surface | 形态已合 | 测试与调用方读同一批模块导出，没有 test-only 入口；测试区按 `tests/` 镜像源域 | 不另造 per-directory entry |
| 好 interface 天生可测（依赖注入 + 纯返回值） | 已有 | 见上：`vi.mock` 3 处；纯函数读数（`lib/`）与注入 facade 是主流 | 无 |

## 二、`deepening.md` — 深化一簇浅模块的协议

| 条目 | 判定 | 本仓现状 | 本轮处置 |
|---|---|---|---|
| 四类依赖分型（in-process / local-substitutable / remote-owned / true-external） | 可借（设计问法） | 本仓主要依赖本地 fs 与钉住 vendor，极少自控跨网服务；没有这套分型表 | 只在需要新 seam 时问，不立文档 |
| 依赖注入 + 纯返回值 | 已有 | 见上一条；lib 纯函数是主流 | 无 |
| **SDK-style port**（具名方法取代通用 `request(endpoint, opts)`） | 不适用（现在） | 未发现需要新 remote-owned/true-external port 的待设计 seam | 无 |
| 双 adapter 才建 port | 可借 | 无同型成文规则；可与「只把真可变处当 seam」共用 lens | 评审 lens |
| internal seam 保持私有（不为了测试把接缝泄到公开面） | 已有形态 | 模块 = 文件，公开面 = 导出；测试从同一导出进入，没有第二条测试入口 | 无 |
| Replace, don't layer：删掉被覆盖的旧浅层单测 | 可借 | 本仓测试按 `tests/<域>/` 镜像组织，spec 与实现一一对位；删除旧浅层单测要按 `tests/` 归属逐一判断，不能横扫 | 不机械删；本轮只找「测试专属消费者」的删除候选（[扫描页](./2026-12-26-hotspot-architecture-scan.md) C2） |
| Done when：分类齐、每 port ≥2 adapter、新测试走公开 interface、全绿 | 参照物 | — | 不转成 gate |

## 三、`design-it-twice.md` — 防锚定并行接口探索

| 条目 | 判定 | 本仓现状 | 本轮处置 |
|---|---|---|---|
| 适用门槛：只对**高杠杆、难逆转**的核心 module/seam | 可借 | 本仓已有 `interrogate` 只读盲审与 fresh-context 子代理，但没有「≥3 套互斥约束接口方案」协议 | 仅在有用户点名的高杠杆 seam 时用；不写成默认流程（P3 轻任务预算） |
| Step 1 问题空间给人类（草图不入简报）+ Step 2 ≥3 fresh-context 子代理互斥约束 + 每套 5 项交付 + Step 3 三尺对比 / 强推荐 / 停在人类 | 可借 | 本仓的 `subagent` + `等人拍板` 能直接承载；本轮 hotspot 已用 2 个 fresh-context 子代理（非 design-it-twice） | 本轮不启动：无点名对象 |
| 无并行时的降级（明示受同窗锚定） | 无需 | 本轮可以真并行 | 无 |

## 四、`directory-and-boundaries.md` — 目录形态与机械入口门禁

| 条目 | 判定 | 本仓现状（实测 2026-12-26） | 本轮处置 |
|---|---|---|---|
| 规模门槛：小库不必；老仓走 strangler | 已有判断 | 本仓 `packages/company-pack/src`：**265 个 TS/TSX 文件、68,929 行**（files=265 lines=68940） | 无 |
| 路线 2：Monorepo `package.json` `exports` 封跨包深 import | **已有** | `packages/company-pack/package.json` 的 `exports` 只开 `.`、`./client`、`./locale/*.json`、`./icon`、`./package.json`——跨包只走两个公开入口 | 无 |
| 路线 3：单仓 `<modules-root>/<module>/index.ts` + 路径深度定公私 + dependency-cruiser | **不搬** | 全 `src/` 只有 **1** 个 index（`client/index.ts`），无按域入口；同层跨组边 **282 条 / 81 对 / 121 文件**（host + lib）；491 个 spec/test 有 **955** 条直引 **241 个**源文件（90.9%）。硬加「入口 + 私有层」要重排这些边，无局部证据支持 | 不建 `lib/` 私有层、不装 dependency-cruiser（已有 0 依赖的 `importSpecifiers` + `src-layering`）；不强推大重排 |
| 多条精准小入口，取代巨型 barrel | 已是 | 扫描到 re-export-only 文件 **0** 个；`src/index.ts` 与 `client/index.ts` 即仅有的两个包面入口；`package.json exports` 也只开这两个 | 无 |
| HOW（入口）与 WHOM（层级）分开；有痛点才加层级规则 | 半有 | 本仓已有 **WHOM**：`src-layering` 的 layer 方向 + client 7 域 0 跨域边 / 0 环（`src-layering.ts` 实跑）；**HOW** 没有（也没有「每域 entry」这件事） | 本轮不立 HOW 门禁 |
| 框架约定目录留极薄壳 | 不适用 | 无 framework 路由目录 | — |
| 5 条机械规则 | 部分落下 | `entrypoint-boundary-*`、`tests-through-entrypoints`、`tests-folder-is-private` 都预设「每模块根入口」，本仓没有这个对象；「no-circular」只由 client 侧 `findClientImportCycles` 覆盖 | 不照搬整套；**实测全 src 0 环**，但无复发证据 → 不加 gate（也受 58 门封顶） |
| Pass → Fail → Pass 证咬合 | 已有 | `src-layering` 头注存 3 条真红留证（2026-10-27/28、2026-12-11）+ `tests/checks` 负例；gate 必须真红过 | 无 |
| 模块目录本 README + 根 1 行指针 | 已有 | [src README](../../../../packages/company-pack/src/README.md)、[host README](../../../../packages/company-pack/src/host/README.md)、[tests README](../../../../tests/README.md)；根 `AGENTS.md` 只给路径 | 无 |
| Go / Rust / Python 机制映射 | 不用 | 本仓 TypeScript | — |

## 五、`hotspot-architecture-scan.md` — 只读热点深化巡检

| 步骤 | 本轮实际 |
|---|---|
| 先看 Spec 预重构 / 否则用 git log 热点限域 | 无指定 Spec → 取 2026-11-01 以来的 `git log` 变更热点（top：`client/locales.ts` 98、`client/index.ts` 89、`src/index.ts` 86、`client/ux/company-hq.tsx` 75、`host/cultivation/cultivation.ts` 66、…）；已读合同/Note 并避开 2026-12-23 L1 已认领的残余 |
| fresh-context 子代理凭认知摩擦走读 + 五类信号 + Deletion Test 过滤 | 2 个只读 fresh-context 子代理（client 侧 / host-lib 侧），产出 6 个候选（3 Strong / 3 Worth exploring）；详见[扫描页](./2026-12-26-hotspot-architecture-scan.md) |
| 6 字段候选 + 唯一 Top recommendation + 反虚报 | 6 个候选均带 Files / Problem / Solution / Benefits / Before-After / Strength；唯一 Top = **host 工具守卫装配 seam** |
| 硬停手：选定前零生产代码修改，等人类选 | 本轮只写 `_backlog/research/`，**未改生产代码**；未替用户选，未立卡 |
| 事后交接（选定后）只做 1 个候选 + 新会话实施 | 未发生（等用户） |

## 六、明确不做的清单

1. **不装 dependency-cruiser、不引入「路径深度即公私」目录大改**：需重排 282 条同层跨组边与 241 个测试直引目标；收益只是把已由 `src-layering` 覆盖的「层方向」再写一遍。
2. **不把 `tests-through-entrypoints` 类门禁加进本仓**：本仓没有「每域 index」这个对象；测试与调用方本来就共用模块导出。
3. **不为全 `src/` 加 no-circular gate**：实测 0 环（有正证据）；但无历年复发证据，`checks/gates` 又已 58/58 封顶 —— 留作候选条件，不今天加。
4. **不把 design-it-twice 设为默认流程**：只对点名的高杠杆 seam 用。
5. **不新造 depth 指标 / 不把 depth 写成「实现行数 ÷ 接口行数」**。
6. **本轮不碰生产代码与合同**：研究的定性出口是「候选 + 唯一建议」，等你选后再立 issue。

## 七、如果要拿一句话

能拿走的是 **深模块的透镜**（leverage / locality / seam / deletion test）与 **一次按热点限域的只读巡检**；不是又一层目录门禁。本仓的机械面已经比该包要求的更具体系（层方向 + client 域图 0 跨域/0 环 + 0 依赖解析器），缺的是把透镜用于真正热的地方 —— 本轮已经做了，落在 [hotspot 扫描页](./2026-12-26-hotspot-architecture-scan.md)。
