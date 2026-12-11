---
status: 已结
opened: 2026-12-11
---

# 推敲：开发态实验插件隔离加固、实例账本防串用与发布边界收口

> 立卡：2026-12-11 ｜ 结案：2026-12-11 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审 `1c4bb749-93da-43a5-b934-cea4312b80d4`）— 首轮 1 Blocker（`dev-instance.ts:321-322` `oxlint` `no-unnecessary-type-conversion`）与 2 建议，修复提交 `dd567d02` 后二轮复审清零终判 APPROVE（0 Blocker）
>
> **结论/去向**：note — 已落档 [2026-12-11-dev-experimental-isolation-hardening.md](../../../notes/implemented/process/2026-12-11-dev-experimental-isolation-hardening.md)

**问题与期望结果：** 借鉴兄弟仓 `ai_dsh_assitant` 已结案收口卡 `ai_dsh_assitant/_backlog/_archive/settled_issues/261211-dev-only-experimental-isolation-hardening.md` 对本仓审计后，实锤发现三类工程缺口：① [`tools/dev/window.ts`](../../../tools/dev/window.ts) 与 [`tools/lib/core/dev-instance.ts`](../../../tools/lib/core/dev-instance.ts) 不记录启动参数/overlay/模式/workspace，导致常规观察窗与 `--debug`（含 `captureFetch: true` 明文全量抓包）、`--no-diag`、`--patch`、`--link`、`--workspace` **双向静默串用**；② 缺少以 `vendor/dsh/packages/experimental/*/package.json` 为唯一事实源的动态实验包守卫（63 个实验包中有 21 个不带 `experimental` 前缀），[`packages/company-pack/package.json`](../../../packages/company-pack/package.json) 与根 [`package.json`](../../../package.json) 仍残留 BUG-430 已摘除的 `@deepseek-ai/dsh-tool-session-query`；③ 排障手册、overlay 头注、技能与发布契约存在 4 处口径漂移（含仍引导敲 V6.5 已禁用的 `/export`）。期望：在**零改动 `vendor/dsh/`**、**不突破 `MAX_GATES = 72` 封顶**、**保留 `release.md` 签约的唯一条件实验 peer（`playwright-mcp`）**的前提下，一次性闭环三类缺口。
**当前情况：** 事实核查与借/不借边界已在研究题 [开发态实验插件隔离加固与发布边界](../research/dev-experimental-isolation-borrowing/README.md)（材料：[2026-12-11-borrowing-audit.md](../research/dev-experimental-isolation-borrowing/2026-12-11-borrowing-audit.md)）中定性；相关目标路径的活跃 ADR 已通过 `pnpm notes:for` 核对完毕，无冲突或已否决禁区。
**未决问题：** 无技术未决；仅待用户确认本卡范围并明确授权实施（`待落地 ≠ 授权`）。
**下一步：** 用户确认本卡切片范围并下达实施授权后，按 S1 → S2 → S3 顺序落地，每片补齐红→绿反证与单元测试，收口拉起独立只读子代理盲审（[policy §P5](../../../docs/policy.md)），同步落 Note 并归档本卡与研究题。

## 范围与排除项

### 纳入本卡（3 切片）

1. **S1 · 修复 `window.ts` + `company.ts` + `dev-instance.ts` 实例账本双向串用**
   - 在 [`tools/lib/core/dev-instance.ts`](../../../tools/lib/core/dev-instance.ts) 的 `InstanceRecord` / `buildInstanceRecord` 增加规范化启动配置签名（如 `launchConfig`：`overlays` 规范化绝对路径数组、`debug`、`diag`、`mode: 'tarball' | 'link'`、`workspace`）；
   - `instanceReusable()` 增加可选 `expectedLaunchConfig` 比对与 `overlays` 文件 mtime 校验（任一 overlay 在 `startedAt` 后修改即拒绝复用）；对缺失签名字段的旧账本：若本次请求携带非默认调试/自定义参数（`debug: true`、`diag: false`、自定义 `--patch`、`mode: 'link'`）一律拒绝复用，避免旧实例绕过检查；
   - [`tools/dev/window.ts`](../../../tools/dev/window.ts) 与 [`tools/dev/company.ts`](../../../tools/dev/company.ts) 统一写入并在复用判定前传入当前 `expectedLaunchConfig`，复用被拒时输出明确原因并收旧起新，同时保留「同参普通 `pnpm window --detach` 秒级热复用」快路径；
   - 在 [`tests/tools/dev-instance.spec.ts`](../../../tests/tools/dev-instance.spec.ts) 与 [`tests/checks/dev-instance-and-probe.test.ts`](../../../tests/checks/dev-instance-and-probe.test.ts) 补全双向互补用例（`debug → normal`、`normal → debug`、`diag → no-diag`、`--patch` 变更与 mtime 过期、`--link` vs `tarball`、`workspace` 切换、同参热复用）。
