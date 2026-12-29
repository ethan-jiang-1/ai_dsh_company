# Agent Note: W5 第二刀——动议卷宗纯文本 helper 抽出 company-resources.tsx

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/client/contract/motion-resource-text.ts#formatBusinessBrief`
> Pin: `tests/client/ux/company-resources.spec.ts`
> Supersedes: 无

## 问题

`client/ux/company-resources.tsx` 1686 行：`normalizeMotionDir`、`motionSlugDate/Base/Matches`、`extractDraftCitations`、`findCitedExcerpt`、`formatBusinessBrief` 与相关类型全挤在组件文件里，纯文本 helper 无法单独复用/阅读。

## 决定

新建 `client/contract/motion-resource-text.ts`：搬走 7 个纯函数 + `CompanyMotionDraftEntry` / `MotionDraftCitation` 类型；`formatBusinessBrief` 的入参改为结构式 `{slug, summary, finalPreview}`（不再依赖 `CompanyMotionResourceData`）。company-resources 用 import + re-export（既有测试 import 路径不变）。`company-resources.tsx` 1686 → 1534 行（-152）。

## 备选方案

- **把组件也拆片**：风险更大，先搬纯逻辑（零 JSX）。
- **让 tests 改成新路径 import**：会扩大 diff；re-export 零改动。

## 后果

- **买到**：-152 行；`client/contract/motion-resource-text.ts` 159 行可独立阅读。
- **付出**：多一层 re-export；`type Bounded` / `RUN_BUNDLE_DIR_RE` 等 import 清理。
- **未覆盖**：company-resources 组件本体（1534 行）、cultivation.ts、locales.ts、company-hq.tsx 仍未拆；W5 测试瘦身未做。

## 验证

- `tests/client/ux/company-resources.spec.ts` + `tests/client/` 全绿；`pnpm dup` 0 clones；typecheck/lint/verify 全绿。

相关：W5 [locale 字典拆分](2026-12-29-r2-w5-locale-dictionary-split.md)。
