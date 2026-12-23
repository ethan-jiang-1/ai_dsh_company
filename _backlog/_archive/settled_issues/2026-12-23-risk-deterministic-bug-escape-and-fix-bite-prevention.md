---
status: 已结
opened: 2026-12-23
---

# 推敲：确定性缺陷防逃逸与修复回咬拦截体系（P0 · 破壁盲审 / 零膨胀 L2 收紧 / 元门禁与定向 PBT）

> 立卡：2026-12-23 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审 / interrogate）— 实跑破壁核验 63ea321b..HEAD，首轮 3 BLOCKER 经 05a8ad7f 修复复核至 BLOCKER = 0
>
> **结论/去向**：note — [确定性缺陷防逃逸以破壁盲审、双轨熔断与元门禁 PBT 闭环](../../../notes/implemented/process/2026-12-23-deterministic-bug-escape-and-interrogate-review.md)
> **来源研究**：[根治重复 Bug 漏网研究题](../../research/stop-recurring-bugs-and-pstack-04/README.md) · [Owner 自我质询与最终裁决](../../research/stop-recurring-bugs-and-pstack-04/2026-12-23-owner-self-interrogation-and-final-decisions.md)
> **兄弟卡**：[L1 结构减熵与旧双轨清零（P1）](../../issues/2026-12-23-risk-l1-structural-subtraction-and-legacy-deletion.md) · [L4 行为评测去污染与活基线（P2）](../../issues/2026-12-23-risk-l4-behavior-eval-decontamination-and-baseline.md)

**问题与期望结果：** R2–R7 全部 `264` 张缺陷卡（`263` 已修 + `1` 撤回）均属确定性轨道，且单上下文修复批平均注入 `4.6` 个 P0/P1 blocker（R7 全盲审拦截 `37` 个；R6 跳过盲审的 `B8–B11` 直接爆出 R7 `12` 张回归/遗漏卡）。期望结果：在不增加第 59 道 gate、不拖慢秒级 `pre-push`、不往 `checks/lib/company-static-audit.ts` 塞脆弱正则启发式的前提下，先用 100% keyless 的三个切片截断单上下文注入、修复回咬与门禁/模拟假绿。
**当前情况：** Slice 1–3 与 `interrogate` 盲审 3 BLOCKER 修复已全部提交（`a57e718a`、`b415c017`、`da34bcf2`、`05a8ad7f`），独立只读复核 `BLOCKER = 0`，已落成决定 Note 并归档。
**未决问题：** 无阻塞；已知 4 项非阻塞残余已如实记入决定 Note。
**下一步：** 已关闭；继续推进兄弟卡 [L1 结构减熵与旧双轨清零（P1）](../../issues/2026-12-23-risk-l1-structural-subtraction-and-legacy-deletion.md)。

## 范围与排除项

- **范围内（3 个正交切片，均 100% keyless）**：
  1. **Slice 1 · 不可跳过 + 实跑破壁盲审（`interrogate`）与 2-strike 熔断看板**：
     - 在既有 `checks/lib/backlog-liveness.ts` 中对新归档（前向生效日，不回填老卡）的 P0 / 材料性 / 多卡修复批机械拒绝 `审查：跳过` 与作者自审顶替；
     - 更新 `docs/policy.md` §P5 与 `_backlog/methods/bug-fix.md`：独立盲审升级为可运行临时只读复现的实跑破壁（仅限 `runtime/tmp/` 零仓库改动，只认精确命令与真实输出，`no verified findings` 合法，硬守 §P3 预算）；
     - 修正 `tools/lib/repo/escape-ledger.ts` 与 `checks/audit/escape-rate-audit.ts`：① 将 `prd-gate`、`compliance-guards`、`delegation`、`requirements-check` 等确定性 TS 缺陷从失败类 13 拆出，恢复真实双轨读数；② 置顶输出 `CIRCUIT_BREAKER` 清单（≥2 波次或引用旧 `BUG-nnn` 回咬链），在 `_backlog/methods/bug-fix.md` §3.8 明确对熔断模块解除「禁重构」保守约束，强制写明隐含前提与证伪观测后再定修法。
  2. **Slice 2 · 零膨胀 L2 收紧（净收紧，不造脆弱启发式）**：
     - 在 `checks/audit/oxlint-check.ts` 启用 `company-static-audit.ts --strict --strict-surplus`，清净现有 `baselineSurplus: 2`；
     - 收紧 `tests/repo/budget/debt-ceiling.spec.ts` 聚合上限至实测值（消除 `testAsNever` `+123`、`testAsUnknownAs` `+30`、`srcAsUnknownAs` `+23`、`srcRecordUnknown` `+14–17` 松弛）；
     - 移除 `checks/lib/company-static-audit.ts` R3 仅禁 `null/undefined as never` 的豁口，封死 `src/` 全量 `as never` 并清零现存 8 处；
     - 修正 `R5:raw-slot-register` 过期报错路径至 `packages/company-pack/src/client/contract/company-slot-register.ts`，补齐 `R3` 替代指引；
     - 对新增/改动代码的 `R4` `catch` 降级要求显式错误码谓词（如 `isEnoent`，防止误吞 `EACCES`/`ELOOP`），同步删掉已被代码锁死的重复散文（`no-prose` 步骤 1–2）。
  3. **Slice 3 · L3 通用元探针 + 真实布局/上游差分 + 3 组零依赖定向 PBT**：
     - 在 `tests/checks/` 新增参数化门禁元探针测试，对全量 CLI 门禁与审计脚本注入未知 flag、失败 git、空目录、损坏 `.zstd` 与软链，断言一律非零 fail-closed 退出；
     - 强化 `tests/checks/deploy-scripts.test.ts` 用真实 `node-entry.ts` 软链卷结构驱动 `backup-local.sh` → `restore-local.sh` 往返，并固化共享键/事件解析与 `vendor/dsh` 真实实现的差分对拍；
     - 复用 `tests/client/contract/attention-parity.property.spec.ts` 的零依赖 `mulberry32` 确定性随机种子模式，仅对 3 个最高复发纯核补齐 PBT：① `Printer↔Parser` 往返（`packages/company-pack/src/client/contract/cultivation-actions.ts`、`packages/company-pack/src/lib/accounting/signoff.ts`、`packages/company-pack/src/lib/docs/yaml-scalar.ts`）；② 有状态序列不变量（`packages/company-pack/src/host/hub/hub-store.ts`、`packages/company-pack/src/host/company-node/hub-docs.ts`、`packages/company-pack/src/lib/company/collaboration-inbox.ts`、`packages/company-pack/src/host/delegation/company-session-pulse.ts`）；③ `packages/company-pack/src/host/fs/workspace-fence-rules.ts` 路径/软链对抗语料。
