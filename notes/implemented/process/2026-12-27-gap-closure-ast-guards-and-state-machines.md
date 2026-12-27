# Agent Note: 收口 AST 审计盲区、零静默 catch、状态机显式化与测试契约夹具

Status: implemented

> Owns: `packages/company-pack/scripts/prepack-check.mjs`
> Pin: `pack-shape`
> Supersedes: 无

## 问题

十五维只读健康审计暴露出五处可被窄上下文 Agent 沿最短路径触发的结构缺口：

1. **包契约硬编码清单与注入面漂移**：`packages/company-pack/scripts/prepack-check.mjs` 原先硬编码了 5 项 `required` 产物清单（已落后并漏掉 `lib/types/host/company-node/provider.d.ts` 与 `lib/types/lib/company/collaboration-seats.d.ts`），且 `checks/gates/pack-shape.ts` 缺少 `dsh.client.inject` 与 `peerDependencies`、`vendor/dsh/packages` 的同源校验；
2. **门禁与静态审计 fail-open 缝隙**：`cordis-health.ts` 的 AST 解析存在可绕过形态，`company-static-audit.ts` 对异步 `.catch(...)` 与同步 `void err` 存在漏报盲区；
3. **运行态吞错与未过滤兜底**：`src/` 存在大量静默吞错或无条件回退的 `catch`，掩盖真实故障并降低可诊断性；
4. **巨型界面与隐式状态转移**：`company-hq.tsx` 体积过大，`StrategyPanel.tsx` 的并发提交排队依赖交错的 `inFlightRef` / `pendingCommitRef` / `busy` 钩子（排队任务衔接间出现短暂 `busy=false` 闪烁），`cultivation.ts` 的状态转移守卫依赖分散布尔分支；
5. **测试层大量类型逃逸**：`tests/` 大量使用 `as never` 与 `as unknown as` 构造失真替身，上游契约改字段时编译期无法拦住假绿。

## 决定

在不新增 `checks/gates/` 文件（严守门禁封顶）、不改动 `vendor/dsh/`（遵守 `policy §P0`）的前提下，按以下五条不变量一次性收口并由既有门禁与棘轮固化：

1. **单源 `prepack` 校验脚本与 inject 对齐**：将 `packages/company-pack/scripts/prepack-check.mjs` 的 `required` 产物清单改为直接从 `package.json#files` 派生；在 `checks/gates/pack-shape.ts` 中把 `dsh.client.inject` 对齐到 `peerDependencies` 与 `vendor/dsh/packages`，消除清单与产物的双份维护。
2. **堵死既有门禁与静态审计的 AST 绕过面**：在 `checks/gates/cordis-health.ts` 修补 AST fail-open 路径，并将 `company-slot-register.ts` 豁免收窄为两处包装管线调用（`registerCompanySlotEntry` 内的 `slots.register(buildCompanySlotRecord(...))` 与 `registerCompanySlot` 内的 `registerCompanySlotEntry(..., definition, ...)`）；在 `checks/lib/company-static-audit.ts` 堵死同步与异步 `.catch` 中的括号/断言/非空 `void` 弃置（如 `void (err)`、`(void err)`、`void (err as unknown)`、`void err!`、箭头体 `() => void err`、条件分支 `if (false) void err;`）、带遮蔽识别的局部别名弃置、无参 `.catch(() => ...)`、多语句纯弃置同步 `catch` 以及字符串字面量伪造 `intentional-fallback:` 绕过，将错误消息归一原语收敛到 `packages/company-pack/src/lib/shared/error-message.ts`。
3. **`src/` 静默与未过滤 `catch` / `.catch` 归零**：通过 `error-message.ts` 的共享策略辅助函数逐处显式化失败分流（含补齐 `hq-loaders.ts`、`company-hq.tsx`、`company-resources.tsx`、`provider.ts` 中无参 `.catch` 的错误绑定与 `warnUnlessAbort`，及 `bootstrap.ts` 临时清理父目录复检错误告警），并将 `company-static-audit.ts` 中 `R4_RATCHET_CAPS` 的 `silentCatchReturn` 与 `unfilteredFallbackCatch` 封顶（对应 `static-audit-baselines.json` 的 `srcSilentCatchReturn` 与 `srcUnfilteredFallbackCatch`）压到零；凡触及容错分支均配真实失败路径单测。
4. **拆深巨型界面并把高风险状态机显式化**：将 `company-hq.tsx` 拆分为纯选择器（`hq-selectors.ts`）、加载器（`hq-loaders.ts`）与分区视图（`hq-overview-sections.tsx` / `hq-governance-sections.tsx`）；为 `StrategyPanel.tsx` 建立判别联合状态机 `strategy-panel-state.ts`（消除队列衔接时的短暂 `idle`/`busy=false` 复位并在切会话时清空过期排队项）；把 `cultivation.ts` 的转移守卫抽为纯 ASCII 判别联合模块 `cultivation-transitions.ts`。
5. **用上游真实类型夹具替换测试类型逃逸并收紧棘轮**：分离客户端与宿主夹具模块（`tests/support/typed-client-fixtures.ts` 与 `tests/support/typed-host-fixtures.ts`），避免客户端 `Context.sessions: ISessions` 与宿主 `SessionStore` 的声明合并冲突；在 `tsconfig.test-client.json` 与 `vitest.config.ts` 对齐 `@deepseek-ai/dsh-util-values`，让工具块夹具直接使用真实 `PartialArguments.fromText(...)`；清退后同步运行 `--prune` 与 `--prune-baselines` 向下锁定基线，严禁把 `as never` 改写为 `as unknown as` 或 `as any`。

