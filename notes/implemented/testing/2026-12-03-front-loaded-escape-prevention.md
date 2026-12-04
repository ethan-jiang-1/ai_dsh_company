# Agent Note: 前道 keyless 契约守卫（全量面板 generator、工具面一致、默认根围栏与规模基线 #11）

Status: implemented

> Owns: `tests/client/company-panel-contract-generator.spec.ts`
> Pin: `tests/client/company-panel-contract-generator.spec.ts`
> Supersedes: 无

> 注：面板生成器渲染路径与非反引号工具守卫已由 [2026-12-05-defense-wave1-true-renderer-browser-ci-doc-as-test](2026-12-05-defense-wave1-true-renderer-browser-ci-doc-as-test.md) 升级取代。

## 问题

仓库已有大量单点 `example` spec，但高逃逸密度集中在三类重复结构漏口：
1. Client UI 逃逸反复命中同一组共性失败模式（活体切语滞后/裸 key、切会话后晚到 RPC 串盘、空态/只读/归档态泄漏、HMR 残留），此前仍靠逐个页签补单点示例，新增面板与 `role="tab"` 子区默认裸奔；
2. 角色 `presets/`（含 `_shared/`）与 `content/**/*.md`（含 `content/AGENTS.md`）多次出现「文案承诺了未挂载或被 `tool-diet` / `seat` / `tool-fs` 拒绝的工具」同类回归；安全围栏 spec 此前全量注入覆盖默认根，漏测真实零 `overrides` 解析路径；
3. [failure-classes.md](../../../tests/failure-classes.md) 的失败类 #11（性能/规模敏感路径与无界扫描）长期空缺基线守卫。

## 决定

不突破 `policy.md §P2` 的结构门禁封顶（零新增结构门禁），在 `tests/` 中落地三组面向「整类问题」的前道 keyless 守卫（配套的 `pre-push` 增量覆盖与探针脏环境红线分见 [2026-12-03-prepush-incremental-coverage-and-dev-discipline](../process/2026-12-03-prepush-incremental-coverage-and-dev-discipline.md) 与 [2026-12-03-probe-dirty-fixtures-and-ux-redlines](2026-12-03-probe-dirty-fixtures-and-ux-redlines.md)）：

1. **Client UI 全量面板通用契约 `generator`**：新增 [company-panel-contract-generator.spec.ts](../../../tests/client/company-panel-contract-generator.spec.ts)，在真实 `createClientTest` 装配后动态枚举所有 `dsh-company-pack/*` 右栏与主区面板及 `role="tab"` 子区（零手写影子表），统一校验活体 `zh↔en` 切换（零中文/零真实 `companyZh` 键泄漏）、`workspaceFiles/read` 与 `session/page` 双通道延迟 RPC 不串盘、空态/跨角色只读（`[data-hq-cultivation-readonly]`）/归档态（`[data-motion-archived-checks]` 且检核按钮全 `disabled`）/失败态安全，以及 `dispose()` 两半安全（公司贡献归零且邻居内置槽完好）。
2. **工具面↔内容面双向一致守卫与零覆盖默认根围栏**：
   - 新增 [tool-surface-consistency.spec.ts](../../../tests/presets/tool-surface-consistency.spec.ts)，对齐 `vendor/dsh` 真实工具声明（`tool-fs` 的 `read`/`readImage`/`write`/`edit`、`tool-workflow` 的 `toolName || 'workflow'`、`tool-subagent` 的 `toolName`、`tool-todo` 仅 `todo_write`、`tool-jobs`、`tool-session-query`、`seat.ts` 的 `TEAM_SURFACE_TOOLS` 与 `tool-diet.ts`），以同行局部子句否定窗口扫描全量 `presets/**`（含 `_shared/**`）与 `content/**/*.md`（显式断言包含 `content/AGENTS.md`），拦截承诺未挂载或被拒工具；
   - [workspace-fence.spec.ts](../../../tests/host/fs/workspace-fence.spec.ts) 新增零 `overrides` 生产默认路径集成用例，并修复 [workspace-fence.ts](../../../packages/company-pack/src/host/fs/workspace-fence.ts) 源码态 `defaultContentDir()` 错指问题；[preset.entry.mjs](../../../checks/lanes/preset.entry.mjs) 为反向/闭包检查补齐 fail-closed 非空前置。
3. **失败类 #11 合成规模预算基线**：新增 [scale-budget.spec.ts](../../../tests/repo/budget/scale-budget.spec.ts) 并回填 [failure-classes.md](../../../tests/failure-classes.md) #11，校验预算常量自测、千条级台账/目录/培养/事件与三百篇 notes 审计预算及探针有界上限守卫。

## 备选方案

1. **继续按 bug 逐个手写单点 `example` spec**：被否。违反 [failure-classes.md](../../../tests/failure-classes.md) 复发棘轮；动态枚举已注册槽位面板与 `role="tab"` 子区的 `generator` 才能自动覆盖未来新增面板。
2. **把工具面一致检查写进 `checks/gates/` 新门禁**：被否。需要动态导入 `seat.ts` / `tool-diet.ts` / `delegation-surface.ts` 的 TS 真实规则并与行为单元测试同处，放在 `tests/presets/` 既不突破 `MAX_GATES` 又避免维护影子表。
3. **手写一份简化工具名白名单而不对齐 `vendor/dsh` 真实包实现**：被否。实测已暴露把 `workflow` 误写为 `run_workflow`、把 `tool-fs` 误写为 `readOnly` 或误把未挂载 `session_*` 当全局内置工具会制造真实假绿盲区。

## 后果

- **买到**：新增公司面板/页签自动纳入切语、竞态、空/只读/归档态与 HMR 两半守卫；角色文案或手册承诺未挂载/被拒工具在毫秒级 keyless 单测即红；安全围栏默认根退化与规模类 #11 退化均有机械拦截。
- **付出**：若 `vendor/dsh` 升级引入新的工具包或改名默认 `toolName`，需同步更新 [tool-surface-consistency.spec.ts](../../../tests/presets/tool-surface-consistency.spec.ts) 的包到工具映射表；新增公司面板必须遵守双语、只读/空态与 `dispose()` 清理契约。
- **显式未覆盖缺口**：真实 Chromium CSS 窄屏几何/对比度溢出仍由 `ui-scene.entry.mjs --audit-layout` 承担；真实多 GB 磁盘 I/O 与渲染帧率不在合成规模基线内。

## 验证

- 面板通用契约：[company-panel-contract-generator.spec.ts](../../../tests/client/company-panel-contract-generator.spec.ts)（移除 `workspace-text.ts` 的 `controller.abort()` 清理、漏译英文文案或启用归档态检核按钮即红）。
- 工具面一致与默认根围栏：[tool-surface-consistency.spec.ts](../../../tests/presets/tool-surface-consistency.spec.ts)（向 `content/AGENTS.md` 或角色 skill 写入未挂载工具承诺即红）与 [workspace-fence.spec.ts](../../../tests/host/fs/workspace-fence.spec.ts)（源码态 `defaultContentDir()` 未回退包根即红）。
- 规模基线 #11：[scale-budget.spec.ts](../../../tests/repo/budget/scale-budget.spec.ts)（`RECENT_CANDIDATES` 超上限或热路径超合成预算即红）。
