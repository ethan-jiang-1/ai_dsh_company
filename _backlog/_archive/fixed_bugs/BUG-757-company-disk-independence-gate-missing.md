---
status: 已修
severity: P0
opened: 2026-12-18
---

# BUG-757：公司盘独立性无启动门禁：节点/值班投影盘可嵌在 boot 或已初始化祖先盘下而被错锚

> 严重级别：P0（阻断）｜发现：2026-12-18｜状态：已修｜授权：用户 2026-12-18（RFC 批准 S0 全批）｜审查：agent（独立盲审）— s0-blind-review：B1/B2 cleared；B3 旧 owner Note 更新并互链后无剩余 blocker（2026-12-18）
>
> **留痕**：Note notes/implemented/architecture/2026-12-18-company-disk-independence-gate.md

## 症状

节点盘/值班投影盘没有独立的启动身份门禁：

1. 盘带 seed 但缺自己的 `.dsh-company/bundle.json` 时，`resolveCompanySessionRoot` 会按祖先找到外层已初始化公司盘；盘带 bundle 但嵌在 boot 或含 `kb`/`deliverables` 的祖先下时，仍可能被 boot 包含优先或最外层祖先规则改锚。S1 验证 V5 的 E3b 实测：在仓根有 `.dsh-company` 的目录树里，仓内投影盘会被锚到仓根，并读到本不该看到的公司盘文件。
2. 当前没有任何门禁在创建/启动节点或值班盘之前检查“每个盘必须是独立根”；`validateCompanyHome` 只查危险根，不查公司盘祖先，因此嵌错的盘能静默启动。
3. 仓根仍有历史 `.dsh-company`（有 bundle/kb/deliverables），是开发树内最直接的劫持者；它不删除、不归档就会让 `runtime/e2e/team-sim` 里的盘中招。

影响面：所有节点公司盘与值班投影盘；错锚会取消节点间/本人与值班之间的隐私隔离。owner 单盘（boot 包含自身）在正常独立部署下不受影响。

## 运行面

host/workspace 公司盘锚定与启动门禁（`session-company-root.ts` 的 resolver 不应重写，新增独立盘判据供 `dev:team` / 部署启动器消费）；S0 的仓根 `.dsh-company` 处置；S1 `dev:team` 启动前必须调用。

## 复现

```sh
pnpm test tests/host/workspace/company-disk-independence.spec.ts
```

修复前实跑（Node 24.23.0）关键输出：

```text
× 嵌套在已初始化公司盘（只有 kb，或 bundle+kb）下 → 拒绝
  AssertionError: expected undefined to be 'inside-company-ancestor'
× 在 boot 内（即使自带 bundle）→ inside-boot；切到 boot=self 不误拒
  AssertionError: expected undefined to be 'inside-boot'
× 缺 bundle、缺盘、非目录分别拒绝；bundle-only 祖先不劫持自带 bundle 的盘
  AssertionError: expected undefined to be 'missing-bundle'
```

## 根因与证据

1. **resolver 的既有语义是会话定位，不是启动身份断言**：它故意支持“boot 包含优先 / 最外层已初始化祖先”，因此会接受并改锚嵌套盘；这不适合当节点/值班盘的放行判据，需要一个独立判据把“嵌在别盘下”显式拒绝。
2. **`validateCompanyHome` 不查公司盘祖先**：S1 验证 V8 已有实测；危险根名单之外，没有任何 startup gate 检查 `.dsh-company/kb` / `deliverables` 祖先或 boot 包含。
3. **仓根 `.dsh-company` 仍在**：约 112K 历史残留；活跃盘在 `company-workspace/.dsh-company`。根盘有 bundle/kb/deliverables，处在仓内任何盘的祖先链上，E3b 已复现劫持。
4. **没有 bundle 自带**：当前 helper 未拒绝缺 bundle 的盘；任何调用方只能靠 resolver 回退到外层。

红测确认：新增 `companyDiskIndependenceProblem` 测试当前 3 项红（见复现）；独立盘（bundle+kb）与 boot=self 的正例已绿，bundle-only 祖先不劫持自带 bundle 盘的边界已绿。

## 失败类与同类排查

