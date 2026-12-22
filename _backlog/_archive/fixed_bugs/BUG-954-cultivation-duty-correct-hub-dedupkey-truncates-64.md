---
status: 已修
severity: P2
opened: 2026-12-22
---

# BUG-954：commandDutyCorrect 的 Hub dedupKey 截断 text.slice(0, 64)，同前缀纠偏被静默丢弃

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修（788941a1）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 自查 + 全量 cultivation 152 passed 与 typecheck 绿
>
> **留痕**：commit 788941a1

## 症状
同一 `consultId` 下两条纠偏文本前 64 字符相同时，生成完全相同的 Hub `dedupKey`，第二条被 Hub 按幂等去重静默丢弃，但本地 inbox 仍覆盖并提示成功。

## 运行面
host（``（L））

## 复现
```ts
// 源码定位：packages/company-pack/src/host/cultivation/cultivation.ts:1455
// dedupKey: `duty-correction:${entry.consultId}:${text.slice(0, 64)}`
// 两条 `${"x".repeat(64)} A` 与 `${"x".repeat(64)} B` 得到相同 dedupKey
```

## 根因与证据
用无碰撞摘要保证的 64 字符前缀做 Hub 幂等键，违背有损投影不得作主键的原则。

## 失败类与同类排查
Lossy Projection / 幂等键碰撞丢数据。

## 修复方案与范围
对完整规范化 `text` 计算 SHA-256（或截断哈希）构造 `dedupKey`。

## 已修判定
同前 64 字但尾部不同的两条纠偏产生不同 `dedupKey` 且均能到达 Hub。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation.ts`
- 红：修复前 `pnpm exec vitest run tests/host/cultivation/cultivation-command-edges.spec.ts` BUG-954 dedupKey 截 64 字碰撞
- 绿：改 SHA-256 摘要后 `pnpm exec vitest run tests/host/cultivation/cultivation-command-edges.spec.ts` 绿
- 提交：commit 788941a1
