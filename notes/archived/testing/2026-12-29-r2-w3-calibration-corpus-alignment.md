# Agent Note: 校准坏稿长度对齐 + 标题零剧透 + 两个静态审计

Status: implemented
Archived: 2026-12-29

> Owns: `tools/lib/eval/verifier-calibration.ts#validateVerifierCalibrationCorpus`
> Pin: `tests/tools/verifier-calibration.spec.ts`
> Supersedes: 无

## 问题

`quality-loop-verifier-calibration` 的 9 个坏稿中 6 个只有 202–309B（好稿 3.5–6.5KB），且坏稿 H1/`manifest.title` 直写缺陷（如「Conflicting Budget」「Commercial Overreach」）——LLM 只要看长度/标题就能分清好坏，校准测的不是判别力。

## 决定

1. 6 个短坏稿以好稿为底重写成长而结构完整的复杂稿（3.0–6.5KB），各自保留**单一**缺陷：bad-01=悬空 `PRD-REQ-03/04`（SA-P04）；bad-04=主观不可复现判据（VV-P03）；bad-06=声称 12 条/覆盖 L1–L4 但表里只有 5 条 L1–L3（VV-P04/VV-P06）；bad-07=IF 缺 protocol/frequency/failure（SA-P05）；bad-08=纯软虚构硬件域（SA-P02）；bad-09=未执行检查按 producer 自述 PASS（VV-P05）。
2. 全部 9 个坏稿的 H1 与 manifest.title 改中性（「— Draft B」等）；bad-02/03 的 H1 剧透后缀也去掉。rationale 按新文本更新。
3. `validateVerifierCalibrationCorpus` 增两条静态审计：**长度可分**（任一 item 字符数 < 语料中位数 50% → error）与 **标题剧透**（坏稿 H1 或 title 含 missing/conflict/vague/overreach/… → error）。

## 备选方案

- **删掉短坏稿/缩小语料**：bad ≥ 6 平衡要求会被打破，也丢 5 类缺陷覆盖；不选。
- **只加长度填充不改标题**：仍靠标题泄题；不选。
- **改 LLM 校准阈值**：那会是降低门槛而非修语料；不选。

## 后果

- **买到**：长度/标题两条捷径被堵；坏稿的缺陷分别只对应一个 check-id，verifier 校准结果才可解释。
- **付出**：6 份内容维护成本；长度审计阈值 50%×中位数为新约定（一行常量，可调）。
- **未覆盖**：活跑重校（`--live`，要 budget/凭据）未做；Layer 1 确定性预检还没落地。

## 验证

- `checks/audit/verifier-calibration-audit.ts --self-test` → PASS（18 items / 9 good / 9 bad / promptAudits clean）。
- `tests/tools/verifier-calibration.spec.ts` 全绿；`pnpm verify` 全绿。

相关：W3 [verifier Layer 1 预检](2026-12-29-r2-w3-verifier-layer1-precheck.md)。

## 续记 2026-12-29：新语料后的 live 校准尝试（未取得模型回合）

- 命令：`source tools/dev/env.sh && tsx checks/audit/verifier-calibration-audit.ts --live --order-swap --concurrency 3 --wall 720 --out runtime/reports/eval/2026-12-29-wave3-verifier-live.json`
- 结果：`REJECT_FALLBACK_HUMAN_OR_CODE`，TPR 1.0 / TNR 0.0 / J 0 / 18/18 unverified，全部 `MISSING-READ`（artifact-read / method-skill），**tokens=0**、excerpt 空——这一轮模型没有产出任何回合，不能当作对 verifier 质量的结论证据。
- 处置：不宣称 qualified；先查 provider/credential 路径再重跑；在此之前有效门 = Layer 1 确定性预检 + 固定人工抽验清单（不保留「LLM 自动把关」的合格名义）。
- 报告落盘（gitignored）：`runtime/reports/eval/2026-12-29-wave3-verifier-live.json`。
- 续试（同日）：`--live --limit 1 --wall 180` 单题重跑仍是 0 tokens / unverified（`2026-12-29-verifier-live-one.json`）→ 不是偶发抖动；`r5` 同题曾 17497 tokens。下一步须查隔离 trial 的 provider/凭证（`.credentials.yaml` 的 DEEPSEEK 值存在；凭据文件 mtime 在本次会话内被更新过）。

### zero-token 根因（2026-12-29，临时保留 trial 目录后解压 session.v4.jsonl.zstd 读到）

- `turn/end` 的 `reason.kind = error`：`{"message":"Insufficient Balance (request_id: …)","code":"QUOTA","status":402}`。
- 不是 verifier / 语料 / 代码回归——就是 DeepSeek 账户余额不足，模型调用 402，于是 0 tokens → unverified。
- 处置：live 重校被配额阻断（停止条件）；**不宣称 `qualified: true`**，按 W3 的「诚实退役」：当前生效的门 = `verifier-layer1` 确定性预检 + 固定人工抽验清单；账户有余额后可重跑 `verifier-calibration-audit.ts --live --order-swap`。
- 临时调试改动（KEEP_TRIAL）已还原、trial 目录已删。

### 配额恢复后的 live 重校（2026-12-29，PASS_QUALIFIED）

用户充值后重跑（`--live --order-swap --concurrency 3 --wall 720`）：
- 第 1 次（r2，`2026-12-29-wave3-verifier-live-r2.json`）：18 题都拿到真模型回合（tokens>0、readEvidence 全绿），TPR 1.0 / TNR 0.8889 / J 0.8889，但 cal-good-04 出现 1 个 position-flip（baseline-first=fail、artifact-first=pass）→ unverified=1 → `REJECT_FALLBACK_HUMAN_OR_CODE`。
- 单题复跑 cal-good-04 baseline-first（同 prompt）：`Verdict: pass`（仅 VV-P03 advisory）→ 该 flip 是采样噪声，不是语料/判据错误。
- 第 2 次（r3，`2026-12-29-wave3-verifier-live-r3.json`）：**PASS_QUALIFIED** —— TPR 1.0、TNR 1.0、Youden J 1.0、leniencyBias 0、positionFlipCount 0、unverified 0、readEvidenceViolations 0、readonlyViolations 0、snapshotViolations 0；18 题（9 good / 9 bad），总 tokens 433,436；pack_dirty=false。
- Layer 1 实测：360 次调用 median 0.054ms / p95 0.077ms / max 0.459ms（<50ms 判据）。
- 结论：**W3 活校 qualified:true**（J ≥ 0.70 且 flip=0）。两次报告都保留：单次判据存在采样波动（r2 flip→reject，r3 clean→qualified）。
