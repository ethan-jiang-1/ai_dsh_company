---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-972：ownerTextFallbackOrigin 切换新 company-consult 未清旧 lastText，致本人答复错路由

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（f63c6380）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：research subagents bc2f5a8d (B6) & d679ca98 (B7) — 盲审抓出 pendingOwnerAnswers 1MB 反压、run.finally 提前删键、pollSignal 死重试与 parentId trim 残留，全部修复复核；140/140 + typecheck 绿
>
> **留痕**：commit f63c6380

## 症状
同一 duty 会话里 `c1`（from `cfo`）回复 `"需要本人批准"` 后，新来 `c2`（from `coo`）未产出新文本即结束回合，`ownerTextFallbackOrigin` 仍用 `c1` 的 `lastText` 命中并把本人答复错路由给 `coo` / `c2`。

## 运行面
lib（``（L））

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch2.ts
# 输出：D4 ownerTextFallbackOrigin misroute: { from: 'coo', threadKey: 't2', consultId: 'c2' }
```

## 根因与证据
`duty-owner-answer.ts:74-78` 遇到新 `company-consult` 时更新了 `origin`，却漏了 `lastText = undefined`。

## 失败类与同类排查
跨席越权/错投 / 状态机污染。

## 修复方案与范围
进入新 `company-consult` 分支时同步重置 `lastText = undefined`（格式异常的 `company-consult` 亦不清/重置防串线）。

## 已修判定
上述序列返回 `undefined`，不会错路由到 `c2`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/company/duty-owner-answer.ts`
- 红：修复前 `pnpm exec vitest run tests/lib/company/duty-owner-answer.spec.ts` BUG-972 新 consult 沿用旧 lastText 错路由
- 绿：进入新 company-consult 清空 lastText 后 `pnpm exec vitest run tests/lib/company/duty-owner-answer.spec.ts` 绿
- 提交：commit f63c6380