2. **S2 · 动态实验包四口守卫（合入既有门禁，零新增 gate）+ 清理 `dsh-tool-session-query` 残留**
   - 在 `checks/gates/lib/` 新增共享 helper（不占 gate 数）：扫描 `vendor/dsh/packages/experimental/*/package.json` 收集全量实验包名（内置非空守卫防空集假绿），并定义带理由的显式允许集 `ALLOWED_PACK_EXPERIMENTAL_PACKAGES = ['@deepseek-ai/dsh-experimental-browser-use-playwright-mcp']`；
   - **口 1 + 口 2（[`checks/gates/preset-row-deps.ts`](../../../checks/gates/preset-row-deps.ts)）**：对 [`packages/company-pack/cordis.patch.yml`](../../../packages/company-pack/cordis.patch.yml) 的非 `disabled: true` 行以及全部 `packages/company-pack/presets/*/agent.cordis.yml` 的插件行，禁止引用不在允许集内的实验包（允许集内的 `playwright-mcp` 合法放行）；
   - **口 3（[`checks/gates/pack-shape.ts`](../../../checks/gates/pack-shape.ts)）**：禁止 `packages/company-pack/package.json` 的 `dependencies`、`optionalDependencies`、`peerDependencies` 与 `dsh.client.inject` 出现未在允许集内的实验包，并继续强制允许集实验包带 `peerDependenciesMeta[name].optional === true`；
   - **口 4（[`checks/gates/src-layering.ts`](../../../checks/gates/src-layering.ts)）**：复用已有 `importSpecifiers(text)`（覆盖 `from` / `dynamic` / `side-effect` / `require` 并剥注释），禁止 `packages/company-pack/src/**` 导入任何未在允许集内的实验包（含 `${pkg}/...` 子路径）；
   - **清理历史残留**：从 [`packages/company-pack/package.json`](../../../packages/company-pack/package.json)（`peerDependencies` L119）与根 [`package.json`](../../../package.json)（`devDependencies` L80）移除 BUG-430 已摘除的 `@deepseek-ai/dsh-tool-session-query`，核对 [`tests/presets/tool-surface-consistency.spec.ts`](../../../tests/presets/tool-surface-consistency.spec.ts) 与 `pnpm-lock.yaml` 零破坏；
   - 补齐 `tests/checks/` 负例单测与三门红→绿留证（注释同步更新 `负例留证 2026-12-11` 以过 `gate-wiring`）。
3. **S3 · 对齐 4 处排障手册、Overlay 头注、技能与发布契约**
   - [`docs/guides/run-ops.md`](../../../docs/guides/run-ops.md) L65–66：补齐 `pnpm window --detach --debug`、`Client UI Stats` 与 `captureFetch: true` 明文抓包仅限本地开发提示；移除 L66 引导敲已禁用 `/export` 的过时句，改为现行 `pnpm diagnose --session <slug>/<id> --tree` / `$DSH_HOME/sessions/`；
   - [`tools/dev/overlays/debug.overlay.yml`](../../../tools/dev/overlays/debug.overlay.yml) L3：文件头优先推荐 `pnpm window --detach --debug`；
   - [`.agents/skills/web-window-ops/SKILL.md`](../../../.agents/skills/web-window-ops/SKILL.md) L20：补齐 `--debug` 选项说明；
   - [`docs/contracts/release.md`](../../../docs/contracts/release.md) L31 纠偏“六角色 browser 组”为实际 4 角色（`ceo`/`cmo`/`vp-eng`/`vp-sales`），[`docs/guides/dev-product-parity.md`](../../../docs/guides/dev-product-parity.md) L36 顺带登记 `debug.overlay.yml` 同属 dev-only 允许差异（守住各文档 `doc-budget` 留白）。

