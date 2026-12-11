---
topic: 开发态实验插件隔离加固与发布边界（借鉴审计）
intent: 对照兄弟仓 ai_dsh_assitant 的开发态实验包隔离加固方案，核实本仓代码、门禁、实例账本与排障文档的真实状态，给出借与不借的明确工程裁决
---

# 兄弟仓「开发态实验插件隔离加固」借鉴审计

> 参照来源：同系 DSH 插件仓 `ai_dsh_assitant` 已结案收口卡 `ai_dsh_assitant/_backlog/_archive/settled_issues/261211-dev-only-experimental-isolation-hardening.md` 及其研究底座 `ai_dsh_assitant/_backlog/_archive/research/261211-dev-only-experimental-plugins/261211-dev-only-experimental-plugins.md`（日期均为 2026-12-11）。
> 本仓核查基线：`ai_dsh_company` 当前工作树，`vendor/dsh` 钉位 `dsh-v0.2.2-rc.5`（`9c2670d3bc`），检查时间 2026-12-11。

---

## 0. 一句话结论

**有必要借鉴，且已直接帮我们抓出本仓 1 个双向串用真 Bug、1 个已退役实验包依赖残留、以及 4 处真实文档漂移；但必须按本仓契约改造，不能整套照搬。**

| 维度 | 兄弟仓做了什么 | 本仓实测现状 | 借鉴判定 |
|---|---|---|---|
| **① Dev 实例账本与 `--debug` 串用** | `start.sh` + `instance.ts` 记录 `dshArgs`/`debug`，阻止普通启动复用 `--debug` 实例并校验 `--patch` mtime | **更严重**：[`window.ts`](../../../../tools/dev/window.ts) 与 [`dev-instance.ts`](../../../../tools/lib/core/dev-instance.ts) 不记录任何启动参数，普通窗与 `--debug`/`--no-diag`/`--patch`/`--link`/`--workspace` **双向静默串用** | **强推荐借鉴（P1 缺陷）** |
| **② 动态扫描 `vendor/dsh/packages/experimental/` 四口封堵** | 动态读上游目录作为唯一事实源，封堵 `cordis.patch.yml` / `headless.patch.yml` / `package.json`（含 `peerDependencies`）/ `src/**` 全部四口，零实验包 | 上游 63 个实验包中 21 个无 `experimental` 前缀；本仓缺动态封堵，**已实锤残留** BUG-430 摘除的 `@deepseek-ai/dsh-tool-session-query`；但本仓契约**有意保留** 1 个可选实验 peer（`playwright-mcp`），且 `checks/gates/` 已顶 `72/72` 封顶 | **推荐改造借鉴**（动态事实源 + 显式白名单 + 合入既有门禁，不破 72 封顶 + 清掉残留） |
| **③ 排障手册 / overlay 头注 / skill / Note 对齐** | 纠偏 `run-ops.md`（含已禁用的 `/export`）、`dev-loop.md`、`debug.overlay.yml` 与历史 Note | **命中同类漂移**：[`run-ops.md`](../../../../docs/guides/run-ops.md) L66 仍写已禁用的 `/export`、L65 缺 `window --debug` 与 `client-ui-stats`；[`debug.overlay.yml`](../../../../tools/dev/overlays/debug.overlay.yml) 头注与 [`web-window-ops`](../../../../.agents/skills/web-window-ops/SKILL.md) 漏 `--debug`；[`release.md`](../../../../docs/contracts/release.md) L31 写“六角色 browser 组”实为 4 角色 | **推荐顺手收口** |
| **④ `headless.patch.yml` / 一刀切零实验包 / Inspector CDP 探针** | 扫描发行 `headless.patch.yml`、绝对零实验包、自研 `dev:probe` 读 `/inspector/devtools/cdp` | 本包无发行 `headless.patch.yml`；有合法条件实验 peer；已有 `@dsh-dev/tab-diag` + `pnpm diagnose --live` + `pluginInventory/list` | **明确不照搬** |

---

## 1. 维度一：Dev 实例账本串用（强推荐借鉴 · 本仓坑更宽）

### 1.1 事实核查

