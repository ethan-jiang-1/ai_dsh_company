# Agent Note: 确定性缺陷防逃逸以破壁盲审、双轨熔断与元门禁 PBT 闭环

Status: implemented

> Owns: `checks/lib/backlog-liveness.ts#backlogLivenessProblems`
> Pin: `tests/checks/meta-gate-fail-closed.test.ts`
> Supersedes: 无

## 问题

R2–R7 全部 `264` 张缺陷卡均落在确定性代码/状态/解析/FS/门禁/工具轨道（`0` 次改动触碰 `presets/` 或 `content/`），却在过去 8 波防线后仍出现：
- 单上下文修复批平均注入 `4.6` 个 P0/P1 blocker（R7 强制盲审拦截 `37` 个；R6 跳过盲审的 `B8–B11` 直接衍生 R7 `12` 张回归/遗漏卡）。
- `tools/lib/repo/escape-ledger.ts` 把确定性 TS 守卫与审计 CLI 缺陷误桶入失败类 13，掩盖了真实双轨分布；同时缺跨波次 2-strike 回咬熔断看板。
- 静态防线存在松弛与绕过：`debt-ceiling.spec.ts` 保留上百条空档、`oxlint-check.ts` 未启 `--strict-surplus`、`src/` 仅禁 `null/undefined as never`、裸 `catch { /* intentional-fallback: ... */ }` 无棘轮、多个审计/门禁 CLI 忽略未知 flag 静默 exit 0、`safe-file.ts` 与 `run-bundle/paths.ts` 物理路径解析重复且前者在悬空/环链/`<symlink>/..` 下 fail-open。

## 决定

在不新增第 59 道 gate（严守 `MAX_GATES = 58`）、不拖慢秒级 `pre-push`、不往 `company-static-audit.ts` 塞脆弱启发式的前提下，落地三切片闭环：

1. **Slice 1 · 不可跳过破壁盲审（`interrogate`）与双轨/熔断读数**（`a57e718a`、`05a8ad7f`）：
   - `checks/lib/backlog-liveness.ts` 前向生效（`opened >= 2026-12-24`）：归档 `已修` P0 卡、共享提交 SHA 前 7 位的多卡批、`毕业：做` 且 `去向 ∈ {note, rfc}` 的 `settled_issues` 一律机械拒绝 `审查：跳过` 及各类自审/占位变形（剥离反引号与粗体、跨 12 行扫到首个 `##` 标题前）。
   - `docs/policy.md` §P5 与 `_backlog/methods/bug-fix.md` §3.8 / §6 升级为只读实跑破壁盲审（临时复现仅限 `runtime/tmp/`）并对 ≥2 波/回咬模块解除禁重构保守约束。
   - `tools/lib/repo/escape-ledger.ts` 将确定性解析/守卫/审计 CLI 关键字迁出失败类 13（现行 267 张活归档卡 `probabilistic=0`），置顶输出 `CIRCUIT_BREAKER`。
2. **Slice 2 · 零膨胀 L2 收紧**（`b415c017`、`05a8ad7f`）：
   - `checks/audit/oxlint-check.ts` 全路径启用 `--strict --strict-surplus`；清净 `baselineSurplus=2` 至 `0`。
   - `tests/repo/budget/debt-ceiling.spec.ts` 聚合上限收紧至实测值（`srcAsUnknownAs=59`、`srcRecordUnknown=59`、`testAsNever=470`、`testAsUnknownAs=156`、`UNKNOWN_CAST_CEILING=220`）。
   - `checks/lib/company-static-audit.ts` R3 封死 `src/` 全量 `as never` / `as (never)` / `as never & T` / `<never>x` 并清零存量 `7→0`，修正 `R5:raw-slot-register` 报错路径并补 R3 替代指引；新增 R4 `unfilteredFallbackCatch` 棘轮（实测从 `115` 收紧至 `113`）。
3. **Slice 3 · 元门禁 fail-closed、S4/DSH 差分与 3 组零依赖 PBT**（`da34bcf2`、`05a8ad7f`）：
   - `tools/drivers/cli-args.ts` 新增 `validateKnownFlags` / `exitOnUnknownFlags`，前置接线至 6 个此前 fail-open 的 CLI（`surface-matrix-audit`、`verifier-calibration-audit`、`coverage-ratchet`、`pre-push-surfaces`、`quality-loop-audit`、`refactor-drift-audit`），并补齐 `--help` 与 `--rename=` 支持。
   - 新增 `tests/checks/meta-gate-fail-closed.test.ts`（动态扫描全量 12 审计脚本 + 3 门禁入口、失败 `git`、空根目录、损坏 `.jsonl.zstd`、外部软链）与完整 `node-entry.ts` S4 布局往返、并发无 `callId` `tool-workflow/run-start` 差分对拍。
   - 新增 3 组固定 `mulberry32` 种子 PBT 套件（零新 npm 依赖），实测当场捕获 `safe-file.ts#canonicalRealPath` 未跟随悬空软链；随 `interrogate` 复核收敛为单一物理路径原语 `safe-file.ts#resolveRealPathResult`（供 `run-bundle/paths.ts#resolvePhysicalPath` 复用，净删 32 行），`isInside` 对环链/超跳/`EACCES`/`<symlink>/..` 均 fail-closed 返回 `false`。

