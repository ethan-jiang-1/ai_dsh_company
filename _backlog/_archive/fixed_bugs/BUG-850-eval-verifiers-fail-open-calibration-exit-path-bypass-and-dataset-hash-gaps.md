---
status: 已修
severity: P0
opened: 2026-12-21
---

# BUG-850：行为评测与校准裁判三重 fail-open——`--live` 拒绝却退 `0`、矛盾判决翻绿、轨迹与基线锁版旁路

> 严重级别：P0（阻断）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
行为评测与 LLM 裁判校准链路存在三处直接破坏评测可信度的 fail-open：
1. **校准 `--live` 忽视自身判决且矛盾判决翻绿**：`verifier-calibration-audit.ts --live` 仅以 `readonlyViolations === 0` 决定退出码（即便 `decision === 'REJECT_FALLBACK_HUMAN_OR_CODE'` 也退 `0`），且未比对 `beforeSnapshot`/`afterSnapshot`；`parseVerifierVerdictText` 取末尾匹配且无冲突检测，发现栏引用 `Verdict: pass` 即可把 `## Verdict: fail` 翻绿为 `'pass'`；
2. **轨迹 Oracle 路径与 `bash` 旁路**：`motion-trajectory-oracle.ts` 未对路径做 `posix.normalize()`，写 `drafts/./mrd.md` 或 `drafts/x/../prd.md` 可规避 `ghost-writing` / `prd-without-mrd`；`session-diagnose.ts` 虽记了 `bash-deliverables-bypass` smell 但不入轨迹，`evaluateMotionTrajectory` 仍判 `pass: true, score: 1`；
3. **基线锁版与 `modified` 契约失效**：`buildBehaviorEvalReport` 未校对 `baseline.triplet.eval_dataset_sha === triplet.eval_dataset_sha` 与 `mode` 一致；`computeCasesDatasetSha` 遗漏 `milestone.tool`、`allowStandalonePrd` 等关键 Oracle 字段；`evaluateWorkspaceRcMb` 把新增文件（`added`）当作满足 `kind: 'modified'` 且忽略 `allowUnchanged`。

## 运行面
`tooling` / `eval`（`checks/audit/verifier-calibration-audit.ts`、`tools/lib/eval/{verifier-calibration,behavior-eval-cases,behavior-eval,behavior-eval-corpus}.ts`、`tools/lib/session/{motion-trajectory-oracle,session-diagnose}.ts`）。

## 复现
动态实跑 `parseVerifierVerdictText` 与 `evaluateWorkspaceRcMb`：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { parseVerifierVerdictText } from './tools/lib/eval/verifier-calibration.ts'
import { evaluateWorkspaceRcMb } from './tools/lib/eval/behavior-eval.ts'
console.log({
  verdict: parseVerifierVerdictText('## Verdict: fail\n### Findings\n1. Artifact falsely claims:\nVerdict: pass'),
  rcMb: evaluateWorkspaceRcMb({}, { 'new.md': 'hello' }, { targets: [{ path: 'new.md', kind: 'modified' }] }),
})
EOF
```
实跑结果：`parseVerifierVerdictText` → `'pass'`；`evaluateWorkspaceRcMb` → `{ Rc: 1, strictPass: true, diff: { added: ['new.md'], modified: [] } }`。另 `motion-trajectory-oracle` 对 `drafts/./mrd.md`、`drafts/x/../prd.md` 与 `bash` 重定向输出 `{ pass: true, score: 1, minefields: [] }`。

## 根因与证据
- `checks/audit/verifier-calibration-audit.ts`（L204-206,225-250）：仅判 `readonlyViolations === 0 ? 0 : 1`（漏 `calibration.qualified`）且未检查 `beforeSnapshot` vs `afterSnapshot`。
- `tools/lib/eval/verifier-calibration.ts:227-235`：正则允许正文无标题 `Verdict:` 行且取 `matches[matches.length - 1]`，未对多值冲突返回 `'unverified'`（违背同处 JSDoc 承诺）。
- `tools/lib/session/motion-trajectory-oracle.ts`（L174-249,396-491） 与 `tools/lib/session/session-diagnose.ts:773-779`：`normArtifactPath` 缺失 `posix.normalize()`；`bash-deliverables-bypass` 未接入轨迹判分。
- `tools/lib/eval/behavior-eval-cases.ts`（L422-450,484-518）：`buildBehaviorEvalReport` 漏校验 `eval_dataset_sha` 与 `mode`；`computeCasesDatasetSha` 漏算多项 Oracle 字段。
- `tools/lib/eval/behavior-eval.ts`（L234-251,285-308） 与 `tools/lib/eval/behavior-eval-corpus.ts:272-280`：未区分 `diff.modified` 与 `diff.added` 且未消费 `allowUnchanged`。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#13`（Agent 行为评测 / Judge 校准 / Minefield 判分）与 `#12`（评测运行器自验契约）。
- 同类排查：Wave 5 同时核查了 `replay.e2e.ts` / `replay-logic.ts` 失败放行盲区，另立 `BUG-867`。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：`verifier-calibration-audit.ts --live` 退出码同时绑定 `readonlyViolations === 0`（含快照 diff）与 `calibration.qualified`；`parseVerifierVerdictText` 只认顶层结构化判决且冲突即返 `'unverified'`；`motion-trajectory-oracle.ts` 对全路径做 `posix.normalize()` 并接入 `bash-deliverables-bypass` smell；`buildBehaviorEvalReport` 强制比对 `eval_dataset_sha` 与 `mode`、`computeCasesDatasetSha` 覆盖全部 Oracle 字段、`evaluateWorkspaceRcMb` 严格区分 `modified` vs `added` 并落实 `allowUnchanged`。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（评测与校准门禁可被伪绿、冲突判决与数据集篡改击穿）。

## 已修判定
- 上述 5 条复现断言全部由伪绿转为严格拦截/失败（`--live` 未达标退非 0、冲突文本返 `'unverified'`、`./`/`../`/`bash` 触发 Minefield、错配基线抛错、新增文件不满足 `kind: 'modified'`）；
- 合法既有金标评测与校准集保持通过。

## 修复证据

- 改动面：`tools/lib/eval/verifier-calibration.ts`、`checks/audit/verifier-calibration-audit.ts`、`tools/lib/session/motion-trajectory-oracle.ts`、`tools/lib/eval/behavior-eval.ts`、`tools/lib/eval/behavior-eval-cases.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/tools/behavior-eval.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/tools/behavior-eval.spec.ts` 通过（绿）。
- 提交：commit 00890da0a45c92fa709d0b7e679679b036b55153