1. **当前启动参数面**（[`tools/dev/window.ts`](../../../../tools/dev/window.ts) L109–138）：
   - `--debug` 叠加 [`tools/dev/overlays/debug.overlay.yml`](../../../../tools/dev/overlays/debug.overlay.yml)（启用 `ui-trajectory` + `@deepseek-ai/dsh-experimental-inspector` 且 **`captureFetch: true`** + `session-inspector` + `client-ui-stats`）；
   - 默认叠加 `--diag`（[`tools/dev/overlays/dev-diag.overlay.yml`](../../../../tools/dev/overlays/dev-diag.overlay.yml)），`--no-diag` 可关闭；
   - 支持透传 `--patch <overlay.yml>`、`--link`、`--workspace <dir>`、`--port <n>` 给 [`tools/dev/company.ts`](../../../../tools/dev/company.ts)。
2. **当前账本与复用判定**（[`tools/lib/core/dev-instance.ts`](../../../../tools/lib/core/dev-instance.ts) L243–287, L321–363；[`tools/dev/window.ts`](../../../../tools/dev/window.ts) L239–256, L491–502）：
   - `InstanceRecord` 只存 `schema`、`repoRoot`、`pluginName`、`profile`、`home`、`port`、`url`、`pid`、`startedAt`（`window.ts` 另加 `dshPid`）——**完全不记录任何 overlay、debug/diag 开关、安装模式或 workspace**；
   - `instanceReusable()` 只检查 `profile`、`home`、`url`、`pidAliveFn`、`startedAt` 与可选的 `newestArtifactMtimeMs`；
   - `window.ts` L240–255 在 `!restartMode` 下直接走 `instanceReusable()`，命中即打印 `window: 复用已在跑的窗口` 并 `exit 0`（甚至连 `--debug` 都不跳过复用！）。
3. **安全与行为后果（实锤双向串用）**：
   - **高风险方向（调试态污染常规态）**：先跑 `pnpm window --detach --debug`，之后再跑普通 `pnpm window --detach`（例如准备给用户呈现干净观察窗），`window.ts` 会静默复用挂着 `experimental-inspector`（`captureFetch: true` 明文全量抓包，含 `Authorization` 请求头）和 `ui-trajectory` 的调试窗口。
   - **反向失效（常规态吃掉调试态）**：先跑普通 `pnpm window --detach`，遇到问题想加开排查跑 `pnpm window --detach --debug`（或 `--no-diag` / `--patch custom.yml` / `--link` / `--workspace <other>`），因为没加 `--restart`，`window.ts` 也会直接复用旧的普通窗口，调用方以为已经挂上 Inspector 或切换了 workspace，实际上什么都没变。
   - **顺带观察**：`window.ts` L244–249 调用 `instanceReusable()` 时未传入 `newestArtifactMtimeMs`（也不检查 `--patch` 指定的 overlay 文件 mtime），修改 overlay 后同样会被静默复用。

### 1.2 本仓改造要点

- 在 [`dev-instance.ts`](../../../../tools/lib/core/dev-instance.ts) 的 `InstanceRecord` / `buildInstanceRecord` 新增可选启动配置签名字段（例如规范化后的 `launchConfig`: `{ overlays: string[]; debug: boolean; diag: boolean; mode: 'tarball' | 'link'; workspace?: string }` 或有序 `dshArgs`），保持对旧账本缺省字段的向后兼容策略（注意：若旧账本缺失签名而本次显式要求 `--debug` / `--no-diag` / 自定义 `--patch` / `--link`，应视为不匹配而拒绝复用，只对“旧账本缺省 ↔ 本次默认启动”按需兼容或统一要求重建）；
- `instanceReusable()` 新增可选 `expectedLaunchConfig` 与 overlay 文件 mtime 校验（任何 `--patch` 文件 `mtimeMs > startedMs` 即失效重起）；
- [`window.ts`](../../../../tools/dev/window.ts) 与 [`company.ts`](../../../../tools/dev/company.ts) 写入账本时落盘同一套规范化签名；复用被拒时打印清晰原因（如 `overlay/debug 配置变更`），收掉旧窗并起新窗，同时保留“同参普通 `pnpm window --detach` 二次调用秒级复用”快路径；
- 复用并扩充 [`tests/tools/dev-instance.spec.ts`](../../../../tests/tools/dev-instance.spec.ts) 与 [`tests/checks/dev-instance-and-probe.test.ts`](../../../../tests/checks/dev-instance-and-probe.test.ts) 做全向互补态单测（`debug → normal`、`normal → debug`、`diag → no-diag`、custom `--patch` mtime 变更、`normal → normal` 热复用）。

---

## 2. 维度二：动态实验包封堵与发布边界（推荐改造借鉴 · 已抓出真实残留）

### 2.1 事实核查（实跑扫描 `vendor/dsh/packages/experimental/`）