## 备选方案

- **新增专门的预打包门禁、catch-policy 门禁与测试夹具门禁**：直接触碰 `checks/gates/` 封顶并分散既有规则归属；改为把校验放回单一 owning gate（`pack-shape.ts`、`cordis-health.ts`）与既有 `company-static-audit.ts`。
- **维持 `R4_RATCHET_CAPS` 历史非零上限并豁免既有无参 `.catch`**：会保留存量静默吞错并在新抽取模块中继续复制无日志回退；改为逐处补齐错误绑定与告警（含无参 `.catch` 与括号/别名/箭头体 `void err` 绕过）后把 `srcSilentCatchReturn` 与 `srcUnfilteredFallbackCatch` 封顶压到零。
- **把客户端与宿主测试夹具合并进单一共享模块**：会导致 Cordis `Context.sessions` 增强声明跨端碰撞，使 `tsc` 与 Vitest 加载错误类型；改为按端拆分为 `typed-client-fixtures.ts` 与 `typed-host-fixtures.ts` 并在 `tsconfig.scripts.json` 显式排除。
- **通过放宽 `StrategyPanelProps` 或在 `company-hq.tsx` 保留 `as unknown as StrategyPanelProps` 来避免改 `strategy-panel.spec.ts`**：会继续在生产组件接缝隐藏类型漂移；改为收窄 `packages/company-pack/src/client/contract/startup-types.ts` 并让测试使用真实 `SidebarRightTabInfo` 与 `SaveResult`。

## 后果

- **买到**：`prepack` 与门禁校验同源；`cordis-health.ts`（仅豁免 `company-slot-register.ts` 内两处包装管线调用）与 `company-static-audit.ts`（同步与异步一致覆盖括号/断言/非空 `void`、箭头体 `void`、带遮蔽识别的局部别名、无参 `.catch`、多语句纯弃置同步 `catch` 及注释范围定位）不再对已知绕过形态 fail-open；`src/` 静默与未过滤 `catch` / `.catch` 在静态审计范围内全部归零且不可回弹；HQ 与培养状态转移具备纯函数边界与判别联合保护；`tests/` 类型逃逸大幅收紧且新测试文件默认必须为零逃逸。
- **付出**：后续新增依赖 `@deepseek-ai/*` 的 `tests/support/*.ts` 辅助文件须同步在 `tsconfig.scripts.json` 排除并在对应 `tsconfig.test-*.json` 引入；客户端测试工具块构造须经 `PartialArguments.fromText(...)` 而非手写局部对象；`tests/` 仍有少量存量历史逃逸留在只降不升的棘轮基线中，待相关文件后续改动时继续清零。

## 验证

- 包契约与 inject 对齐：`pnpm verify --no-cache` 中的 `pack-shape` 与 `release-ready`（修改 `dsh.client.inject` 指向不存在包或与 `peerDependencies` 失配即红）。
- AST 绕过与静默 catch 封顶：`pnpm lint` 与 `pnpm test tests/tools/company-static-audit.spec.ts`（在 `src/` 写入未过滤兜底 `catch`、异步 `.catch(() => {})`、同步 `void err` 吞错，或在测试文件新增未入基线的 `as never` 即红）。
- 状态机与队列不变量：`pnpm test tests/client/startup/strategy-panel-state.spec.ts tests/client/ux/hq-selectors.spec.ts tests/client/ux/hq-state-machine.spec.ts tests/host/cultivation/cultivation-transitions.spec.ts`（队列衔接时退回 `idle` 或切会话不丢弃过期队列项即红）。
- 真实浏览器渲染与多语言回归：`checks/lanes/ui-scene.entry.ts` 隔离金样、布局与英文残留检查（`company-hq.tsx` 拆分或双语退化即红）。
- 覆盖率地板单调性：`pnpm coverage:ratchet`（任一被拆分或改动文件低于历史地板即红）。