- **失败类**：6（会话/工作区锚定）＋ 13（Agent 副作用合规的根边界）。
- **同类排查**：`resolveCompanySessionRoot` 的全部消费点（围栏、手册、目录、排错、命令、workspace door、账本）共用 resolver，这一层继续服务“会话定位”，不因本卡改变；新的启动判据只服务“盘是否可作为独立根”，在 `dev:team`/部署处调用。`validateCompanyHome` 保持危险根判据，不混入公司盘祖先规则。仓根 `.dsh-company` 与任何外层 `kb`/`deliverables` 盘同样是祖先链风险，按同一判据覆盖。
- **边界**：`bundle-only` 且没有 `kb`/`deliverables` 的父目录不触发“已初始化祖先”分支；自带 bundle 的子盘能自己定位，所以不误拒。不能把这个边界扩成“任何祖先有 `.dsh-company` 都拒绝”，否则无关空目录会误伤。

## 修复方案与范围

- 新增 host 纯判据 `companyDiskIndependenceProblem({ disk, bootWorkspace? })`：
  1. 盘必须是真实目录，且自带普通文件 `.dsh-company/bundle.json`（缺盘/非目录/缺 bundle 分别拒绝）；
  2. `bootWorkspace` 不是自身时，盘不得在 boot 内；
  3. 严格祖先扫描：盘的任何祖先都不得是已初始化公司盘（`.dsh-company/kb` 或 `deliverables` 普通目录，含仅 kb 的盘）；
  4. 行为断言：`resolveCompanySessionRoot({ cwd: disk })`（以及非自身 boot 时带 boot 的调用）必须回到 disk 自身，code = `not-self-root` 兜底。
- 按已批计划处置仓根 `.dsh-company`：**不删除**，整体移出仓库祖先链归档，保留历史数据；归档位置与日期在落地条目登记。
- 本卡提供可被 `dev:team`（S1）和 S4 部署启动器复用的门禁；本卡不改 resolver 的会话语义，不改 `vendor/dsh`。
- 测试：真临时目录覆盖独立盘、嵌套 boot、嵌套已初始化祖先（kb-only 与 bundle+kb）、缺 bundle、缺盘、非目录、boot=self、bundle-only 祖先。

2026-12-18 已执行根盘归档：`.dsh-company` → `runtime/harness-home/archive/root-dsh-company-2026-12-18/.dsh-company`（不删除）。归档前真实 `company-workspace` 被该判据报 `inside-company-ancestor`，归档后同一调用返回 `undefined`。

盲审 B1 补记：全量测试中 `host-composition` 的无 workspace 用例未控制 cwd，回退到仓库根又生成一份 `.dsh-company`（已再归档到 `runtime/harness-home/archive/root-dsh-company-test-regenerated-2026-12-18/.dsh-company`）。该用例已固定到不可用 cwd（DSH_HOME）并断言不建盘；`company-skeleton` 门禁新增仓根 `.dsh-company` 拒绝分支（真根盘红证 → 移盘后绿）。相关提交 `81561fd0`；全量 `pnpm test` 后仓根无盘。

## 已修判定

`companyDiskIndependenceProblem` 对上述嵌套/缺身份形态返回稳定 code 与可读 reason，独立盘和 boot=self 盘通过；仓根 `.dsh-company` 已不再位于仓库根（归档保留）且 `company-skeleton` 门禁拒绝回驻；全量测试后仓根无盘；S1 `dev:team` 后续消费同一判据。

## 修复证据

- 改动面：`packages/company-pack/src/host/workspace/company-disk-independence.ts`（判据）与 `tests/host/workspace/company-disk-independence.spec.ts`
- 红：修复前 `pnpm test tests/host/workspace/company-disk-independence.spec.ts` → 3 failed / 1 passed（嵌套祖先、boot 包含、缺 bundle 均被放行）
- 绿：接回独立盘判据后 `pnpm test tests/host/workspace/company-disk-independence.spec.ts` → 1 file / 4 tests passed
- 提交：commit 4c000bfb

盲审 B1 追加：根盘重生修复与 verify 门禁的提交见 `81561fd0`；该提交在真实根盘存在时令 `pnpm verify --only company-skeleton` 红，归档后绿。
