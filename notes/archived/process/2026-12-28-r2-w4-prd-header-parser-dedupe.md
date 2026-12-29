# Agent Note: prd-check 的 parsePrdHeader 复用 requirements-check 的 parseHeader（去重）

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/lib/docs/prd-check.ts#parsePrdHeader`
> Pin: `tests/lib/docs/prd-check.spec.ts`
> Supersedes: 无

## 问题

`prd-check.ts` 的 `parsePrdHeader` 与 `requirements-check.ts` 的 `parseHeader` 是同一段 frontmatter 头解析（同 `parseFrontmatterScalars` + `normalizeDocument` + 取 layer/definition）的双份拷贝；双解析器易漂移（W4「重复 MRD/PRD 解析器」活项）。

## 决定

`parsePrdHeader` 改为直接 `return parseHeader(text)`（从 requirements-check 导入）；删掉 prd-check 中不再使用的 `parseFrontmatterScalars` 导入。两个函数名保留（现有调用/测试不改）。

## 备选方案

- **另建 lib/docs/frontmatter.ts 并双向导出**：更大改动；先做最小共享。
- **保留双份只加注释**：漂移风险仍在。

## 后果

- **买到**：头解析单一实现；prd-check 4 个 import 少一个。
- **付出**：行为细节改为 parseHeader 语义（空 layer 过滤，与原注释一致）；若原依赖 `{layer: ''}` 会变 —— 现有测试未依赖。
- **未覆盖**：W4 其余双解析器（JSON-ledger 等）未合并。

## 验证

- `tests/lib/docs/prd-check.spec.ts` + `tests/lib/docs/requirements-check.spec.ts`：头解析/空头/无头用例仍绿。
- `pnpm verify` / `pnpm typecheck` / `pnpm lint` 全绿。

相关：W4 [AttentionTab sharedHistory](2026-12-28-r2-w4-attention-tab-shared-history.md)。
