---
status: 已修
severity: P0
opened: 2026-12-07
---

# BUG-616：`DelegationCard` 将 DSH 0.2.2 异步子代理激活回执误判为绿色「已交稿」并裸露英文 `started subagent <name>`

> 严重级别：P0（阻断）｜发现：2026-12-07｜状态：已修｜审查：agent（盲审 0 代码阻断，doc-budget/catalog 已收口）
>
> **留痕**：commit `34644c26`（DSH 0.2.2 升级后 UI/UX 探索三轮缺陷批）

## 症状

在 DSH 0.2.2 中，CEO 调用命名高管委派工具（`vp_eng` / `vp_sales` / `vp_cmo` / `coo` / `cfo`，底层为 `@deepseek-ai/dsh-tool-subagent`）发起异步委派后约 50ms 工具即返回激活回执 `started subagent <name>`（携带 `presentationMeta: { kind: 'activation', name }`），此时被委派高管才刚刚开始在后台运行数分钟。但中栏对话流中的 `DelegationCard` 立即变绿（`data-state="ok"`）并显示 **`已交稿`**（英文 **`Draft delivered`**），与右侧「本案现场」/底部丝带正在推进中的状态直接矛盾；点开胶囊后，标题甚至写着 **`职能交回的稿子`**，正文却是未翻译的英文协议原文 `started subagent vp-eng`。

## 运行面

`packages/company-pack/src/lib/presence/tool-card.ts`、`packages/company-pack/src/client/ui/DelegationCard.tsx`、`packages/company-pack/src/client/locales.ts`、`packages/company-pack/src/client/ui/styles.ts`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/ui/delegation-card.spec.ts
```

1. 构造/回放一条含 DSH 0.2.2 `tool/result`（`presentationMeta: { kind: 'activation', name: 'vp-eng' }` 或正文 `'started subagent vp-eng'`）的 `vp_eng` 工具块；
2. 真 Chromium 实测（`explore.mjs`）：`isolated.asyncDelegation.firstDelegationState === "ok"`；`delegationCardModel` 返回 `state: 'ok'`、`output: 'started subagent vp-eng'`。

## 根因与证据

1. `vendor/dsh/packages/subagent/tool-subagent/src/index.ts:261-272,326-334` 在 0.2.2 将子代理创建改为异步激活，返回 `presentationMeta: { kind: 'activation', name }` 与文本 `started subagent <name>`；
2. 上游 `vendor/dsh/packages/client/ui-tool/src/client/tool/models/control-details-model.ts:123-150` 专门识别 `meta.kind === 'activation'` 与 `/^started (background subagent job|subagent) (\S+)$/u` 渲染为「已启动」而非已完成；
3. 本仓 `packages/company-pack/src/lib/presence/tool-card.ts:18-22` 的 `cardStateOf(block)` 与 `delegationCardModel`（`DelegationCard.tsx:73-86`）把任何 `isError === false` 的已落定 `tool/result` 一律归为 `'ok'`（绿色「已交稿」），完全忽略了激活态语义。

## 失败类与同类排查

- 失败类：#4 工具定义与结果渲染 + #9 client UI（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：已核对 `TeamToolCard.tsx`（另单列为 `BUG-617` 处理 0.2.2 `wait_agent`/`team_task_*`/`send_message` 结构化回执）与 `company-turn-tail.tsx`（回合尾已读 `subagent-settled` 真实结算，未受激活文本误导）。

## 修复方案与范围

- `packages/company-pack/src/lib/presence/tool-card.ts` & `packages/company-pack/src/client/ui/DelegationCard.tsx`：识别 `block.meta`（`kind === 'activation'`）或匹配 `/^started (?:background subagent job|subagent) (\S+)$/u` 的激活回执，映射为独立状态 `'dispatched'`（`data-state="dispatched"`，使用 `--dsw-alias-state-business-primary` 左侧色带，绝不用成功绿）；
- `packages/company-pack/src/client/locales.ts`：新增中英对称词条（`delegation.state.dispatched`: `已派发` / `Dispatched`；展开提示 `已启动后台委派，实时进展见右侧「本案现场」。` / `Delegation started asynchronously; track live progress in Live Matter Desk.`），不再在展开态冒充「职能交回的稿子」并裸露英文 wire 串；同步保留对真实完成态回执的 `'ok'` / `已交稿` 渲染；
- `tests/client/ui/delegation-card.spec.ts`：新增 `BUG-616` 正负例（先红后绿）；
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- `npx vitest run tests/client/ui/delegation-card.spec.ts` 全绿（`activation` 元数据与 `'started subagent vp-eng'` 文本均输出 `dispatched` / `已派发` / `Dispatched`，真实同步交付回执仍保持 `ok` / `已交稿`）；
- 真 Chromium 实测异步委派胶囊显示蓝调 `已派发` 而非绿色 `已交稿`。

## 修复证据

- 改动面：`packages/company-pack/src/client/index.ts`、`packages/company-pack/src/client/locales.ts`、`packages/company-pack/src/client/ui/DelegationCard.tsx`、`packages/company-pack/src/client/ui/TeamToolCard.tsx`、`packages/company-pack/src/client/ui/styles.ts`、`packages/company-pack/src/client/ux/company-guide.tsx`、`packages/company-pack/src/client/ux/company-triggers-shortcuts.ts`、`packages/company-pack/src/client/ux/register-s2-ux.ts`、`packages/company-pack/src/lib/presence/tool-card.ts`、`tests/client/ui/delegation-card.spec.ts`、`tests/client/ui/team-tool-card.spec.ts`、`tests/client/ux/company-guide.spec.ts`、`tests/client/ux/company-triggers-shortcuts.spec.ts`、`tests/client/ux/register-s2-ux.spec.ts`
- 红：新增 `DelegationCard` 异步激活、`TeamToolCard` 跨 `standard` 隔离与结构化 `wait_agent`/超时解析、`CompanyGuideHub` 替换切页与快捷建门控负例后，实跑 `delegation-card`/`team-tool-card`/`company-triggers-shortcuts`/`company-guide`/`register-s2-ux` 失败（含 Chromium 实测委派完成卡片误标已交稿），实跑 5 档失败（`npx vitest run tests/client/ui/delegation-card.spec.ts tests/client/ui/team-tool-card.spec.ts tests/client/ux/company-triggers-shortcuts.spec.ts tests/client/ux/company-guide.spec.ts tests/client/ux/register-s2-ux.spec.ts`）
- 绿：拆出 `dispatched` 蓝态、`isCompanySession` 隔离、结构化回执/超时降级、`canOpen` 门控与 `replaceTab` 后，7 档 87 用例与 `pnpm typecheck && pnpm lint && pnpm dup` 全绿（`npx vitest run tests/client/ui/delegation-card.spec.ts tests/client/ui/team-tool-card.spec.ts tests/client/ux/company-triggers-shortcuts.spec.ts tests/client/ux/company-guide.spec.ts tests/client/ux/register-s2-ux.spec.ts` 与 `pnpm typecheck` / `pnpm lint` / `pnpm dup`）
- 提交：commit 34644c26
