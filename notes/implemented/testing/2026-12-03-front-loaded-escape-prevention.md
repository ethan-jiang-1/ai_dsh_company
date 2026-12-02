# Agent Note: 前道防逃逸四件套（面板通用生成器、增量覆盖前移、工具面一致与脏环境红线）

Status: implemented

> Owns: `checks/lib/coverage-baseline.mjs#checkIncrementalCoverage`
> Pin: `tests/tools/coverage-baseline.spec.ts`
> Supersedes: 部分 notes/implemented/process/2026-11-27-prepush-fast-path-and-test-budget.md

## 问题

仓库已有大量结构门禁与 keyless 单测，但逃逸审计仍显示高逃逸密度，且集中在四个前道漏口：
1. Client UI 逃逸高度集中于同一组重复失败模式（活体切语滞后/裸 key、切会话后晚到 RPC 串盘、空态/归档态泄漏、HMR 残留），此前仍靠单点示例补丁，缺覆盖全量注册面板的共享 `generator`；
2. 全量覆盖率棘轮移出 `pre-push` 后，新增零覆盖源码模块可无阻进入主干，直到发版前的 `release --verify` 才暴露；
3. 角色 `presets/` 与 `content/`（含 `content/AGENTS.md`）多次出现「内容承诺了未挂载或被 `tool-diet` 拒绝的工具」同类回归，安全围栏 spec 也曾全量注入替换默认根而未测真实默认解析路径，且性能/规模敏感路径（失败类 #11）长期空缺；
4. `explore-evidence-probe --drive` 只在干净空盘跑且不默认启用 UX 红线，`ask-latency-probe` 存在无界解压隐患，部分 `probes/` 与 `tools/dev/` 脚本缺无副作用 `--help` 与启动自检；同时开发环缺少提审前低级错硬自查与先盲审后归档纪律。

## 决定

不突破 `policy.md §P2` 的门禁与探针数量封顶（零新增结构门禁、零新增探针文件），全部在既有载体与 `tests/` 中落地四条前道防线：

1. **Client UI 全量面板通用契约 `generator`**：新增 [company-panel-contract-generator.spec.ts](../../../tests/client/company-panel-contract-generator.spec.ts)，在真实 `createClientTest` 装配后动态枚举所有 `dsh-company-pack/*` 右栏与主区面板及其全部 `role="tab"` 子区（零手写影子清单），统一校验活体 `zh↔en` 切换零中文/零真实字典 key 泄漏、切会话后延迟 RPC 不串盘、空态/归档态安全，以及 `dispose()` 两半（公司贡献归零且邻居内置槽完好）。
2. **改动/新增源码的增量覆盖底线前移到 `pre-push`**：在 [coverage-baseline.mjs](../../../checks/lib/coverage-baseline.mjs) 新增 `isInstrumentedSource` 与 `checkIncrementalCoverage`，复用 `NEW_FILE_FLOOR` 与 `coverage-baseline.json`（含 `exemptions`）单一真相源；[pre-push-surfaces.mjs](../../../checks/pre-push-surfaces.mjs) 在 `--exec-plan` 的单次 Vitest 调用中仅对本次触碰的插桩源码附带 `--coverage.include=<file>`，拦截零覆盖新模块与覆盖率回退而不增加第二次冷启。
3. **工具面↔内容面一致守卫、零覆盖默认根围栏与规模基线（#11）**：
   - 新增 [tool-surface-consistency.spec.ts](../../../tests/presets/tool-surface-consistency.spec.ts)，从 `cordis.patch.yml`、各 preset `agent.cordis.yml` 与 `tool-diet.ts` 真实派生每个角色的在挂工具集，扫描全量 `presets/**` 与 `content/**/*.md`（显式包含 `content/AGENTS.md`），拦截非禁止语境下承诺未挂载或被拒工具；
   - [workspace-fence.spec.ts](../../../tests/host/fs/workspace-fence.spec.ts) 新增零 `overrides` 生产默认路径集成用例（并修复 `workspace-fence.ts` 源码态 `defaultContentDir()` 错指问题）；[preset.entry.mjs](../../../checks/lanes/preset.entry.mjs) 为反向/闭包检查补齐 fail-closed 非空前置；
   - 新增 [scale-budget.spec.ts](../../../tests/repo/budget/scale-budget.spec.ts) 填补 [failure-classes.md](../../../tests/failure-classes.md) #11（预算常量自测 + 1,000 条台账/目录/培养记录/会话事件与 300 篇 notes 审计预算 + 探针有界上限守卫）。
