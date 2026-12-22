---
status: 已修
severity: P2
opened: 2026-12-22
---
# BUG-934：`/cultivation correct` / `suggest` 缺 500/16000 长度上限——超长期望可一路 adopt 成 `SKILL.md`（与 enact / propose / 客户端三处不对称）

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修｜授权：用户 2026-12-22「静默自主推进，直到所有bug全部解决」
>
> **留痕**：commit 5d3ed1363c7b4557c5ef26f87e309ce0c17d0e44

## 症状
`correct` 带 501 字期望 → 成功写记录（`expectation.length=501`, `status=open`）；接着 `adopt <id>` 成功，方法部署为 `methods/ceo/method-<id>/SKILL.md`（描述里是超长期望）。`correct` 带 16001 字正文 → 成功；`suggest` 带 501 字期望 → 成功。对照同 HEAD：`enact` 报「期望行为最多 500 个字符」，`cultivation_propose` 限 500/16000，客户端 `expectationProblem` 限 500。

## 运行面
`host`（`packages/company-pack/src/host/cultivation/cultivation.ts:785` `commandCorrectOrSuggest`、`:798-799` 只判空；对照 `:952-958`、`:1747-1749`；客户端 `client/contract/cultivation-actions.ts:127-139`）。

## 复现
```sh
pnpm exec tsx runtime/tmp/round4/w4-cultivation-probe.ts
```
实跑输出：
```text
C1 correct(501 expectation) → success 已提交培养记录 …
  expectation.length = 501 status = open
  adopt → success …
  method exists: true SKILL.md bytes=597
C1 correct(16001 body) → success …
C1 enact(501 expectation) → error 期望行为最多 500 个字符，请压成一句话。
C1 suggest(501 expectation) → success …
```

## 根因与证据
- `commandCorrectOrSuggest`（`cultivation.ts:785`）里 `expectation = tokens.slice(from).join(' ').trim()`（`:798`）后只判空（`:799`），没有 `expectation.length > 500` / `body.length > 16000` 校验。
- 对照 `commandEnact` 的 `:952-958` 与 propose 的 `:1747-1749` 都有 500/16000；客户端 `cultivation-actions.ts:127-139` 有 `EXPECTATION_TEXT_LIMIT = 500`。
- `methodSkillProblem` 只验 YAML 自洽，不验长度 → 超长记录确实会落成方法层。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#1`（纯逻辑）与 `#6`（会话 / 持久化）。
- 同类排查：`commandReject` 的 reason（首行）、`commandDutyCorrect` 的 text 同样无长度上限（同族，不单独拆卡）；现有 501/16001 测试只覆盖 propose 与 enact。

## 修复方案与范围
- 根因方向（未修）：`commandCorrectOrSuggest` 复用 enact 的 500/16000 长度判据（最好抽同一函数）；补 correct/suggest 501、16001 的负例。
- 材料和授权：本轮只报不修，未动生产代码；材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）**是**。

## 已修判定
- `correct` / `suggest` 的 501 字 expectation 与 16001 字 body 被拒（与 enact 同一文案/判据）；≤500/≤16000 仍成功。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation.ts`、`tests/host/cultivation/cultivation-command-edges.spec.ts`
- 红：临时回退本批源码后 `pnpm exec vitest run tests/host/cultivation/cultivation-command-edges.spec.ts` → 2 failed / 11 passed（BUG-934 的断言红）
- 绿：接回后 `pnpm exec vitest run tests/host/cultivation/cultivation-command-edges.spec.ts` → 13 passed
- 提交：commit 5d3ed1363c7b4557c5ef26f87e309ce0c17d0e44
