# Agent Note: init_motion 宿主工具——动议交付目录与 meta/draft 骨架

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/host/commands/init-motion-tool.ts#registerInitMotionTool`
> Pin: `tests/host/commands/init-motion-tool.spec.ts`
> Supersedes: 无

## 问题

CEO 每场动议要手抄 `meta.md`、建 `drafts/ceo.md`；漏字段/错 productType 时落半成品目录，`present` 才红。

## 决定

新增宿主工具 `init_motion({slug,type,productType,deliveryMode?,layers?,kickoff?})`：复用 `isValidDeliverableSlug`、`listContentSubdirs`（product-types / delivery-modes）做输入校验；全部通过后 `createCompanyDir` + `writeCompanyAtomic` 写 `meta.md`（slug/kickoff/type/numbering/productType/deliveryMode/layers/result:in-progress）与 `drafts/ceo.md` 骨架；同 slug 已存在 → `DUPLICATE_SLUG`；写盘走 `writeCompanyAtomic` 并登记 `checks/lib/carrier-registry.ts` 的 `motion.init`。

## 备选方案

- **让模型手写 meta.md**：漏字段/错 productType 无法在写前拦截。
- **直接 node:fs 写盘**：被 `company-static-audit` R5（host 直写 fs）拦；改走 `writeCompanyAtomic`。

## 后果

- **买到**：合法输入一次建好目录与骨架；非法 productType/deliveryMode 在写前返回错误码且不落目录。
- **付出**：新增一个宿主工具面；`layers` 白名单校验**未做**（接受任意层名，后续补）；meta 字段与模板需保持同步。
- **未覆盖**：`compliance-guards` method 盘面守卫、产品化方法补齐、技能瘦身、真模型活跑对账。

## 验证

- `tests/host/commands/init-motion-tool.spec.ts`：合法创建 meta/drafts；重复 slug → DUPLICATE_SLUG；未知 productType → 错误码且不落目录。
- `pnpm verify`、`pnpm typecheck`、`pnpm lint` 全绿。

相关：W2 [quality_loop method 盘面校验](2026-12-28-r2-w2-quality-loop-method-disk-check.md)。

相关：W2 [productized 三方法](2026-12-28-r2-w2-productized-methods.md)。