对本仓钉住的 `vendor/dsh/packages/experimental/`（`dsh-v0.2.2-rc.5`）做全量目录枚举与 `packages/company-pack/` 全树交叉扫描，得到以下实测底数：

1. **上游实验包真相源**：
   - `vendor/dsh/packages/experimental/` 下含 `package.json` 的实验包共 **63 个**；
   - 其中 **21 个包名不带 `experimental` 前缀**（例如 `@deepseek-ai/dsh-cua`、`@deepseek-ai/dsh-cua-bundle`、`@deepseek-ai/dsh-action-cards`、`@deepseek-ai/dsh-tool-ralph`、`@deepseek-ai/dsh-tool-session-query`、`@deepseek-ai/dsh-terminal-panel`、`@deepseek-ai/dsh-tool-terminal`、`@deepseek-ai/dsh-webhook`、`@deepseek-ai/dsh-hook-protocol` 等）。因此只靠名字前缀正则（`/dsh-experimental-/`）会漏掉三分之一实验包。
   - 注：`vendor/dsh/packages/experimental/agent-team/` 目录仅剩构建遗留 `lib/` 与 `node_modules/`、无 `package.json`（`agent-team` 系列已于 0.2.2 毕业至官方核心包，不受扫描误伤）。
2. **`packages/company-pack/` 当前命中结果（全树排除 `lib/` 与 `node_modules/`）**：
   - **命中 A（合法、契约登记）**：`@deepseek-ai/dsh-experimental-browser-use-playwright-mcp`
     - 出现在 [`packages/company-pack/package.json`](../../../../packages/company-pack/package.json)（`peerDependencies` L98 + `peerDependenciesMeta.optional: true` L135）与 4 个角色预设（`ceo`、`cmo`、`vp-eng`、`vp-sales` 的 `agent.cordis.yml` L149/156，带 `DSH_COMPANY_BROWSER` + `createRequire().resolve` 条件降级）；
     - 合法性由 [`docs/contracts/release.md`](../../../../docs/contracts/release.md) L30–32 与 [`checks/gates/pack-shape.ts`](../../../../checks/gates/pack-shape.ts) L311–315 显式背书。
   - **命中 B（实锤历史残留！）**：`@deepseek-ai/dsh-tool-session-query`
     - 它位于 `vendor/dsh/packages/experimental/tool-session-query/`，属于**无 `experimental` 前缀的实验包**；
     - [`packages/company-pack/cordis.patch.yml`](../../../../packages/company-pack/cordis.patch.yml) L143–153 与 [`checks/lanes/preset.entry.ts`](../../../../checks/lanes/preset.entry.ts) L363–369 早在 2026-12-01（BUG-430）就已摘除会话检索组并断言不可再挂载；
     - 但 [`packages/company-pack/package.json`](../../../../packages/company-pack/package.json) L119（`peerDependencies`）与根 [`package.json`](../../../../package.json) L80（`devDependencies`）仍留着它的声明！
     - 原因正是 [`checks/gates/preset-row-deps.ts`](../../../../checks/gates/preset-row-deps.ts) 只查“组合/源码用到的必须在 `peerDependencies` 里声明”，从不反查“未获批的实验包是否混进了 `peerDependencies`”。（[`tests/presets/tool-surface-consistency.spec.ts`](../../../../tests/presets/tool-surface-consistency.spec.ts) L42 的映射表属于静态词典防 prose 幻觉，不依赖安装该包。）
   - **`packages/company-pack/src/**` 与 `cordis.patch.yml`**：目前均 0 命中实验包（洁净，但缺机械守卫防回归）。
3. **本仓独有机制确认**：
   - [`vendor/dsh/apps/cli/package.json`](../../../../vendor/dsh/apps/cli/package.json) L49 已声明 `@deepseek-ai/dsh-experimental-inspector-profile`，因此本仓 [`tools/dev/overlays/debug.overlay.yml`](../../../../tools/dev/overlays/debug.overlay.yml) 的三件套（`experimental-inspector`、`session-inspector`、`client-ui-stats`）同样依托 `dsh-app-boot` BFS 传递解析加载，无需也不应出现在 `packages/company-pack/package.json`。

### 2.2 四口封堵对照与门禁落点（严守 72 门禁封顶！）

> **关键治理约束**：按 [`docs/policy.md`](../../../../docs/policy.md) §P2，`checks/gates/` 上限为 **72**；实测当前 `checks/gates/*.ts` 恰好 **72 个文件**。因此**严禁新建第 73 个门禁文件**，必须合入既有 owner 门禁。

