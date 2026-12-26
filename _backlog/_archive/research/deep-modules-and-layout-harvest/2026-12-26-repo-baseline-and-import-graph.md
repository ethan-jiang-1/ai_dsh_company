---
topic: deep-modules-and-layout-harvest
intent: 给 02 包的目录入口门禁路线做局部事实检验：本仓 import 图基线、实验数字与适用性结论
---

# 本仓基线与 import 图实验（2026-12-26）

> 目的：不引用外部说法当证据，先量本仓。样本 = HEAD `ebd9318d`、工作树干净、只读。
> 复跑：`pnpm exec tsx _backlog/research/deep-modules-and-layout-harvest/experiments/import-graph-audit.ts`（脚本 = [experiments/import-graph-audit.ts](./experiments/import-graph-audit.ts)，复用 [checks/lib/src-layering.ts](../../../../checks/lib/src-layering.ts) 的 `importSpecifiers`，不装新包）。下面所有数字都是该命令 2026-12-26 的输出。

## 1. 一句结论

**该包的「路径深度定公私 + 每 module 根 index + dependency-cruiser」路线不适合本仓现在的形状。** 本仓早已有另一套：`src-layering` 钉 **WHOM**（层方向；client 7 域 0 跨域 / 0 环），包 `exports` 钉跨包深 import；但没有也不需要「每域都得有 index」的 HOW 门禁。把这套目录入口规则强加进来，要先重排 **282 条** host/lib 同层跨组边（覆盖 **121** 个文件）与 **955 条** test→src 直引（**241** 个源文件，90.9%），而目前没有局部摩擦证据支持这笔账。

## 2. 基线数字（2026-12-26，`import-graph-audit.ts` 原样输出）

| 量 | 值 |
|---|---|
| `packages/company-pack/src` TS/TSX 文件 | **265** |
| 行数 | **68,929** |
| 相对 specifier | **1,417** → 解析到 TS 的边 **1,335**，未解析（基本是 CSS Module）**82** |
| 外部 specifier（包名 / `node:*`） | **460** |
| 全 src 解析出的环 | **0** |
| `index.ts[x]`（除根 `src/index.ts`） | **1**：`client/index.ts` |
| 只 re-export 的文件（巨型 barrel 形态） | **0** |
| host/lib 同层跨组边 | **282** 条 / **81** 对 / **121** 文件 |
| `*.spec.ts[x]` + `*.test.ts` | **491** 个 |
| test→src 直引 | **955** 条 → **241** 个源文件（**90.9%**） |
| `vi.mock` 出现 | **3** 次（3 个文件）；`vi.spyOn` 在 **26** 个文件 |
| `client/contract` TS/TSX | **44** 个 |
| `client/contract` 被 ≤1 个 client 业务域消费（去掉 contract 内部与 top 装配） | **13** 个（3 个无业务域 consumer：`company-stream` / `scoped-store` / `global-style-mount`，前两者仅 contract 内部 + 各自 spec，末者仅 `client/index.ts`） |
| 门禁装配 | `gate-wiring ×58/58`；`pnpm verify` 全绿（仅既有 `dist-freshness` 警告）；`src-layering ×265 文件 / 1,335 条相对引用` |

同层跨组边最多的 12 对（前 4 是「同一块业务逻辑隔着模块边界来回跳」的嫌疑点，不是结论）：

| 边数 | 对 |
|---:|---|
| 17 | `host/commands → host/run-bundle` |
| 12 | `lib/company → lib/shared` |
| 11 | `host/commands → host/company-node` |
| 11 | `host/ledger → host/run-bundle` |
| 10 | `host/commands → host/fs` |
| 9 | `host/cultivation → host/run-bundle` |
| 9 | `host/delegation → host/run-bundle` |
| 8 | `host/commands → host/language` |
| 8 | `host/company-node → host/run-bundle` |
| 8 | `host/cultivation → host/company-node` |
| 8 | `host/run-bundle → host/fs` |
| 8 | `lib/presence → lib/shared` |

> 口径：边 = 一个文件的相对 import 解析到另一个 TS 文件；按**顶层组**（client 域 / host 组 / lib 组）归并；同 group 计入内部边。未解析的 CSS Module 与外部包名不计。`client/contract` 的「业务域」= 7 个 client 域，不含 `client/contract` 自身与 top 装配；≤1 只是**筛查**（不是删除判据），其中很多是 top 装配合法共享，或本来设计为跨切契约。

## 3. 现行 `src-layering` 已钉什么（读码，不靠记忆）

[`checks/gates/src-layering.ts`](../../../../checks/gates/src-layering.ts) 与 [`checks/lib/src-layering.ts`](../../../../checks/lib/src-layering.ts)：