- **排除项**：
  - 不把 AST diff-mutation 塞进 `pre-push`、不加归档回退必红门（见 [rejected Note](../../../notes/rejected/testing/2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md)）；
  - 不新增第 59 道 gate（严守 `MAX_GATES = 58`）；
  - 不在 `checks/lib/company-static-audit.ts` 手写复杂原型链/第二套 FS AST 启发式（改在 P1 卡用 L1 数据结构与烧空既有白名单解决）；
  - 不贴日历到期日（`expires: YYYY-MM-DD`），不建独立常驻《规则 ↔ 强制器对照表》（避免同步债）；
  - 不做大规模 `src/` 架构拆分（归 [P1 卡](../../issues/2026-12-23-risk-l1-structural-subtraction-and-legacy-deletion.md)）；不跑真模型 L4（归 [P2 卡](../../issues/2026-12-23-risk-l4-behavior-eval-decontamination-and-baseline.md)）；`vendor/dsh/` 绝对零字节改动。

## 已知与未决

- **历史 ADR 与否决边界核对**：已核对全部 6 份 `notes/rejected/` 护栏——尤其尊重 `notes/rejected/testing/2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md`（不碰秒级 `pre-push`）与 `notes/rejected/process/2026-10-04-parallel-adr-dir-and-generated-note-index.md`（不建平行索引）；相关现行依据 = [首提质量体系](../../../notes/implemented/process/2026-12-21-first-shot-commit-quality-system.md)、[债务天花板与指纹](../../../notes/implemented/process/2026-12-09-quality-gate-debt-ceiling-and-fingerprint.md)、[门禁结构化解析](../../../notes/implemented/process/2026-12-23-gates-structured-parsing-and-evidence-hardening.md)。
- **已知残余**：现有 30 道簿记门禁 12 秒内全绿且并非 bug 源头，本卡不对它们做大规模合并重构；`debt-ceiling.spec.ts` 仍保留聚合天花板（仅消除松弛，不建第二套逐文件镜像）。

## 方案与取舍

- **为什么不手写原型链/FS 启发式？** `12-21` R5 凭据规则次日即遭 4 处绕过（`BUG-926..929`）已证明脆弱启发式会反过来产 bug；用 P0 的元探针/PBT 守底 + P1 的 L1 换数据结构与烧空既有白名单，才是长期净减熵解。
- **为什么用 `mulberry32` 而非新引 `fast-check`？** 本仓 `tests/client/contract/attention-parity.property.spec.ts` 已有成熟零依赖确定性种子模板，避免新增外部 npm 依赖与供应链面。

## 事实与读者

- 事实（新增/修改）：盲审硬闸生效日、双轨失败类 13 拆分口径、`CIRCUIT_BREAKER` 触发读数、零膨胀 L2 棘轮收紧、参数化元探针与 3 组定向 PBT。
- 唯一入口：`checks/lib/backlog-liveness.ts`、`checks/audit/oxlint-check.ts`、`checks/lib/company-static-audit.ts`、`tools/lib/repo/escape-ledger.ts`、`tests/repo/budget/debt-ceiling.spec.ts`。
- 读载体 / 写载体：研发代理与维护者在 `pnpm verify` / `pnpm lint` / `pnpm test:checks` / `pnpm test` 消费裁决。
- 环境坏法：根目录/空目录假绿、失败 git 吞错、损坏 `.zstd`、真实软链卷布局与 mock 漂移。

