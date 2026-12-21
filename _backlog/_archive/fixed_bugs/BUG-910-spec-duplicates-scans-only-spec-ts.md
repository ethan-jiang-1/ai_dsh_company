---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-910：spec-duplicates 只扫 .spec.ts——同内容的 .test.ts / .spec.tsx 复制不红（扫描全集只剩 1 个文件）

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 055aefea9dfc6d1069694faea126f5b939ad7769

## 症状
`spec-duplicates` 的 walk 只收 `entry.name.endsWith('.spec.ts')`。仓库里 `tests/checks/*.test.ts` 有 26 个文件、`*.spec.tsx` 有 0 个；把同内容的测试复制成 `.test.ts` / `.spec.tsx` 时门禁仍 `ok`，并且计数只报 1（`spec-duplicates ×1`）。同样的漏扫也在 `tests-literals`（只 `.spec.ts`/`.spec.tsx`，漏 `.test.ts`）。

## 运行面
`tooling`（`checks/gates/spec-duplicates.ts:31`；`checks/gates/tests-literals.ts:40-50`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { run } from './checks/gates/spec-duplicates.ts'
const root = mkdtempSync(join(tmpdir(), 'lead-dup-')); mkdirSync(join(root, 'tests'))
const body = "import { it, expect } from 'vitest'\nit('x', () => { expect(1).toBe(1) })\n"
writeFileSync(join(root, 'tests', 'a.spec.ts'), body)
writeFileSync(join(root, 'tests', 'b.test.ts'), body)
writeFileSync(join(root, 'tests', 'c.spec.tsx'), body)
let status = 'none'; const msgs = []
run({ root, ok: m => { status = 'ok'; msgs.push(m) }, fail: (m) => { status = 'fail'; msgs.push(m) } })
console.log('status =', status, msgs)
rmSync(root, { recursive: true, force: true })
EOF
```
实跑输出：
```text
status = ok [ 'spec-duplicates ×1（测试文件正文唯一；复制即红）' ]
```

## 根因与证据
- `checks/gates/spec-duplicates.ts:31`：`return entry.name.endsWith('.spec.ts') ? [path] : []` —— 只扫 `.spec.ts`。
- `checks/gates/tests-literals.ts:40-50` 的 specs() 只收 `.spec.ts` / `.spec.tsx`，漏 `tests/checks/*.test.ts`（26 个）。
- 门禁自称的判据（`spec-duplicates.ts:17-20`）是「tests/**/*.spec.ts 归一化正文做 sha256」——扫描全集缩小到 .spec.ts 后 `.test.ts` 完全在覆盖面外，空集不 fail-closed。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#12`（文档 / 生成物 / 契约）与 `#2`（门禁自身）。

- 同类排查：`tests/checks/*.test.ts`（26 个）走 `pnpm test:checks`（vitest.checks.config.ts），不在 spec-duplicates 的 walk 里；`tests-literals` 的 `specs()` 也不含 `.test.ts`。属第二轮 plan §6 末 P2 候选，本轮实跑确认。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：walk 收 `\.spec\.tsx?$` 与 `\.test\.tsx?$`（或至少两个 vitest 配置里的全部测试后缀）；空集/只扫到 1 个时 fail-closed 或报计数；补「.test.ts 复制 → 红」的负例。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**。

## 已修判定
- 上述复现 `status = fail` 并点名两份文件；正常的 .spec.ts 唯一性判断不回归。

## 修复证据

- 改动面：`checks/gates/spec-duplicates.ts`、`checks/gates/tests-literals.ts`、`tests/checks/gates-negative.test.ts`
- 红：修复前 `pnpm test:checks tests/checks/gates-negative.test.ts` 的 BUG-910 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test:checks tests/checks/gates-negative.test.ts` 通过（绿）。
- 提交：commit 055aefea9dfc6d1069694faea126f5b939ad7769