- **层方向 `ALLOWED_EDGES`**：`root → {root, host, lib}`、`host → {host, lib}`、`lib → {lib}`、`client → {client, lib}`；lib 与 client 不许 `node:*`。
- **client 域图**：`evaluateClientDomainGraph(clientEdges, {})`——7 个业务域只许依赖 `contract/` 或 `src/lib/`，**0 条跨兄弟域边**，并 `findClientImportCycles(...)` 查 client 侧环；零豁免表（`{}`）。
- **扫描根 = `packages/company-pack/src` 全部 265 文件**（含调用方），不是只扫 domains；空集也红。
- 跨包深 import：由 `packages/company-pack/package.json` 的 `exports` 封——只开 `.`、`./client`、`./locale/*.json`、`./icon`、`./package.json`。
- 该 gate 的**负例**已入档：2026-10-27 真文件塞 `client → host`；2026-10-28 真文件 `require` 越层；2026-12-11 未白名单实验包——均实跑红再还原绿（gate 头注）。

这对应 02 包的 **WHOM**（层级方向）一半，外加 package exports 的跨包边界。**没有**对应的是 HOW（每 module 根入口）与 host/lib 的同层组边界。

## 4. 三个实验（按 02 包建议逐条试，不做大改）

### 实验 A · 照搬「路径深度定公私」目录入口：否决

- 现状：全 src 只有 1 个 index（`client/index.ts`），没有「每域公开面」对象。
- 假设加「跨组只走入口」：需要先给 14 个 host 组 + 9 个 lib 组补入口，再处理 **282 条跨组边 / 81 对 / 121 文件**（最高 17 条/对）。测试的 **955 条**直引同理会撞上新门（241 个目标文件）。
- 这是大重排；按 02 包自己的「Strangler / 先有痛点」，**无局部证据不该做**。`src-layering` 已覆盖更高杠杆的 WHOM 方向，未观察到「绕过入口造成事故」的复发证据。
- 结论：**不搬**（不建 `lib/` 私有层、不装 dependency-cruiser）。已有的零依赖 `importSpecifiers` 解析器 + `src-layering` 就是我们需要的机械面。

### 实验 B · tests-through-entrypoints：不适用

- 本仓没有「每模块 index」这个对象；模块就是文件，公开面就是它的命名导出。测试与调用方**读的是同一批导出**（955 条直引，241 个源文件），并不存在「测试绕过公开面」的第二道缝。
- 所以该条不是漏洞，而是它假定的目录形态不存在。**不照搬**，不立 gate。

### 实验 C · no-circular：实测 0 环，但不加 gate

- 全 src 解析图 DFS = **0 环**（不是只 client）。已有 `findClientImportCycles` 只覆盖 client。
- 不补 host/lib 环 gate 的理由：当前无环（是正证据，不是可复发事故）；`checks/gates` 已 58/58 封顶；按 P2「新检查须具体复发」没有可挂的复发案例。
- 记作**条件**：若将来出现第一条 host/lib 环，再把它并入 `src-layering`（同一 gate 不新增槽位）并补真红负例。

### 实验 D · `client/contract` 的共享面广度筛查（不是候选结论）

- 44 个 TS/TSX 里，**13** 个的 client 业务域消费者 ≤1（去掉 contract 自身与 top 装配后）；3 个「无业务域 consumer」：`company-stream.ts`（仅 contract 内部 + 自己 spec）、`scoped-store.ts`（同上）、`global-style-mount.ts`（仅 `client/index.ts` top 装配）。
- 这是**筛查**，不是判定：`client/contract` 是 Layer 0（允许任何域读），「共享 = 任意域可用」并不等于「已经有两个真实 adapter」；top 装配与 cross-cut 原语（`global-style-mount` 等）也合法。**只值得当 deletion-test 的候选池**，需要按文件读 consumer 与测试再判 —— 本轮未动它、也未把它当 Top。
- 这条是我自己从 [experiments/import-graph-audit.ts](./experiments/import-graph-audit.ts) 的输出里看到的，不是子代理候选；它抵不过有真实摩擦的 hotspot 候选。

## 5. 复跑与限制

- 复跑命令（仓库根，无写盘）：`pnpm exec tsx _backlog/research/deep-modules-and-layout-harvest/experiments/import-graph-audit.ts`
- 统计窗口：`git log --since=2026-11-01 -- packages/company-pack/src`（2026-12-26 截止）；只计相对 import 的**文件级**边，不做符号级/类型级解析；不把 `export type` 单独拆；不把 `.css` 解析进来（82 条未解析相对 specifier 绝大多数是 CSS Module）。
- `lines` 用 `wc -l` 同口径（文件结尾换行不计）。
- 已知空白：`src` 之外的 `checks/` / `tools/` 没有量；本轮不改生产代码，所有候选等用户选。