## 备选方案

### 为什么不把 diff-mutation 塞进 `pre-push` 或新增第 59 道 gate

`pre-push` 秒级热路径与归档回退必红门已在 [rejected Note](../../rejected/testing/2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md) 明确否决；门禁封顶 `MAX_GATES = 58`（`docs/policy.md §P2`）。收紧既有门禁与补测试层元探针零膨胀且直击漏网面。

### 为什么不手写原型链/FS AST 启发式或日历到期日

脆弱自定义启发式本身会反产绕过与修复回咬，日历到期日易流于改日期表演；对应存量债改在后续 P1 卡用 L1 数据结构减熵与烧空白名单解决。

### 为什么用 `mulberry32` 而非新引 `fast-check`

复用 `tests/client/contract/attention-parity.property.spec.ts` 既有确定性种子模式，零新增外部供应链依赖。

## 后果

- **付出**：新归档 P0/多卡修复批与 `note`/`rfc` 问题卡必须投入独立只读破壁盲审；`src/` 不再允许任何形式 `as never`/`<never>`，新增带 `intentional-fallback` 的 `catch` 须绑定错误参数；CLI 拒绝拼错旗标。
- **买到**：单上下文修复回咬与静默假绿被机械拦截，`debt-ceiling` 消除百条松弛，物理路径解析收口单一原语并修复真实悬空/环链 fail-open 漏洞。
- **已知非阻塞残余**：① `safe-file.ts#resolveRealPathResult` 传入相对路径且 `cwd` 下含 `<symlink>/..` 时仍先走 `resolve(path)`（`resolvePhysicalPath` 显式拼 `base` 无此问题）；② `containsNeverType` 暂未覆盖全 `never` 联合（`never | never`）；③ `backlog-liveness` 的 `todo|tbd|n/a` 暂只匹配 `审查：` 紧随首词；④ `quality-loop-audit.ts --self-test` 存在既往 `disposition-value` 失败（未属本次回归，留待后续清理）。

## 验证

- 盲审硬闸、双轨与熔断：[backlog-liveness.spec.ts](../../../tests/tools/backlog-liveness.spec.ts)、[escape-ledger.spec.ts](../../../tests/tools/escape-ledger.spec.ts)、`checks/audit/escape-rate-audit.ts --self-test`。
- 零膨胀 L2 收紧：[company-static-audit.spec.ts](../../../tests/tools/company-static-audit.spec.ts)、[debt-ceiling.spec.ts](../../../tests/repo/budget/debt-ceiling.spec.ts)、`pnpm lint`（含 `--strict --strict-surplus`）。
- 元探针、S4/DSH 差分与 PBT：[meta-gate-fail-closed.test.ts](../../../tests/checks/meta-gate-fail-closed.test.ts)、[deploy-scripts.test.ts](../../../tests/checks/deploy-scripts.test.ts)、[dsh-producer-consumer-contract.spec.ts](../../../tests/host/contract/dsh-producer-consumer-contract.spec.ts)、[parser-printer-roundtrip.property.spec.ts](../../../tests/lib/docs/parser-printer-roundtrip.property.spec.ts)、[cultivation-actions-roundtrip.property.spec.ts](../../../tests/client/contract/cultivation-actions-roundtrip.property.spec.ts)、[collaboration-state-machine.property.spec.ts](../../../tests/host/hub/collaboration-state-machine.property.spec.ts)、[workspace-fence-adversarial.property.spec.ts](../../../tests/host/fs/workspace-fence-adversarial.property.spec.ts)。
- 若回退盲审关键词归一化、`containsNeverType`、`resolveRealPathResult` 环链/悬空/`<symlink>/..` 保护或任一 CLI `exitOnUnknownFlags` 接线，上述对应负例立即转红；全量门禁由 `backlog-liveness`、`company-root-carriers`、`notes-format` 与 `gate-wiring`（封顶 `58`）守护。
