---
status: 已修
severity: P1
opened: 2026-12-04
---

# BUG-499：`readDeliverableContext` 在缺 `slug` 且 `ref.label` 仅为空白时写入空 `title: ""`，导致培养记录落盘即损坏（`contextProblem: 'corrupt'`）

> 严重级别：P1（重要）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 08ca1ed5

## 症状

当成品目录条目的 `entry.slug` 缺失或为空串、且上下文 token 中可选字段 `ref.label` 为空串或全空白字符（合法通过 `decodeContextToken`）时，[cultivation-context-read.ts:152](../../../packages/company-pack/src/host/cultivation/cultivation-context-read.ts#L152) 把成品 `title` 算成空字符串 `""` 并写入培养记录；随后任何读取路径用 `parseRecord` → `parseContextPayload` → `contextItemProblem`（校验 `title` `min: 1`）解析该记录都会判定损坏（`contextProblem: 'corrupt'`）并丢弃整个 `contexts` 数组。

## 运行面

`host` / `lib`（`packages/company-pack/src/host/cultivation/cultivation-context-read.ts`、`packages/company-pack/src/lib/cultivation/cultivation-context.ts`）。

## 复现

```sh
sed -n '148,166p' packages/company-pack/src/host/cultivation/cultivation-context-read.ts
```

1. `cultivation-context.ts` 的 `refProblem` 允许 `label` 长度为 `0`（或全空格）。
2. `readDeliverableContext` 执行 `const slug = typeof entry.slug === 'string' && entry.slug !== '' ? entry.slug : ref.label?.trim() ?? t('成品', 'Deliverable')`：若 `ref.label` 为 `"   "`，`ref.label?.trim()` 结果是 `""`（非 `null`/`undefined`），`??` 兜底不触发！
3. 生成的 `context` 写入 `title: ""`；下次 `parseRecord` 读取因 `title.length < 1` 直接判整条 `contexts` 损坏并置空 `[]`。

## 根因与证据

[cultivation-context-read.ts:152](../../../packages/company-pack/src/host/cultivation/cultivation-context-read.ts#L152) 误把 `ref.label?.trim()`（空白剪裁后可为 `""`）配给只判断 nullish 的 `??` 运算符，与紧接着第 154、158 行明确判断 `!== ''` 的写法自相矛盾。

## 失败类与同类排查

- 失败类：**`trim()` 后空串与 `??` 混用绕过兜底，写端与读端 Schema `min: 1` 错位**。
- 同类排查：同文件第 90-103 行（会话标题）已先 `trim()` 后再 `if (title === '')` 兜底；仅第 152 行漏了空串判断。

## 修复方案与范围

- 将 `ref.label?.trim()` 非空判断拆清（仅当 `trimmed !== ''` 时采用，否则落回 `t('成品', 'Deliverable')`），并补充空白 `label` 往返单测。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/host/cultivation/cultivation-context-read.ts`
- 红：空白 `label` 直接写入空 `title` 导致已存培养记录的 `contexts` 校验损坏；运行 `npx vitest run tests/host/cultivation/cultivation-context.spec.ts` 中 `BUG-499` 相关断言红
- 绿：对 `label` 做 `.trim()` 判空并在空时回退安全相对路径或 `meta` 摘要标题；同一命令 `npx vitest run tests/host/cultivation/cultivation-context.spec.ts` 全绿
- 提交：commit 08ca1ed5
