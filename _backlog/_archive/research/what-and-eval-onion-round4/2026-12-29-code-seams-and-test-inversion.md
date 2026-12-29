---
topic: 源码深模块、公开 Seam 倒挂、R3 半接线与测试套健康度审计
intent: 直接从 HEAD 0de452e0 源码测量 LOC 比例、99.3% 深引测试、src-layering 盲区、未闭环工具/Zod/codec 与 HQ 耦合真相
---

# 源码深模块、公开 Seam 倒挂与测试套健康度审计（HEAD `0de452e0`）

## 一、体量倒挂全景

| 维度 | 代码文件 | 代码 LOC | 相对 `src/` |
|---|---:|---:|---:|
| 产品源码 `packages/company-pack/src/` | 297 | **72,535** | **1.00×** |
| ├─ `src/index.ts` / `host/` / `lib/` / `client/` | 1 / 103 / 62 / 131 | 634 / 26,785 / 12,941 / 32,175 | — |
| 测试套 `tests/`（469 spec + 34 `.test.ts` + 21 helper） | 524 | **153,286** | **2.11×** |
| 治理与工具 `checks/` + `tools/` + `probes/` | 301 | **83,038** | **1.14×** |

*(Top 3 最大源码：`host/cultivation/cultivation.ts` 1,609L、`client/locales.zh.ts` 1,150L、`client/locales.en.ts` 1,134L；其次 `company-session-pulse.ts` 983L、`compliance-guards.ts` 982L、`client/index.ts` 935L、`live-matter-desk.tsx` 921L、`collaboration-inbox.ts` 907L、`hub-store.ts` 904L、`board-decision-card.tsx` 843L、`company-hq.tsx` 833L、`prd-gate.ts` 818L、`requirements-check.ts` 802L。)*

## 二、模块深度与 Seam 现实（对照 `06` 与 `setup-ts-deep-modules`）

1. **99.3% 测试穿透内部实现**：`packages/company-pack/package.json` 仅声明 `src/index.ts` 与 `src/client/index.ts` 两个公开入口。在 296 份接触 `src/` 的测试文件中，**294 / 296（99.3%）** 直接导入深层内部文件（`host/` 136/136、`lib/` 143/143、`client/` 106/107）。
   - **体制根因**：[`tests/repo/structure/mirror.spec.ts`](../../../../tests/repo/structure/mirror.spec.ts) 强锁 `tests/{host,lib,client}/<subdir>` 与 `src/{host,lib,client}/<subdir>` 1:1 目录镜像，物理上鼓励横向逐内部文件单测而非贴公开 Seam 测试。
2. **`srcIn = 1` 浅拆簇（116 / 296 = 39.2%）**：
   - `client/ux/` 25 文件 / 8,227L（`company-hq.tsx` 独自拥有 6 颗卫星文件）
   - `client/wiring/` 12/12（100%）/ 1,930L
   - `host/delegation/` 9/11 / 3,515L、`host/commands/` 8/16 / 2,088L、`host/company-node/` 8/18 / 2,254L、`host/cultivation/` 7/8 / 2,627L
   - 微型透传文件示例：`client/contract/cx.ts`（4L）、`client/wiring/delegation-keys.ts`（9L）、`client/tabs/company-tabs.tsx`（13L）、`client/wiring/error-text.ts`（14L）、`lib/cultivation/cultivation.ts`（17L）。
