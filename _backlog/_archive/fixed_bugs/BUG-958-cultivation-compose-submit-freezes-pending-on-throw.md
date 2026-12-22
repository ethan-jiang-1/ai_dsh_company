---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-958：CultivationCompose.submit 将 setPending(false) 放在 finally 外且无 catch，异常后永久冻结

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（175ea0ef）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 自查 + 全量 cultivation client 263/30 passed 与 typecheck 绿
>
> **留痕**：commit 175ea0ef

## 症状
若 `props.actions.run` reject（或 `correctLine`/`suggestLine` 抛错，如 BUG-956），`submittingRef.current` 归零但 `pending` 永久为 `true`，提交与取消按钮永久卡死在 `"处理中…"`。

## 运行面
client（``（L））

## 复现
```ts
// 源码定位：CultivationCompose.tsx:321-333
// try { result = await props.actions.run(draft.line) } finally { submittingRef.current = false }
// if (!mountedRef.current) return
// setPending(false)  // 在 finally 外且无 catch
```

## 根因与证据
未将 `setPending(false)` 放入 `finally` 且缺少 `catch` 展示错误（与 `use-cultivation-board.tsx:152-160` 不一致）；另 `pending=true` 期间输入框/角色按钮未禁用，提交成功后输入会被 `closeForm()` 静默清空。

## 失败类与同类排查
有状态 UI / 异常路径泄漏。

## 修复方案与范围
将 `setPending(false)` 移入 `finally`（带 `mountedRef` 判断），补 `catch` 并回显错误；`pending` 期间锁定编辑控件。

## 已修判定
`actions.run` reject 后表单恢复可操作并显示错误提示。

## 修复证据

- 改动面：`packages/company-pack/src/client/cultivation/CultivationCompose.tsx`
- 红：修复前 `pnpm exec vitest run tests/client/cultivation/cultivation-data.spec.ts` BUG-958 submit 抛错永久冻结
- 绿：setPending(false) 移入 finally 后 `pnpm exec vitest run tests/client/cultivation/cultivation-data.spec.ts` 绿
- 提交：commit 175ea0ef