## 验收标准

| 面 | 命令 | 断言 | 红形态 |
|---|---|---|---|
| 盲审硬闸与 2-strike 熔断 | `pnpm test tests/tools/backlog-liveness.spec.ts tests/tools/escape-ledger.spec.ts && pnpm exec tsx checks/audit/escape-rate-audit.ts --self-test` | 新归档 P0/材料性/多卡修复批含 `审查：跳过` 或作者自审即红；确定性守卫/解析缺陷不再桶入失败类 13；`CIRCUIT_BREAKER` 准确置顶 ≥2 波/回咬模块 | 放行 `审查：跳过`、失败类 13 仍误含 `prd-gate`、漏报回咬热点 → 红 |
| 零膨胀 L2 收紧 | `pnpm lint && pnpm test tests/repo/budget/debt-ceiling.spec.ts tests/tools/company-static-audit.spec.ts` | `--strict-surplus` 启用且 surplus = 0；`debt-ceiling.spec.ts` 上限贴齐实测（零百条松弛）；`src/` 任意 `x as never` 全禁且存量 = 0；`R5:raw-slot-register` 指引路径真实存在 | 保留松弛或 surplus、写入任意 `x as never`、旧路径提示未修 → 红 |
| 门禁元探针与真实布局/差分 | `pnpm test:checks && pnpm test tests/tools/session-store-key.spec.ts` | 全量受测 CLI 门禁/审计对未知 flag、失败 git、空目录、损坏 `.zstd`、软链均非零退出；S4 真软链卷往返绿；`vendor/dsh` 差分对拍绿 | 任一门禁对反常输入 exit 0、软链卷备份拒收、差分漂移 → 红 |
| 3 组零依赖定向 PBT | `pnpm test tests/lib/ tests/host/hub/ tests/host/company-node/ tests/host/fs/` | 固定 `mulberry32` 种子跑通 3 组高复发纯核往返/状态机/路径对抗不变量，零失败 | 注入往返丢字段、墓碑复活、软链逃逸 → 红 |
| 全量门禁零退化 | `set -o pipefail && pnpm verify && pnpm typecheck && pnpm dup` | `gate-wiring ×58/58` 未破封顶；`vendor-pin`/`vendor-clean` 绿；全量类型与重复检测绿 | 新增第 59 道门、类型错、重复克隆 → 红 |

## 落地证据

- **提交链**：`a57e718a`（Slice 1）· `b415c017`（Slice 2）· `da34bcf2`（Slice 3）· `05a8ad7f`（`interrogate` 首轮 3 个 BLOCKER 与 non-blocking #4/#5/#6 修复，复核 `BLOCKER = 0`）。
- **改动面**：`checks/lib/backlog-liveness.ts`、`tools/lib/repo/escape-ledger.ts`、`checks/audit/escape-rate-audit.ts`、`docs/policy.md`、`_backlog/methods/bug-fix.md`、`checks/audit/oxlint-check.ts`、`checks/lib/company-static-audit.ts`、`checks/lib/static-audit-baselines.json`、`tests/repo/budget/debt-ceiling.spec.ts`、`tools/drivers/cli-args.ts`、`checks/audit/surface-matrix-audit.ts`、`checks/audit/verifier-calibration-audit.ts`、`checks/audit/coverage-ratchet.ts`、`checks/pre-push-surfaces.ts`、`checks/audit/quality-loop-audit.ts`、`checks/audit/refactor-drift-audit.ts`、`packages/company-pack/src/host/fs/safe-file.ts`、`packages/company-pack/src/host/run-bundle/paths.ts`、`tests/checks/meta-gate-fail-closed.test.ts`、`tests/checks/deploy-scripts.test.ts`、`tests/host/contract/dsh-producer-consumer-contract.spec.ts`、3 组 `mulberry32` PBT 套件（含 `cultivation-actions-roundtrip.property.spec.ts`）与 `docs/testing.md`。
- **实跑验证**：`pnpm typecheck && pnpm lint && pnpm dup && pnpm test:checks && pnpm test && pnpm verify && pnpm notes:audit --strict` 及 `pnpm exec tsx checks/audit/escape-rate-audit.ts --self-test` 全绿（`asNever=0`、`baselineSurplus=0`、`unfilteredFallbackCatch=113`、`live fixed_bugs=267 probabilistic=0`、`MAX_GATES=58/58` 未破封顶）。

## 关闭条件

Slice 1–3 全部落树并各自通过独立只读实跑破壁盲审（blocker = 0），上表全部命令实跑全绿，在 `notes/implemented/process/` 落成决定 Note 并完成重复散文删除与 `pnpm verify` 绿灯后，翻 `可关闭：是` 并归档。
