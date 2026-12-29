# Agent Note: validate_deliverable 宿主工具——present 前可跑的同一套只读校验

Status: implemented
Archived: 2026-12-29

> Owns: `packages/company-pack/src/host/commands/validate-deliverable-tool.ts#registerValidateDeliverableTool`
> Pin: `tests/host/commands/validate-deliverable-tool.spec.ts`
> Supersedes: 无

## 问题

`present` 之前的 `/prd check` / `/req check` / `/delivery check` 只锁在人用斜杠命令里，模型写完交付物只能盲写撞 `present` deny（W2 活跑 100% retryMasked）。

## 决定

新增宿主工具 `validate_deliverable({ path })`：调用既有 `gateToolCall`（同一条 `present` 判据、同 deps：`validateProductDocs` / `checkRequirements` / `readCompanyFileAt` / `listCompanyDraftsAt` / contentDir），返回 `{ok, reason?}`，只读不写。注册在 `src/index.ts` 的 `registerPrdGate` 之后。

## 备选方案

- **另写一套校验函数**：与 present 判据分叉，禁止；直接复用 gateToolCall。
- **把 `/prd check` 命令暴露给模型**：命令面仍由人持有；工具面才是模型可调用的 Seam。

## 后果

- **买到**：模型在 present 前拿到精确 deny reasons，可减少 `retryMasked` 与盲写返工。
- **付出**：新增一个工具面（工具清单/文档需随之更新）；当前仅覆盖 `present` 判据。
- **未覆盖**：`init_motion` 尚未实现（W2 另一片）；未做真模型活跑对账。

## 验证

- `tests/host/commands/validate-deliverable-tool.spec.ts`：缺 meta 的交付路径返回 deny（reason 含 meta.md）；非交付路径放行；缺层 meta 返回 deny。
- `pnpm verify`、`pnpm typecheck` 全绿。

相关：W2 [init_motion 工具](2026-12-28-r2-w2-init-motion-tool.md)。