| 泄漏口 | 本仓现状盲区 | 建议合入的既有门禁 | 改造规则 |
|---|---|---|---|
| **唯一事实源** | 无共享动态收集函数 | 新增 helper 至 `checks/gates/lib/`（不占 gate 数） | 扫描 `vendor/dsh/packages/experimental/*/package.json` 的 `name`，并断言非空（防空集假绿）；导出显式允许集 `ALLOWED_PACK_EXPERIMENTAL_PACKAGES = ['@deepseek-ai/dsh-experimental-browser-use-playwright-mcp']`（每项必须附理由与 `peerDependenciesMeta.optional: true` 约束） |
| **口 1：`cordis.patch.yml`** | 仅靠人审与 `preset.entry.ts` 单点查 `tool-session-query` | [`checks/gates/preset-row-deps.ts`](../../../../checks/gates/preset-row-deps.ts)（已在解析 `flattenCordisRows(patchOps)`） | 遍历全部行（含未 disabled 的 insert/replace 行；注：若仅 `disabled: true` 屏蔽上游自带项需区分，避免误伤），禁止引用不在允许集内的实验包 |
| **口 2：`presets/*/agent.cordis.yml`** | 仅 `presets.spec.ts` L377 硬编码禁 1 个旧包名 `dsh-experimental-schedule-bundle` | [`checks/gates/preset-row-deps.ts`](../../../../checks/gates/preset-row-deps.ts)（已在扫全部 preset 的 `agent.cordis.yml`） | 改用 YAML 解析或覆盖全部行 `name`，禁止任何 preset 引用未在允许集内的实验包（允许集内的 `playwright-mcp` 合法放行） |
| **口 3：`packages/company-pack/package.json`** | `pack-shape.ts` 仅禁 `dependencies` 非空，未拦 `peerDependencies` / `optionalDependencies` 中的未获批实验包 | [`checks/gates/pack-shape.ts`](../../../../checks/gates/pack-shape.ts) | 检查 `dependencies`、`optionalDependencies`、`peerDependencies`（以及 `dsh.client.inject`），任何不在允许集内的实验包即红；同时强制允许集内的实验包必须带 `peerDependenciesMeta[name].optional === true`；顺手清掉残留的 `@deepseek-ai/dsh-tool-session-query` |
| **口 4：`packages/company-pack/src/**`** | `src-layering.ts` 只查相对层与 `node:`；`preset-row-deps.ts` L101 正则漏 `import()`/`require()`/`export from` | [`checks/gates/src-layering.ts`](../../../../checks/gates/src-layering.ts)（已调用 `importSpecifiers(text)`，含 `from`/`dynamic`/`side-effect`/`require` 且去注释） | 对每个非相对说明符提取包名（覆盖子路径 `${pkg}/...`），禁止导入任何未在允许集内的实验包（`tools/`、`probes/`、`tests/` 不受限） |

---

## 3. 维度三：排障手册、Overlay 与契约文档漂移审计（推荐顺手收口）

对照兄弟仓 S4 巡检本仓，同样命中 **4 处实锤口径漂移**：

1. **[`docs/guides/run-ops.md`](../../../../docs/guides/run-ops.md) L65–66**：
   - L65 仅写 `开发态附 --patch tools/dev/overlays/debug.overlay.yml（或开 Developer Tools）`，未提供本仓早已支持的一键入口 `pnpm window --detach --debug`，未补齐 2026-12-07 已接入的 `Client UI Stats`，也未明示 `captureFetch: true` 为全明文零脱敏抓包、仅限本地开发态；
   - L66 写 `Lead 敲 /export 打包带走` —— 但 [`packages/company-pack/cordis.patch.yml`](../../../../packages/company-pack/cordis.patch.yml) L66–68 已在 2026-12-06（V6.5 Slice 1）**整行禁用了 `session-log-download`（`/export`）**！应改为现行事实（离线用 `pnpm diagnose --session <slug>/<id> --tree` 或读 `$DSH_HOME/sessions/`，不引导用户敲已禁用的 `/export`）。
2. **[`tools/dev/overlays/debug.overlay.yml`](../../../../tools/dev/overlays/debug.overlay.yml) L3**：
   - 文件头用法仅写 `pnpm company --no-open --patch tools/dev/overlays/debug.overlay.yml`，应优先推荐 `pnpm window --detach --debug`（并保留 `pnpm company --patch` 与 `--dump-config` 说明）。