### 明确排除项

- **不改变 `vendor/dsh/` 一字节**（[policy §P0](../../../docs/policy.md) 最高宪章）。
- **不新增 `checks/gates/*.ts` 文件**：保持 `MAX_GATES = 72`（[policy §P2](../../../docs/policy.md)）。
- **不摘除 `@deepseek-ai/dsh-experimental-browser-use-playwright-mcp` 条件能力**：其存废属独立产品决策，本卡只把它纳入显式白名单并守住 `optional: true`。
- **不照搬兄弟仓 `headless.patch.yml` 扫描或 `/inspector/devtools/cdp` 软耦合探针**：本包无发行 `headless.patch.yml`，实时诊断已有 `@dsh-dev/tab-diag` + `pnpm diagnose --live` + `pluginInventory/list`。

## 已知与未决

- **历史 ADR 与否决边界核对（已实跑 `pnpm notes:for` + 扫 `notes/rejected/`）**：
  - [`notes/implemented/process/2026-12-05-dev-single-instance-and-lock-guard.md`](../../../notes/implemented/process/2026-12-05-dev-single-instance-and-lock-guard.md)（`Owns: tools/lib/core/dev-instance.ts`）：确立单实例账本与 `instanceReusable` 纯判据，S1 在其基础上补齐启动配置签名与 overlay mtime 维度；
  - [`notes/implemented/process/2026-11-28-native-runtime-observability-and-diagnostics.md`](../../../notes/implemented/process/2026-11-28-native-runtime-observability-and-diagnostics.md) 与 [`notes/implemented/testing/2026-12-07-dsh-022-native-testing-and-observability-harvest.md`](../../../notes/implemented/testing/2026-12-07-dsh-022-native-testing-and-observability-harvest.md)：确立 `debug.overlay.yml` 为 dev-only 观测入口并已接入 `client-ui-stats`，本卡与其完全一致；
  - [`notes/implemented/process/2026-12-08-pack-dts-closure-from-exports-entry.md`](../../../notes/implemented/process/2026-12-08-pack-dts-closure-from-exports-entry.md) 与 [`notes/implemented/architecture/2026-12-08-ts-align-phase2-client-css-modules-and-domain-graph.md`](../../../notes/implemented/architecture/2026-12-08-ts-align-phase2-client-css-modules-and-domain-graph.md)：分别约束 `pack-shape.ts` 与 `src-layering.ts`，S2 增量并入不破坏既有判据；
  - `notes/rejected/` 全 5 篇已扫，无冲突禁区。
- **文档字节预算注意**：`docs/guides/run-ops.md`（12518/13184B）与 `docs/contracts/release.md`（14001/14848B）余量充足，但 `S3` 仍应保持文字精炼，严防撞 `doc-budget` 5% headroom 线；且不触碰当前已存在的无关预算红项。

## 方案与取舍

1. **动态扫描 + 显式白名单 vs 静态黑名单**：上游 63 个实验包中有 21 个不含 `experimental` 前缀，手工黑名单必然漏网（`dsh-tool-session-query` 即是现成反例）；改为动态扫描 `vendor/dsh/packages/experimental/*/package.json` 减去显式白名单，未来升 pin 自动覆盖新增实验包。
2. **合入既有 3 门 vs 新建独立门禁**：`checks/gates/` 已顶 `72/72` 封顶，且四口正好分属 `pack-shape`（包 manifest）、`preset-row-deps`（patch/preset 行）与 `src-layering`（源码 import）三个现成 owner；合入既有门禁零增 gate 数、零重复文件遍历。
3. **启动签名比对 vs 仅 `--debug` 跳过复用**：仅对 `--debug` 跳过复用仍会漏掉 `debug → normal`、`diag ↔ no-diag`、`--link ↔ tarball` 与自定义 `--patch` 改写四类串用；统一签名比对一次性封死全部双向串用，同时保持同参二次调用零退化。

## 事实与读者