4. **探针脏环境夹具、默认 UX 红线、斜杠命令走查单与劳动纪律收紧**：
   - [session-evidence.mjs](../../../tools/lib/session/session-evidence.mjs) 与 [session-drive.mjs](../../../probes/lib/session-drive.mjs) 提供统一 `DEFAULT_UX_REDLINES`（零审批、零超时、零越界读成功、零连续重试死循环、正常收口）与隔离态默认脏环境夹具（邻居公司盘哨兵 + 合成老会话抽样）；[explore-evidence-probe.mjs](../../../probes/analyze/explore-evidence-probe.mjs) `--drive` 默认挂起该红线包；
   - [probe-kit.mjs](../../../tools/lib/probe/probe-kit.mjs)、[probe-steps.mjs](../../../probes/lib/probe-steps.mjs) 与 [ui-scene.entry.mjs](../../../checks/lanes/ui-scene.entry.mjs) 新增 5 条高频斜杠命令固定走查单（`--slash-check`）；[ask-latency-probe.mjs](../../../probes/analyze/ask-latency-probe.mjs) 补齐 `DEFAULT_MAX_LOGS` 有界扫描上限；全量 `probes/` 与 `tools/dev/` 入口补齐无副作用 `--help` 并由 [cli-entry-smoke.test.mjs](../../../tests/checks/cli-entry-smoke.test.mjs) 守卫；
   - [dev-loop.md](../../../docs/guides/dev-loop.md)、[testing.md](../../../docs/testing.md) 与 [close-out-definition](../../../.agents/skills/close-out-definition/SKILL.md) 固化动手前契约核对与全仓 `git grep` 清单、反向断言 fail-closed、安全围栏默认路径、提审前五项自查、先盲审后归档及收口门禁口径。

## 备选方案

1. **把全量 `coverage:ratchet` 塞回 `pre-push`**：被否。全量 V8 插桩耗时数分钟且打满本机 CPU，会重新诱发维护者频繁 `--no-verify`；只对出站 diff 触碰的源码文件附带 `--coverage.include` 兼顾秒级延迟与零裸奔新模块拦截。
2. **新增独立结构门禁与新探针脚本**：被否。违反 `policy.md §P2` 门禁/探针只降不升棘轮，且行为型/运行时契约（面板交互、工具面解析、CLI 执行）本就属于 `tests/` 进程内 keyless 层或既有探针增强。
3. **继续为每个新 UI bug 手写单点 `example` spec**：被否。违反 `tests/failure-classes.md` 复发棘轮；动态枚举已注册槽位面板与 `role="tab"` 子区的 `generator` 才能自动覆盖未来新增页签与子区。

## 后果

- **买到**：Client UI 共性逃逸、0% 覆盖新模块裸奔、内容承诺与在挂工具脱节、安全围栏默认解析路径退化、CLI 顶层崩溃与无界扫描 OOM、以及 `--drive` 干净空盘盲区全部前移到开发与 `pre-push` 阶段机械拦截。
- **付出**：`pre-push` 在触碰插桩源码时会为对应文件开启 scoped V8 覆盖率（秒级额外开销）；所有 `probes/` 与 `tools/dev/` 新增入口必须支持无副作用 `--help` 否则 `cli-entry-smoke.test.mjs` 报红。
- **显式未覆盖缺口**：真实 Chromium CSS 窄屏几何/对比度溢出仍由 `ui-scene.entry.mjs --audit-layout` 承担；真实多 GB 磁盘 I/O 吞吐与浏览器渲染帧率不在 `scale-budget.spec.ts` 合成基线内；真实模型在脏环境下的自主决策行为仍需人工按需执行 `explore-evidence-probe.mjs --drive --isolated`。

## 验证

- 面板通用契约：`tests/client/company-panel-contract-generator.spec.ts`（移除 `workspace-text.ts` 的 `controller.abort()` 清理会触发延迟响应串盘红灯）。
- 工具面与默认根围栏：`tests/presets/tool-surface-consistency.spec.ts`（向 `content/AGENTS.md` 写入未挂载工具承诺即红）与 `tests/host/fs/workspace-fence.spec.ts`（源码态 `defaultContentDir()` 未回退包根即红）。
- 增量覆盖前移：`tests/tools/coverage-baseline.spec.ts`、`tests/checks/pre-push-surfaces.test.mjs` 与 `checks/pre-push-surfaces.mjs --exec-plan`（新增零覆盖插桩模块触发 `incremental-coverage:new-below-floor` 红灯）。
- 规模基线与探针/CLI 守卫：`tests/repo/budget/scale-budget.spec.ts`（调大 `RECENT_CANDIDATES` 超上限即红）、`tests/session/session-evidence.spec.ts`、`tests/session/probe-steps.spec.ts` 与 `tests/checks/cli-entry-smoke.test.mjs`（破坏脚本顶层语法、忽略 `--help` 或取消 `ask-latency-probe` `--limit` 截断即红）。
- 语义盲审：由独立只读子代理盲审全量 diff 后，首轮提出的斜杠自回显假绿、只读 `tool-fs` 影子键与 `_shared/` 漏扫、`judgeDrive` 相对路径穿越/长参数截断/空记录假绿、以及面板生成器 `session/page` 竞态与只读态缺口均已修复并经复审清零。
- 全仓结构与覆盖率基线：`pnpm verify`、`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm test:checks` 与 `pnpm coverage:ratchet`。
