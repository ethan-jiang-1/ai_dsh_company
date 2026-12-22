---
status: 已修
severity: P2
opened: 2026-12-22
---

# BUG-960：客户端命令构建器漏校验 Host 的 16000 字 body 上限且本/远端拼接不对称

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修（175ea0ef）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 自查 + 全量 cultivation client 263/30 passed 与 typecheck 绿
>
> **留痕**：commit 175ea0ef

## 症状
Client 对 `16001` 字符 `body` 均放行（`ok: true`），但 Host 必拒；且 `InlineCoachingOverlay` 在本地 `enact` 不将 `scene` 拼进 `body`，而远端 `suggest` 与本地 `handleDefer` 将 `detail + scene` 拼进 `body`（可超 16000 字并在 `body`/`--work=` 重复存储）。

## 运行面
client（``（L）；`client/ux/inline-coaching-overlay.tsx:180-198,258-266`）

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch1.ts
# 输出：B5 body 16001: true true true
```

## 根因与证据
BUG-934 在 Host 补了 16000 字上限，但 Client `validateDraftInputs` 仍只校验 `expectation<=500` 与 `work<=2000`。

## 失败类与同类排查
Client↔Host 校验漂移（RE-51 Ch.03）。

## 修复方案与范围
在 Client `validateDraftInputs` 同步加入 `body <= 16000` 校验并统一 `composeBody` 行为。

## 已修判定
`correctLine`/`enactLine`/`suggestLine` 在 `body.length > 16000` 时返回 `{ ok: false }`。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/cultivation-actions.ts`
- 红：修复前 `pnpm exec vitest run tests/client/cultivation/cultivation-actions.spec.ts` BUG-960 放行 16001 字 body
- 绿：补 BODY_MAX_CHARS 校验后 `pnpm exec vitest run tests/client/cultivation/cultivation-actions.spec.ts` 绿
- 提交：commit 175ea0ef