- **事实（新增/修改）**：① dev 实例账本增加规范化启动配置签名与 overlay mtime 复用判据；② `packages/company-pack/` 实验包发布边界改为「`vendor/dsh/packages/experimental/` 动态集合 − 显式条件白名单」，并移除残留 `@deepseek-ai/dsh-tool-session-query`；③ 4 份排障/发布文档与现行实现对齐。
- **唯一入口**：实例判据 = [`tools/lib/core/dev-instance.ts`](../../../tools/lib/core/dev-instance.ts)；实验包事实源 helper = `checks/gates/lib/`（落地新建单一模块，三门共用）；发布契约 = [`docs/contracts/release.md`](../../../docs/contracts/release.md)。
- **读载体 / 写载体**：写载体 = `window.ts` / `company.ts` 写入 `<DSH_HOME>/tmp/window/last.json` 与 `tmp/dev-instances/*.json`；读载体 = `window.ts`（`instanceReusable`）、`diagnose --live`、`pack-shape` / `preset-row-deps` / `src-layering`。
- **环境坏法**：① `生命周期`（旧格式账本无签名字段 → 需兼容普通复用、拒绝非默认串用）；② `来源`（`vendor/dsh/packages/experimental/` 为空或缺失 → helper 必须 fail-closed 报错，禁空集假绿）；③ `内容`（`doc-budget` 5% headroom 与 `bare-path` / `md-links`）。

## 验收标准

| 切片 | 命令 | 断言 | 红形态（见过红） |
|---|---|---|---|
| **S1 · 实例账本纯判据** | `pnpm test tests/tools/dev-instance.spec.ts` | `debug → normal`、`normal → debug`、`diag → no-diag`、custom `--patch` 变更或 mtime 晚于 `startedAt`、`--link` vs `tarball`、`workspace` 变更均返回 `reusable: false` 并含原因；同参普通启动返回 `reusable: true` | 移除 `expectedLaunchConfig` 或 mtime 比对任一分支 → 对应互补态断言红 |
| **S1 · 窗口集成互补态** | `pnpm test:checks tests/checks/dev-instance-and-probe.test.ts` + 真机 `pnpm window --detach --debug` → `pnpm window --detach` → `pnpm window --detach`（测后 `pnpm window --stop`） | `--debug` 后跑普通 `pnpm window --detach` 拒绝复用并收旧起新；二次普通调用命中「复用已在跑的窗口」秒返 | 还原 `window.ts` 不传 `expectedLaunchConfig` → 集成单测红且普通启动复用 `--debug` 实例 |
| **S2 · 实验包动态四口守卫** | `pnpm test:checks` + `pnpm verify --only pack-shape --only preset-row-deps --only src-layering --only gate-wiring` | 动态收集覆盖非前缀包（含 `dsh-cua`/`dsh-tool-ralph`/`dsh-tool-session-query`）且空目录报红；`cordis.patch.yml`、`presets/*/agent.cordis.yml`、`package.json`（含 `peerDependencies`/`optionalDependencies`/`dsh.client.inject`）、`src/**`（含静态/子路径/`import()`/`require()`）拦截全部未白名单实验包；允许集 `playwright-mcp` 合法放行且强制 `optional: true`；`gate-wiring` 保持 `72/72` | 分别向四口临时注入非白名单实验包（如 `@deepseek-ai/dsh-cua` 或保留 `@deepseek-ai/dsh-tool-session-query`）→ 对应门禁报红，还原即绿；删去 `package.json` 残留 `@deepseek-ai/dsh-tool-session-query` 后 `preset-row-deps` 与 `tests/presets/` 全绿 |
| **S3 · 文档与全仓底线** | `pnpm verify --only md-links --only bare-path --only doc-budget --only backlog-liveness --only dev-product-parity --only vendor-clean --only vendor-pin` + `pnpm typecheck && pnpm lint && pnpm dup` | 4 处文档漂移清零（无引导 `/export`、含 `window --debug`、`release.md` 角色数准确）；零 `vendor/dsh/` 改动；`typecheck`/`lint`/`dup` 零错 | `run-ops.md` 留 `/export` 或 `doc-budget` 越线 → 检查红 |

## 关闭条件

