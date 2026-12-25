---
status: 已修
severity: P1
opened: 2026-12-25
---

# BUG-1183：R8-F4 收紧 frontmatter 后，cultivation 的旧负例夹具被整条拒 → `pnpm test` 红

> 严重级别：P1（HEAD 的 keyless 全量回归红）｜发现：2026-12-25｜状态：已修 ｜ 审查：agent（独立盲审）— PASS（blocker 0）
>
> 来源：用户 2026-12-25「用户故事驱动的轻量端到端探索」授权；研究题 [user-story-e2e-exploration](../research/user-story-e2e-exploration/README.md)

## 症状

`tests/lib/cultivation/cultivation.spec.ts` 的 BUG-629 用例红：

```
FAIL tests/lib/cultivation/cultivation.spec.ts > recordInbox：自己提自己拒只进 mine（BUG-309） > BUG-629：extractSubmittedRecordId 从紧凑中文提交回执精确抽出记录 ID（不吞全角括号后缀）
AssertionError: expected undefined to be 'corrupt' // Object.is equality
❯ tests/lib/cultivation/cultivation.spec.ts:368:50
    368|     expect(badVhRec?.verificationHistoryProblem).toBe('corrupt')
```

`parseRecord` 对那条坏 frontmatter 记录返回 `null`（到不了 `verificationHistoryProblem='corrupt'` 的断言）。

## 运行面

`tests/lib/cultivation/cultivation.spec.ts` ← `packages/company-pack/src/lib/docs/markdown-shape.ts` 的 `splitFrontmatter`（R8-F4 收紧）。

## 复现

```sh
source tools/dev/env.sh && pnpm exec vitest run tests/lib/cultivation/cultivation.spec.ts
# FAIL 1 failed | 26 passed
```

## 根因与证据

- d4d53950 / fdf44dd1（R8-F4，BUG-1151..1155）把 frontmatter 信封判据收紧：`splitFrontmatter` 对含 `no-colon-line` / `bad-key: skip` 的块判 `present: false`（`isValidFrontmatterBlockLines`）。
- 该用例（写于 2026-12-07，BUG-629）构造的 frontmatter 正好含这两行；收紧后 `parseRecord` 在 `recordFrontmatter` 就返回 null，到不了 `verificationHistoryProblem='corrupt'` 的断言。
- 实测：`splitFrontmatter(该夹具)` → `{"present":false,...}`；`parseRecord('bad-vh', 夹具)` → `null`。

## 最低层下沉

最低可见层 = keyless 单测（就是对应 spec 本身）；不需要新资产——改 spec 的过滤/expected（1182）或更新夹具（1183）即可。

去重：归档区检索 `verificationHistoryProblem` / `no-colon-line` 无命中（2026-12-25）。

## 失败类与同类排查

失败类 1（纯逻辑）—— 判据收紧后旧夹具未更新。同类：其它用「坏 frontmatter」夹具断言旧 `parseRecord` 行为的 spec（可 grep `no-colon-line` / `bad-key`）。

## 修复方案与范围

把夹具改为「合法 frontmatter + 坏 verificationHistory」仍断言 `corrupt`；或按新判据断言 `parseRecord` 返回 null 另测。修后 `pnpm test` 绿。

## 已修判定

`pnpm exec vitest run tests/lib/cultivation/cultivation.spec.ts` 绿；`pnpm test` 0 failed。

## 修复证据

- 改动面：`tests/lib/cultivation/cultivation.spec.ts`
- 红：`pnpm exec vitest run tests/lib/cultivation/cultivation.spec.ts`（修前 1 failed | 26 passed）
- 绿：`pnpm exec vitest run tests/lib/cultivation/cultivation.spec.ts`（修后 27 passed）
- 提交：commit 140ce3e7