3. **`checks/gates/src-layering.ts` 的 7 处盲区**：
   - ① 不扫描 `tests/`（零公开 Seam 强约束）；② 无模块入口/私有子目录概念；③ **`host/` 零域边界**（实测 **247 条跨子域边 / 10 对双向耦合**：`company-node↔cultivation`、`delegation↔prompt`、`fs↔prompt`、`fs↔run-bundle`、`fs↔startup`、`fs↔workspace`、`logging↔run-bundle`、`prompt↔shared`、`run-bundle↔shared`、`run-bundle↔workspace`）；④ **`lib/` 零域边界**（实测 **64 条跨子域边 / 1 对双向耦合**：`accounting↔presence`）；⑤ `host/` 与 `lib/` 未接入 `findClientImportCycles`（**`EXP-R4-5` 实测三层当前均 0 环**，可零成本立刻开闸）；⑥ `client/contract/` 膨至 48 文件 / 7,271L（**精确核验为 8 文件仅 ≤1 跨域消费者**，`scoped-store.ts` 与 `company-stream.ts` 有 `contract/` 内消费者）；⑦ 不拦 `tools/` 直引内部 `src/host/hub/hub-server.ts` 与 `team-disks.ts`。

## 三、仍敞开的结构性缺陷水龙头

### 3.1 `JSON.parse` 与手写 Markdown/YAML 解析
- **`JSON.parse` 共 59 处：仅 10 处（16.9%）经 Zod 校验，49 处（83.1%）裸解析**（`src/host/` 2/26、`src/lib/` 8/24、`src/client/` 0/8、`src/index.ts` 0/1）。高危裸解析点：
  - HTTP/DB 边界：`hub-server.ts:570`、`consult-http.ts:65`、`hub-store.ts:750`（R3 漏网）、`hub-notice-outbox.ts:81`、`hub-docs.ts:62`。
  - `localStorage` 裸强转：`board-decision-card.tsx:243`、`signoff-card.tsx:59`、`instance-guard.ts:25,48,118`、`error-ring.ts:189`、`float-geometry.ts:91`。
  - 宿主核心状态：`src/index.ts:485`、`bundle-manifest.ts`、`lease.ts:154`、`presented-domain.ts:95`、`catalog-state.ts:46`、`startup-settings.ts`、`attention.ts:553`（R3 漏网）、`session-events.ts:314`（R3 漏网）。
- **零 `mdast` / `yaml` 运行时依赖**：`packages/company-pack/package.json` 不含任何标准解析器，100% Markdown/frontmatter 解析仍靠手写扫描与正则（`markdown-shape-core.ts` 695L、`requirements-check.ts` 802L、`prd-check.ts` 617L、`cultivation-record.ts` 480L、`yaml-scalar.ts` 138L、`bootstrap.ts:534,567,650`、`motion-resource-text.ts`）。

### 3.2 Client↔Host 斜杠命令协议（7 命令 / 23 子命令）
- **完全对称接线（7/23）**：`/company-settings`（4）、`/deliverables`（2）、`/company-diagnostics client-error`（1，仍手动 `JSON.parse`）。
- **半接线（3/23）**：`/req`、`/prd`、`/delivery` 的 `decodeCheckCommand` 已接宿主，但 **`encodeCheckCommand` 零生产调用**，`company-resources-plumbing.tsx:203` 仍手拼字符串。
- **零 codec（13/23）**：`/cultivation` 全部 **12 个子命令**（`cultivation-actions.ts:204-392` 字符串切片+正则刮回执，`cultivation.ts:423-478` 手拆）+ `/company-diagnostics status`（1）。

### 3.3 宿主工具防线绕过（8 处 `defineTool`）
- **已包 `defineCompanyHostTool`（2/6 全局）**：`init_motion`、`validate_deliverable`。
- **绕过工厂（4/6 全局）**：
  - `request_signoff`（`signoff-tool.ts:207,448`）：**零 `sandboxPolicy` 只读检查**，两处手写写闸。
  - `quality_loop_verdict_hash`（`verdict-hash-tool.ts:155,383`）：手抄 35 行沙箱与写闸。
  - `workspace_doors`（`workspace-doors.ts:211`）：裸 `defineTool`。
  - `cultivation_propose`（`cultivation.ts:1445,1568-1570`）：`fs === undefined` 兜底写分支跳过 `sandboxPolicy`。
