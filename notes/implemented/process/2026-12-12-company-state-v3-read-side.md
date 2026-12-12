# Agent Note: company-state 读侧扫描统一走 v3 `.dsh-company/kb`

Status: implemented

> Owns: `checks/gates/ledger-participation.ts`
> Pin: `tests/checks/ledger-participation.test.ts`
> Supersedes: 无

## 问题

v3 把公司状态从 `company-workspace/kb` 迁到 `<workspace>/.dsh-company/kb`，但两个读侧扫描器没迁：`ledger-participation` 读 `company-workspace/kb/motion-ledger.md`（不存在）→ 走正式 SKIP，本机台账从未被审；`markdown-links` 扫 `company-workspace/AGENTS.md` / `kb` / `templates`（都不存在）→ 扫描面里没有真实的 `.dsh-company/kb` 文档。两个门禁都绿。

## 决定

1. 路径唯一源 = `RUN_BUNDLE_PATHS`（`packages/company-pack/src/lib/shared/run-bundle-paths.ts`）：`ledger` / `kb` / `readme`，不再在门禁里手写 `.dsh-company` 段。
2. `ledger-participation` 读 `company-workspace` + `RUN_BUNDLE_PATHS.ledger`；台账缺席仍走正式 SKIP（fresh clone/CI 没有 dev 台账），本机有台账时真审。
3. `markdown-links` 扫 `.dsh-company/README.md` + `.dsh-company/kb/**`（沿用 `journal` / `deliverables` 排除），删掉旧 `company-workspace/templates` / `kb` 路径；仓库源文档断链 FAIL，公司盘断链 WARN（本地证据面，不阻塞提交；无 warn 通道时 fail-closed）。
4. 同族清理：entry-probe Q3 与 deliverables-audit 的合同家改 `packages/company-pack/content/AGENTS.md` + `content/generic/deliverable-states.md`；旧 `company-workspace/AGENTS.md` 从 probe 允许面移除，不再假通过。
4. 回归测试：`tests/checks/ledger-participation.test.ts`（合法/非规范/缺席/旧路径坏数据四例）与 `tests/checks/md-links-v3.test.ts`（v3 断链红、旧路径不扫）；`tests/repo/docs/foundation-links.spec.ts` 的 fixture 同步到 v3。

## 备选方案

- **保留旧路径并兼容双读**：同一条台账有两个家，v3 写入后旧文件可长期为空，门禁仍假绿；不选。
- **只修 ledger 不修 md-links**：公司文档断链继续漏；同一个 v3 根因不一次收口；不选。
- **台账缺席改红**：fresh clone/CI 没有 dev 台账，会把正常环境弄红；保留正式 SKIP 并登记；不选。

## 后果

- 买到：本机台账真正被审；公司 kb 文档进入链接检查；两个门禁的绿有对象。
- 付出：`md-links` 的文件数上升（公司 kb 文档纳入），真实断链会红；`ledger-participation` 在本机从 SKIP 变 PASS，CI 仍 SKIP。
- 未覆盖：`company-workspace` 仍是 dev-only（gitignored；fresh clone/CI 无），CI 不跑公司盘审计；本机 `md-links` 对 `.dsh-company/kb` 的断链报 WARN，不阻塞提交；无 warn 通道的旧宿主仍 fail-closed。

## 验证

- `pnpm verify --only ledger-participation`：本机台账合法时 PASS；非规范序/空/非角色名时点名行；台账缺席时 SKIP。
- `pnpm verify --only md-links`：仓库源文档断链 FAIL；`.dsh-company/kb` 断链报 `WARN md-links-company`（无 warn 通道时 FAIL）；旧 `company-workspace/kb` 断链不再被扫。
- `pnpm test:checks`：`tests/checks/ledger-participation.test.ts` 与 `tests/checks/md-links-v3.test.ts` 的负例。
- `pnpm test tests/repo/docs/foundation-links.spec.ts`：v3 fixture 的发现面。
