---
status: 已修
severity: P1
opened: 2026-12-22
---

# BUG-956：clipCoachingScene 劈裂 UTF-16 代理对，致 enact/correct/suggest 抛 URIError

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修（175ea0ef）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 自查 + 全量 cultivation client 263/30 passed 与 typecheck 绿
>
> **留痕**：commit 175ea0ef

## 症状
选中含 emoji/生僻字且刚好跨第 1999..2000 UTF-16 码元的文本时，`clipCoachingScene` 留下孤立高代理项，`encodeURIComponent(workText)` 抛 `URIError: URI malformed`，阻断提交（且 `CultivationCompose.submit` 无 `catch`）。

## 运行面
client（``（L）；`client/contract/cultivation-actions.ts:229,264`）

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch1.ts
# 输出：B1 lone surrogate: URIError: URI malformed
```

## 根因与证据
`text.trim().slice(0, WORK_TEXT_LIMIT)` 按 UTF-16 码元而非 Unicode 码点截断；`encodeURIComponent` 对孤立代理项必抛 `URIError`。

## 失败类与同类排查
Printer↔Parser 往返 / Unicode 边界（RE-51 Ch.03）。

## 修复方案与范围
按码点边界裁剪（并清理尾随孤立代理项），或在 `encodeURIComponent` 前做代理对完整性归一化。

## 已修判定
`'a'.repeat(1999) + '👍' + 'b'.repeat(10)` 经 `clipCoachingScene` 后 `enactLine` 正常返回 `{ ok: true }`。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/inline-coaching-overlay.tsx`、`packages/company-pack/src/client/contract/cultivation-actions.ts`
- 红：修复前 `pnpm exec vitest run tests/client/cultivation/cultivation-actions.spec.ts` BUG-956 抛 URIError
- 绿：码点边界裁剪与清理孤立代理对后 `pnpm exec vitest run tests/client/cultivation/cultivation-actions.spec.ts` 绿
- 提交：commit 175ea0ef
