# Agent Note: R4-W2 深模块机械边界、cultivation Codec、Zod 边界与公开 Seam 替换

Status: implemented

> Owns: `packages/company-pack/src/lib/commands/cultivation-command-codec.ts`
> Pin: `tests/lib/commands/cultivation-command-codec.spec.ts`
> Supersedes: 无

## 问题

`src/host/` 与 `src/lib/` 此前缺乏环检与跨子域耦合棘轮；`encodeCheckCommand` 零生产调用、`/cultivation` 12 个子命令缺乏对称编解码器；多处 HTTP/DB、`localStorage` 与核心盘 JSON 解析依赖手写强转；`company-hq.tsx` 与 `hq-loaders.ts` 存在渲染期 ref 突变、`handleRevokeRule`/`handleVerifyRule` 直发 `primaryId`、无节流 5s 轮询与重复 `window.focus` 监听；测试套存在 `mirror.spec.ts` 镜像强绑、`debt-ceiling.spec.ts` 脆性 46 域原始求和、188L `<Probe>` 假测、`company-hq-wave3-b.spec.ts` 疤痕用例以及 12 处 `readFileSync` 源码文本刮擦。

## 决定

1. **三层零环与耦合棘轮**：在 `checks/lib/src-layering.ts` 与 `checks/gates/src-layering.ts` 泛化 `findLayerImportCycles` / `resolveLayerTarget` 并新增 `evaluateSubdomainCoupling` 与 `findSingleDomainContractFiles`，永久强制 `src/{host,lib,client}/` 0 环；冻结 `lib` 跨子域边与双向耦对上限（`64` / `1`）、`client/contract/` 单域文件上限（`8`）；`host` 跨子域边冻结为 `247`、双向耦对记录为 `11`（较基线的 10 对多出的 1 对 `shared<->workspace` 系 R4-W0 将 `workspace-doors.ts` 迁入 `defineCompanyHostTool` 所引入，保留原路径避免历史 Note 断链震荡，只降不升）。
2. **对称 `/cultivation` Codec 与 `encodeCheckCommand` 接线**：新建 `packages/company-pack/src/lib/commands/cultivation-command-codec.ts` 覆盖全部 12 个子命令（零 Node 内建、零中文、零 `src/lib/` 跨子域引用，角色/上限/正则由调用方注入以守住 `lib` 耦合棘轮），同步接线 `cultivation-actions.ts`、`cultivation-command-parse.ts` 与 `cultivation-transitions.ts`；在 `company-resources-plumbing.tsx` 接入 `encodeCheckCommand`。
3. **高危 JSON 边界 Zod 校验与死抽象清理**：为 15 处高危 HTTP/DB、`localStorage` 与核心状态 JSON 解析补齐 `zod` `safeParse`（保持既有错误码与诊断字段语义），下调 `static-audit-baselines.json` 与 `debt-ceiling.spec.ts` 对应上限；移除零生产调用的 `StrictCompanyT` / `strictCompanyT`。
4. **HQ 活隐患修复与共享对账**：`handleRevokeRule` / `handleVerifyRule` 改走 `resolveBucketActionTarget`（多节点缺 `self` 时 fail-closed）；将 `company-hq.tsx` 与 `hq-loaders.ts` 的渲染期 ref 突变移入 `useEffect`；为 5s 8 文件轮询增加可见态/页签/在途闸并用 `useHqFocusRefresh` 合并重复 `window.focus` 监听（零模块级单例）；抽取 `src/client/contract/attention-reconcile.ts` 供 `company-hq.tsx` 与 `AttentionTab.tsx` 共用。
5. **公开 Seam 倒置与旧测退役**：松绑 `tests/repo/structure/mirror.spec.ts` 允许可选 `seams/` 目录；将 `tests/repo/budget/debt-ceiling.spec.ts` 脆性 46 域求和替换为尺度无关的域数/均值/最差域下限（完整保留安全关键单钉）；移除 `company-hq-b3.spec.ts` 内部 `<Probe>` 改为真实挂载 `CompanyHqPage` 交互断言；升级 `company-hq-round3.spec.ts` 经真实 `registerWaveS3Ux` + `createCompanySlotRuntime` 挂载并补齐 `BUG-410` 毕业登记与 `BUG-409` 标题守卫后删除 `company-hq-wave3-b.spec.ts`；以行为断言替换 `cultivation-command.spec.ts` 与 `provider.spec.ts` 中全部源码文本刮擦。

## 备选方案

- **搬迁 `workspace-doors.ts` 至 `host/commands/` 以压回 `host` 双向耦对 10**：虽可减少 1 对耦合，但会触动既有 Note 与测试路径约定，收益低于变更噪声；改为显式登记 `11` 并在只降不升棘轮中锁定。
- **在 `cultivation-command-codec.ts` 内直引 `../cultivation/` 常量**：会推高 `lib` 跨子域边突破 `64`；改为由调用方传入角色与长度边界，既零影子常量又守住耦合棘轮。
- **保留 `company-hq-wave3-b.spec.ts` 仅挂 JSON 指针**：会形成双挂账与死测堆积；改为确认替代覆盖后同 diff 删除。

## 后果

- `src/{host,lib,client}/` 任一新环或耦合增长会在 `pnpm verify` 阶段立即转红；`/cultivation` 与 `/req|/prd|/delivery` 均具备单源对称编解码；高危 JSON 与多节点规则路由不再靠静默强转或误回落兜底；覆盖率门禁不再因拆分域而脆性失真。
- 已知遗留：`host` 双向耦对上限为 `11`（后续如重组宿主工具目录可进一步下调）；全仓剩余非高危 `JSON.parse` 仍按需渐进收敛。

## 验证

- 架构与耦合棘轮：`checks/gates/src-layering.ts`、`tests/checks/gates-negative.test.ts`、`tests/repo/structure/src-layering.spec.ts`（红形态：注入 `host`/`lib` 环或单域 `contract/` 超限立即判红）。
- 对称编解码与随机性质：`tests/lib/commands/cultivation-command-codec.spec.ts`、`tests/client/contract/cultivation-actions-roundtrip.property.spec.ts`、`tests/host/cultivation/cultivation-transitions.spec.ts`。
- 边界与公开 Seam 回归：`tests/client/ux/company-hq-b3.spec.ts`、`tests/client/ux/company-hq-round3.spec.ts`、`tests/client/locales-params.spec.ts`、`tests/host/cultivation/cultivation-command.spec.ts`、`tests/host/company-node/provider.spec.ts`、`tests/repo/structure/mirror.spec.ts`、`tests/repo/budget/debt-ceiling.spec.ts`。
- 全局门禁与覆盖率棘轮：`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm test`、`pnpm test:checks`、`pnpm verify`、`pnpm coverage:ratchet`。
