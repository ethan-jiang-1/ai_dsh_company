---
status: 已修
severity: P1
opened: 2026-12-14
---

# BUG-701：防代笔 owner 表漏 `drafts/ceo.md`、`drafts/cmo.md` 与文档化的 `drafts/<role>-review.md`：任意角色可代写 CEO 派活 brief 与他人审计意见（真 tool-fs 落盘）

> 严重级别：P1（重要）｜发现：2026-12-14｜状态：已修｜授权：用户 2026-12-14（全批）｜审查：agent（独立盲审）— w1-blind-review 8 blocker 已逐条收口（b0e003dc/08ddc75c）
>
> **留痕**：none — 本轮只报不改（端到端/探索测试轮）

## 症状

`DRAFT_OWNER_BY_FILE` 只列 `mrd.md`/`strs.md`/`prd.md`/`vp-eng.md`/`cfo.md`/`coo.md`/`vp-sales.md`。用真实 `@deepseek-ai/dsh-tool-fs` + 真 `tools.guard()`：

- `cfo -> drafts/ceo.md`、`cfo -> drafts/cmo.md` **写入成功**（`isError:false`，磁盘出现内容）；
- `vp-eng -> drafts/cfo-review.md` 同样放行；
- 对照 `drafts/coo.md` 与 `final.md` 均被拒。

`drafts/ceo.md` 是 CEO 发给全体 VP 的派活 brief（含 `ASSIGN` 行），`<role>-review.md` 是共青团评审意见；代写可伪造任务分派/审计结论。

## 运行面

host/delegation（`compliance-guards.ts` 的 `DRAFT_OWNER_BY_FILE`/写路径分支）+ 真 tool-fs。

## 复现

```sh
pnpm exec tsx runtime/tmp/e2e-2026-12-14/guard-hunt/hunt-c-ghostwrite.ts
```

关键输出：

```text
control: drafts/coo.md -> isError=true ... blocked
control: final.md      -> isError=true ... blocked
finding: drafts/ceo.md -> isError=false on-disk="ASSIGN｜T1｜vp-eng｜由 CFO 代笔的 CEO brief"
finding: drafts/cmo.md -> isError=false on-disk="cmo draft authored by cfo"
```

## 根因与证据

1. `compliance-guards.ts:35-43` 的 owner 表缺 `ceo.md`/`cmo.md`，且没有 `*-review.md` 的模式规则。
2. `:407-415` 在 `owner === undefined` 时直接放行。
3. 契约：`packages/company-pack/content/generic/collaboration.md`（Unified named delegation / Review draft naming 两节） 明确 CEO 写 `drafts/ceo.md`、各角色产出 `drafts/<role>.md` 与 `<role>-review.md`；真实样本 58 个 `drafts/ceo.md`、26 个 `cfo-review.md`。

## 失败类与同类排查

- **失败类**：#13 合规守卫 owner 表不完整；#10 内容契约与守卫漂移。
- **同类排查**：`meta.md` 也无 owner 约束（收敛维护者例外，P2）；`DRAFT_OWNER_BY_FILE` 与 `content/generic/collaboration.md` 需同源生成，避免再漏。

## 修复方案与范围

- **改动面**：`compliance-guards.ts`：为 `ceo.md`/`cmo.md` 与 `<role>-review.md` 补 owner；owner 表从内容契约单源派生或加 parity spec；对未知 `drafts/*.md` 是否 fail-open 需产品裁决（当前默认放行）。
- **不改面**：合法 owner 自写；`vendor/dsh/` 零字节不碰。
- **材料性判断**：P1 可代写派活 brief/审计意见，与 final 独占同级。

## 已修判定

- 非 owner 写 `drafts/ceo.md`、`drafts/cmo.md`、`drafts/<role>-review.md` 被确定性拒绝；owner 与合法工作名仍可写。

## 修复证据

- 改动面：`packages/company-pack/src/host/delegation/compliance-guards.ts`
- 红：删掉 ceo.md/cmo.md/<role>-review.md owner → 代笔断言红 → `pnpm test tests/host/delegation/compliance-guards.spec.ts`
- 绿：接回修复 → `pnpm test tests/host/delegation/compliance-guards.spec.ts` 全绿
- 提交：commit 48eed69e