- S1–S3 全部系统面交付落地、上述验收标准逐条实跑绿灯并完成负例红→绿反证；
- 独立只读子代理完成 P5 盲审（0 Blocker）并记入状态行 `审查：agent（独立盲审）— …`；
- 同步在 `notes/implemented/process/` 落档 Note（带 `Owns`/`Pin` 并入链活文档）并回填 `## 落地证据

- **提交链**：S1 `9d61d023` · S2 `9996b153` · S3 `cb010b4a` · 盲审修复 `dd567d02`（`vendor/dsh/` 零字节改动，`MAX_GATES = 72` 保持 `72/72`）。
- **核心改动面**：
  - S1：[`tools/lib/core/dev-instance.ts`](../../../tools/lib/core/dev-instance.ts)、[`tools/dev/window.ts`](../../../tools/dev/window.ts)、[`tools/dev/company.ts`](../../../tools/dev/company.ts)、[`tests/tools/dev-instance.spec.ts`](../../../tests/tools/dev-instance.spec.ts)、[`tests/checks/dev-instance-and-probe.test.ts`](../../../tests/checks/dev-instance-and-probe.test.ts)
  - S2：[`checks/gates/lib/experimental-packages.ts`](../../../checks/gates/lib/experimental-packages.ts)、[`checks/gates/preset-row-deps.ts`](../../../checks/gates/preset-row-deps.ts)、[`checks/gates/pack-shape.ts`](../../../checks/gates/pack-shape.ts)、[`checks/gates/src-layering.ts`](../../../checks/gates/src-layering.ts)、[`packages/company-pack/package.json`](../../../packages/company-pack/package.json)、[`package.json`](../../../package.json)、[`pnpm-lock.yaml`](../../../pnpm-lock.yaml)、[`tests/checks/gates-negative.test.ts`](../../../tests/checks/gates-negative.test.ts)
  - S3：[`docs/guides/run-ops.md`](../../../docs/guides/run-ops.md)、[`tools/dev/overlays/debug.overlay.yml`](../../../tools/dev/overlays/debug.overlay.yml)、[`.agents/skills/web-window-ops/SKILL.md`](../../../.agents/skills/web-window-ops/SKILL.md)、[`docs/contracts/release.md`](../../../docs/contracts/release.md)、[`docs/guides/dev-product-parity.md`](../../../docs/guides/dev-product-parity.md)、[`notes/implemented/process/2026-12-11-dev-experimental-isolation-hardening.md`](../../../notes/implemented/process/2026-12-11-dev-experimental-isolation-hardening.md)
- **实跑验证结果（Node v24.23.0）**：
  - `pnpm test tests/tools/dev-instance.spec.ts`：1 file, 9/9 passed（`dev-instance.ts` 覆盖率 98.65% / 80.86%）；
  - `pnpm test:checks`：20/20 files, 195/195 passed（含 S1 窗口集成互补与 S2 四口及空语料负控）；
  - 真机互补三段：`pnpm window --detach --debug`（pid 15187, `debug=true`, roster 11/11, 真页面 2 页签 console 0）→ `pnpm window --detach`（输出 `不复用已有窗口`，停旧重起 pid 16207, `debug=false`, roster 11/11）→ `pnpm window --detach`（`复用已在跑的窗口` pid 16207 秒返）→ `pnpm window --stop` + `pnpm diagnose --live --no-fetch --json`（`ledger=null orphans=0 holders=0`）；
  - `pnpm exec tsx checks/lanes/preset.entry.ts`：ALL PASS（11/11 preset 全挂载、0 broken、`tool-session-query` 不在组合）；`pnpm smoke:fast` 4/4 PASS；
  - `pnpm typecheck` 0 error；`oxlint-check` 对本卡改动面 0 error；`pnpm dup` 0 clones；受影响 `doc-budget`（`run-ops` `12406/13184B`、`release` `14095/14848B`、`dev-product-parity` `4295/4608B`）、`gate-wiring ×72/72`、`pack-shape` / `preset-row-deps` / `src-layering` / `md-links` / `bare-path` / `backlog-liveness` / `notes-format` / `notes-tree` / `vendor-pin` 全绿（全量 `verify`/`lint`/`test` 中早于 `6e503a21` 已存在的无关基线红项未越界改动）。