- **不在 `HOST_TOOL_TIERS`（2 个 per-agent 工具）**：`workflow_runs`、`subagent_retry`。
- **最关键漏洞**：`defineCompanyHostTool` 在 `1752607e` 移除 `mutating` 后不再包裹 `execute()`，下一只写工具就算走工厂仍可能漏写闸（`EXP-R4-2` 已验证带 `onBlocked` 映射器的零 `as unknown as` 包装方案）。

### 3.4 Client React 复杂度与活隐患
- HQ 拆分后横跨 9 文件（4,269L + 526L CSS）共 **72 个 React hooks**（`company-hq.tsx` 27、`hq-loaders.ts` 25、`hq-workshop.tsx` 20），且仍有：
  - 渲染期写 ref（违 React 19 并发纯度）：`company-hq.tsx:249-250`、`hq-loaders.ts:386`。
  - 多节点席位路由不一致：`handleRevokeRule`（`:421`）与 `handleVerifyRule`（`:448`）直发 `primaryId` 而非 `resolveBucketActionTarget`。
  - 双重并发锁（`rulesBusyRef`/`bucketBusyRef` 与 reducer 状态并存）。
  - **10 处 `setInterval` 轮询**（含 `hq-loaders.ts:162` 无条件每 5s 拉 8 份文件 + `AttentionTab.tsx` 2s/15s + 双份 `window.focus` 监听）。
  - `useScopedAsyncLoad` 仅覆盖 3 文件 4 处，其余 13 文件仍手写 `AbortController` + seq refs（`context-wiring.ts:99` 甚至不可取消）。
  - `company-hq.tsx:333-468` 与 `AttentionTab.tsx:139-256` 重复实现 4 源 attention/history 合并逻辑。

### 3.5 `static-audit-baselines.json` 存量豁免
`srcAsUnknownAs` 21、`srcRecordUnknown` 43、`testAsNever` 82、`testAsUnknownAs` 38、`hostRawFsMutatorAllowlist` 11（9 临时至 `2027-06-30`）、`unknownCastExemptionMeta` 44（均至 `2027-06-30`）。

## 四、测试套健康度与 R3 Wave 0/2 真相复盘

- **HQ 测试家族**：7 份 `company-hq*.spec.ts` 共 **6,601 LOC / 69 用例 / 695 `vi.fn()` / 229 `[data-*]`**。`wave3-b/b2/c` 仍占 3,187L 且 **0** `createCompanySlotRuntime`。
- **全仓指标（503 份测试）**：`vi.mock()` 2、`vi.fn()` **1,371**（`tests/client/` 1,303）、`vi.spyOn()` 75、`[data-*]` **781**、`BUG-nnn` 标题 **1,810**（286/503 文件）、残余波次疤痕文件 9 份 / 4,845L。
- **源码文本刮擦反模式**：`cultivation-command.spec.ts` 用 `readFileSync` 直读 `src/` 断言精确变量名 **11 次**；另有 `provider.spec.ts:410` 与 5 份 client spec 同样刮源码文本。
- **R3 Wave 0/2 横向平移实证**：
  - `StrictCompanyT` 与 `encodeCheckCommand` **0 生产调用**；
  - `company-hq.tsx` 抽出至 `hq-loaders.ts` + `hq-state.ts` 净增 **+366 LOC**，且为过 v2 覆盖率地板在 `company-hq-b3.spec.ts:350-537` 补了 **188L 内部 hook `<Probe>` 假测**；
  - `company-hq-round3.spec.ts:117-178` 标题写 “mounts HQ via real SlotTestRuntime”，实际只借 `harness.t()`，仍调用裸 `mountHq` + 15 `vi.fn()`；
  - `bug-graduation.json` 仅 **19/1,204（1.58%）**，且其中 10 条只是给老 1,147L wave3 测试挂了个 JSON 指针，并未删老测（零 `tests/host/`、`tests/lib/` 毕业）。
