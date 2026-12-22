---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-987：parseCompanyMotionAddress 放行 ..、. 与反斜杠，致 loadMotionFrame 越界探测 .dsh-company/

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（e5e58abf）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 自查 + 全套 B2 spec 与 typecheck 绿
>
> **留痕**：commit e5e58abf

## 症状
`dsh-resource://company-motion/session/s1/..` 及 `..%5Ccompany` 均通过解析并被拼入 `.dsh-company/deliverables/${slug}` 列出顶层 `.dsh-company/*.md`。

## 运行面
client（``（L）；`client/ux/company-resources.tsx:1199,1303-1325`）

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch1.ts
# 输出：
# F4 parseCompanyMotionAddress dotdot: { sessionId: 's1', slug: '..' }
# F4 parseCompanyMotionAddress backslash: { sessionId: 's1', slug: '..\\company' }
```

## 根因与证据
`resource-addresses.ts:34` 仅拦截 `slug.includes("/")`，遗漏 `.`、`..`、`\`、前导 `--` 与控制字符。

## 失败类与同类排查
ParseGap / URI 路径遍历。

## 修复方案与范围
拒绝 `slug === "." || slug === ".." || slug.includes("\\") || /[\0\r\n]/.test(slug)`。

## 已修判定
`parseCompanyMotionAddress` 对 `..`、`.` 与 `%5C` 均返回 `null`。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/resource-addresses.ts`
- 红：修复前 `pnpm exec vitest run tests/client/ux/company-resources.spec.ts` BUG-987 放行 .. 与反斜杠
- 绿：拒绝 . / .. / \ / 前导 -- / 控制字符后 `pnpm exec vitest run tests/client/ux/company-resources.spec.ts` 绿
- 提交：commit e5e58abf
