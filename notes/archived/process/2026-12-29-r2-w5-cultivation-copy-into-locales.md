# Agent Note: W5 第二十五刀——cultivation-copy.ts 并入 locales 字典面（W5 最后一项）

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/client/locales.zh.ts#cultivationCopyZh`
> Pin: `tests/client/cultivation/cultivation-copy.spec.ts`
> Supersedes: 无

## 问题

W5 最后一项：`client/contract/cultivation-copy.ts`（695 行）是一份独立于 locales 的 297 键×双语影子字典（含 85 个函数项），与 `locales.zh.ts` / `locales.en.ts` 两套字典面分裂。

## 决定

- ZH 表并入 `client/locales.zh.ts` → `export const cultivationCopyZh`；EN 表并入 `client/locales.en.ts` → `export const cultivationCopyEn`（`satisfies typeof cultivationCopyZh`）。`listSeparator` / `clauseSeparator` 两个字面量也从 helper 移入字典表（避免新模块触 `R2:no-literal-cjk-or-punct`）。
- 新 `client/contract/cultivation-language.ts` 只留语言层：`CultivationLanguage` / `CultivationCopyTable`、`CultivationLanguageContext` / `useCultivationLanguage`、`cultivationCopyFor`、`localizeJournalTitle`、`cultivationListSeparator` / `cultivationClauseSeparator`、`formatCultivationReadReason`、`cultivationTimeLabel`、`CULTIVATION_COPY_ZH_FOR_TEST`。删除 `contract/cultivation-copy.ts`。
- 消费方与测试 import 改指新模块；`cultivation-actions.ts` 的 re-export 公共 API 不变；`locales.ts` facade 增 `cultivationCopyZh/En` 出口。
- `company-static-audit` 的字典白名单移除旧路径，其 spec 的 virtual dict 路径改 `locales.zh.ts`。
- 补 4 个枚举分支测试（zh/en `chatToolFailed('')`、en `bodyExpand(1)`、en `adoptedShowAll(1)`），使并入 locales 后 branch 仍达 100% 基线。
- `coverage-ratchet --drop` 旧文件基线；`--update` 后 ratchet 过。

## 备选方案

- **新开 cultivation-copy-data.ts 而不动 locales**：仍是影子字典面，不算并入。
- **把函数项塞进 `zh` 主表**：`CompanyKey` 是 string-only 联合，`t()` 类型会坏；否决。
- **把新模块加入 CLIENT_DICT_FILES 白名单**：放宽字典面而非搬走中文字面量；否决。

## 后果

- **买到**：字典单一事实源（locales.zh/en）；`cultivation-copy.ts` 退役；W5 验收最后一项清零。
- **付出**：locales.zh/en 各 +300 余行；新增 ~100 行 `cultivation-language.ts`；imports、静态审计白名单、测试、旧 Note 链接随之更新。
- **未覆盖**：无（W5 余项清零）。

## 验证

- `pnpm verify`、`pnpm lint`、`pnpm typecheck`、`coverage-ratchet` 全绿（全量 vitest 随 ratchet 跑）；`tests/client/cultivation/cultivation-copy.spec.ts`、locale 与 static-audit 相 aspects 绿。