3. **[`.agents/skills/web-window-ops/SKILL.md`](../../../../.agents/skills/web-window-ops/SKILL.md) L20**：
   - 已列 `--restart` / `--fresh` / `--link` / `--no-probe` / `--no-diag`，唯独漏了 [`window.ts`](../../../../tools/dev/window.ts) L85 已实现的 `--debug`。
4. **[`docs/contracts/release.md`](../../../../docs/contracts/release.md) L31 & [`docs/guides/dev-product-parity.md`](../../../../docs/guides/dev-product-parity.md) L36**：
   - `release.md` L31 写“六角色 preset 的 browser 组”，实测仅 4 个角色（`ceo`、`cmo`、`vp-eng`、`vp-sales`；`coo`/`cfo` 无 browser 组）声明了 `browser-use`，顺手纠偏；
   - `dev-product-parity.md` §允许差异 已登记 `dev 黑匣子`（`dev-diag.overlay.yml`），可顺带把 `debug.overlay.yml`（`pnpm window --debug`）并入同栏说明，明确两份 dev-only overlay 都不进 tarball。

---

## 4. 明确不照搬的边界（防过度工程与契约冲突）

1. **不照搬“一刀切绝对零实验包”**：`@deepseek-ai/dsh-experimental-browser-use-playwright-mcp` 是 `release.md` 明文签约的条件可选能力（`optional: true` + `createRequire` 探测 + `DSH_COMPANY_BROWSER` 开关）。是否彻底摘除属于产品能力决策，不属于本次工程隔离加固范围。
2. **不照搬 `headless.patch.yml` 扫描**：本仓发行包没有 `headless.patch.yml`（[`tools/dev/overlays/company.overlay.yml`](../../../../tools/dev/overlays/company.overlay.yml) 住 `tools/dev/overlays/`，不随包分发）。
3. **不照搬新建独立门禁模块**：严格遵守 [`docs/policy.md`](../../../../docs/policy.md) §P2 的 72 封顶棘轮，全部并入既有门禁（`pack-shape`、`preset-row-deps`、`src-layering`）与共享 `checks/gates/lib/` helper。
4. **不照搬 `dsh-smart-assistant` 对 `/inspector/devtools/cdp` 的软耦合探针**：本仓已有 `pnpm diagnose --live` + `@dsh-dev/tab-diag` + `pluginInventory/list` 组合，无需额外耦合实验包内部 CDP 协议。
5. **不触碰 `vendor/dsh/` 一字节**：严守 [`docs/policy.md`](../../../../docs/policy.md) §P0 最高宪章。

---

## 5. 若用户拍板落地，建议的最小切片方案（仅提案，未开工）

如果决定推进，建议合为 **1 张精炼 Task 问题卡、3 个小切片**（预估不含新建 gate 文件，零运行时行为副作用）：

- **切片 S1（修复 `window.ts` + `dev-instance.ts` 双向串用 Bug）**：
  - `buildInstanceRecord` / `instanceReusable` 增加启动配置签名与 overlay mtime 校验；
  - `window.ts` / `company.ts` 接入，补齐双向互补单测与实机验证（`--debug` → 普通 → 二次普通热复用，以及普通 → `--debug`）。
- **切片 S2（动态实验包四口守卫 + 清理残留）**：
  - `checks/gates/lib/` 新增动态收集 `vendor/dsh/packages/experimental/*/package.json`（含非空守卫）+ 显式白名单 `ALLOWED_PACK_EXPERIMENTAL_PACKAGES`；
  - 合入 `pack-shape.ts`、`preset-row-deps.ts`、`src-layering.ts`，配红→绿负例单测；
  - 从 `packages/company-pack/package.json` 与根 `package.json` 移除已退役残留 `@deepseek-ai/dsh-tool-session-query`（并核对 `pnpm-lock.yaml` / `preset-row-deps` / `tests/presets/` 零回归）。
- **切片 S3（4 处文档与头注对齐）**：
  - 同步纠偏 `docs/guides/run-ops.md`、`tools/dev/overlays/debug.overlay.yml`、`.agents/skills/web-window-ops/SKILL.md`、`docs/contracts/release.md`（及 `docs/guides/dev-product-parity.md`）。

> 留痕预判：S1+S2 属于已有模式（单实例守卫 + 发行包边界）的加固，原则上可不重复建新 Note（走 `去向: implementation`），或仅在 S2 引入“显式实验包白名单不变量”确有跨代反事实价值时再按三问评估。
