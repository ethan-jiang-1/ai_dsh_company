---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-895：`bugGuards` / `guard-red-record` 只按单行扫 `it|test|describe`——多行 `it(` 与嵌套 `.each(...)` 的守卫声明完全漏检

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 8701c927008d22b43b4580c12f5053dc6dc45bf4

## 症状
`it(\n 'BUG-121 …', …)` 与 `it.each(cases.map(c => c))('BUG-122 …')` 两种合法守卫声明完全不被识别：`guard-red-record` 因此不要求其 `// 负例留证`，`bug-coverage` 也计为无守卫（守卫生成物漏列）。只有同一行的 `it('BUG-123 …')` 与无嵌套括号的 `.each([[...]])` 命中。

## 运行面
`tooling`（`tools/lib/repo/bug-coverage.ts:151-164` 的 `bugGuards`；`checks/gates/guard-red-record.ts` 消费同一扫描）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { bugGuards } from './tools/lib/repo/bug-coverage.ts'
const root = mkdtempSync(join(tmpdir(), 'guardscan-')); mkdirSync(join(root, 'tests/x'), { recursive: true })
writeFileSync(join(root, 'tests/x/multi.spec.ts'), [
  'it(', "  'BUG-121 multiline title',", '  () => { expect(1).toBe(1) }', ')',
  "it.each(cases.map(c => c))('BUG-122 each nested', () => {})",
  "it.each([[1],[2]])('BUG-123 each plain', () => {})", '',
].join('\n'))
console.log('guards=', [...bugGuards(root).entries()]); rmSync(root, { recursive: true, force: true })
EOF
```
实跑输出：
```text
guards= [ [ '123', [ 'tests/x/multi.spec.ts' ] ] ]
```
（`121` 多行标题、`122` 嵌套 each 均缺失；`123` 普通 each 命中。）

## 根因与证据
- `tools/lib/repo/bug-coverage.ts:151-164`：`call` 正则 `\b(?:it|test|describe)(?:\.each\([^)]*\))?\s*\(` 与 `BUG-(\d{3,})` 的 `matchAll` 都只在**同一行**做；`it(` 后换行时该行没有 BUG 号；`.each(...)` 的 `[^)]*` 遇嵌套括号 `cases.map(c => c)` 即失败。
- `checks/gates/guard-red-record.ts` 消费同一口径 → 这些声明不要求 `// 负例留证`。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#12`（门禁 / 静态检查契约）。
- 同类排查：多行 `it(` / `test.concurrent.each(...)` / `.each` 参数含嵌套括号的声明。`BUG-867` 修了 `.spec.ts` 口径与「每行全部 BUG 号」，但仍按单行扫，无此形状的卡。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：用词法/AST（或跨行切片）识别调用与标题，不能按行；`.each(...)` 用括号平衡而不是 `[^)]*`；补两种形状的负例。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（负例留证 / 覆盖账门禁漏检）。

## 已修判定
- 上述复现 `guards` 同时含 `121`、`122`、`123`；已有单行形状不回归；负例留证门禁按同一扫描要求 121/122 的 `// 负例留证`。

## 修复证据

- 改动面：`tools/lib/repo/bug-coverage.ts`、`tests/tools/bug-coverage-fixed-bugs.spec.ts`
- 红：修复前 `pnpm test tests/tools/bug-coverage-fixed-bugs.spec.ts` 新增的 BUG 回归断言失败（实跑红）。
- 绿：接回修复后同一 `pnpm test tests/tools/bug-coverage-fixed-bugs.spec.ts` 通过（绿）。
- 提交：commit 8701c927008d22b43b4580c12f5053dc6dc45bf4
