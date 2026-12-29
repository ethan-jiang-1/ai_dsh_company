# Agent Note: R3 Wave 2 深 Seam 收口、Zod 边界、HQ 属性测试毕业与 `{param}` 校验

Status: implemented

> Owns: `packages/company-pack/src/client/ux/hq-state.ts`
> Pin: `tests/client/ux/company-hq-round3.spec.ts`
> Supersedes: 无

## 问题

剩余斜杠命令仍各自手工拼拆；`src/lib/` 与 `hub-store.ts` 靠手写 `typeof` 猜 JSON 形状；`CompanyHqPage` 堆叠状态与异步回调，测试侧以大量疤痕微测重复搭建 DOM（`checks/lib/bug-graduation.json` 长期为空）；`t()` 的 `{param}` 占位符缺静态与 AST 校验。

## 决定

1. **命令对称 codec**：新增 `packages/company-pack/src/lib/commands/check-command-codec.ts` 与 `deliverables-command-codec.ts`，由 `/req`、`/prd`、`/delivery`、`/deliverables` 及 `company-hq.tsx` 共用（脉冲切换复用既有 `company-settings-codec.ts`），拒绝控制字符与分隔符注入。
2. **核心 JSON 边界 Zod `safeParse`**：在 `collaboration-inbox.ts`、`cultivation-record.ts`、`cultivation-context.ts`、`deliverables-catalog.ts`、`session-events.ts`、`attention.ts`、`hub-store.ts` 接入 `zod` `safeParse`，保持客户端零 `node:*` 与 fail-closed 语义；同时收紧 `checks/lib/static-audit-baselines.json` 中已下降的 `srcRecordUnknown` 基线，并消除 `checks/lib/coverage-baseline.ts` 与 `collaboration-inbox.ts` 的重复片段。
3. **HQ 状态深化与测试毕业**：在 `hq-state.ts` 沉淀 `resolveBucketActionTarget`、`deriveRoleInterfaceCardState`、`deriveHqEffectiveHistory`、`hqPageReducer`；在 `hq-loaders.ts` 抽出 `useHqHistoryScan` 与 `useHqActionControllers` 收薄 `CompanyHqPage`；以 `mulberry32` 属性不变量与 `SlotTestRuntime` 精简重写 `company-hq-round3.spec.ts` 与 `company-hq-b3.spec.ts`，移除重复标题标签并将无外部守卫的 HQ 独占项正式迁入 `checks/lib/bug-graduation.json`。
4. **双层 `{param}` 守卫**：保持 `CompanyT = TranslateNS<'company'>` 兼容 `vendor/dsh` 的 `PropsLocale<'company'>`；额外导出 `StrictCompanyT` 供编译期类型断言，并配 TypeScript AST 扫描与 `zh`/`en` 占位符对称校验（`tests/client/locales-params.spec.ts`）；同时修复 `workspace-doors.ts` 在 host-only `tsconfig` 下的弱类型读取。

## 备选方案

- **直接收紧 `CompanyT` 签名**：否决。导致 `CompanyT` 对 `TranslateNS<'company'>` 参数逆变冲突，波及十余份测试文件且与上游 `PropsLocale<'company'>` 互斥。
- **引入 `fast-check`**：否决。仓库已有零依赖 `mulberry32` 惯例，不新增运行时依赖。
- **保留标题守卫同时登记 `bug-graduation.json`**：否决。触发 `guard-red-record` 双通道拦截，仅迁移无外部标题守卫的 HQ 独占项。

## 后果

- **收益**：命令拼拆与 JSON 校验收拢为单源纯函数与 Zod schema；`CompanyHqPage` hook 数与 HQ 测试家族体积显著下降；`bug-graduation.json` 首次落地真实生产防回归；`{param}` 漂移在 `tsc` 与 AST 阶段拦截。
- **代价**：部分动态 `{ key, params }` 调用仍走 `CompanyT` 宽接口，依赖 AST 扫描覆盖字面量调用；`company-hq-wave3-b2.spec.ts` 与 `company-hq-wave3-c.spec.ts` 仍保留既有 DOM 旅程以守住未外迁断言。

## 验证

- 命令 codec 往返与控制字符反例：`tests/lib/commands/check-command-codec.spec.ts`、`tests/lib/commands/deliverables-command-codec.spec.ts`。
- 核心边界、HQ 状态机与 `SlotTestRuntime` 旅程：`tests/lib/`、`tests/host/hub/hub-store.spec.ts`、`tests/client/ux/company-hq-round3.spec.ts`、`tests/client/ux/company-hq-b3.spec.ts`、`tests/client/locales-params.spec.ts`。
- 毕业守卫与生成账：`checks/lib/bug-graduation.json`、`tests/BUG-COVERAGE.generated.md`、`tests/CENSUS.generated.md`；红灯反证通过临时回退 `resolveBucketActionTarget` 的 multi-node 拒绝分支确认属性测试失败后还原。
- 结构与类型门禁：`pnpm typecheck`、`pnpm lint`、`pnpm dup` 及 `guard-red-record` / `src-layering` / `spec-duplicates` 门禁。
