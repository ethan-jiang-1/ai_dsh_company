---
status: 待落地
opened: 2026-12-06
---

# 推敲：DSH 0.2.2 迁移 Slice 4 — Replay 快照重录、升 Pin 人审证据、0.12.0 发布验收与合流收口

> 立卡：2026-12-06 ｜ 状态：待落地 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：否
>
> **结论/去向**：note — 交付同变更落 `notes/implemented/process/` 实施 Note（计划文件名 `2026-12-06-dsh-022-pin-graduation-and-release.md`，补齐三边并改活链；伴生人审证据落 `notes/archived/process/`）

**问题与期望结果：** Slice 1–3 完成底座、Host 委派合流与 Client 数据面/UI 迁移后，仍需完成收口闭环才能合法提交 `vendor/dsh` 指针并发布 `0.2.2` 版 `dsh-company-pack`（`0.12.0`）：① `tools/` 与 `checks/` 中的评测驱动、轨迹判官、会话诊断与工具审计仍引用 `spawn_teammate`/`parentAgent`/`schedule_update`；② 5 组 `snapshots/replay/` 预期提示词与工具 schema 须按 `0.2.2`（`fs-observation-policy`、`exit_plan_mode` 默认隐藏、`schedule_*`、`tool-agent-team` 条件化、`<system-reminder>`）重录审核，同时核验 `replay-logic.mjs` 跨机归一；③ 按 [docs/contracts/release.md](../../docs/contracts/release.md) §升 pin 程序 补齐 4 项人审证据 JSON、同步四处簿记（`pin.mjs` / `AGENTS.md` / `compat-tags.json` / `vendor/dsh`）与 4 处 `engines.dsh` 窗口（`>=0.2.2-rc.5 <0.3.0`）；④ 跑通全量 `pnpm verify`（72/72）、`pnpm test`、`pnpm release:verify`、真全局 `0.2.2-rc.5` 下的 `channel-matrix-smoke --channel all` 以及观察窗真模型 1 场 CEO 组队验收，最终原子提交并合并回 `master`。
**当前情况：** 前置研究 [dsh-0-2-2-upgrade-assessment](../research/dsh-0-2-2-upgrade-assessment/README.md) 已盘点全量受影响文件与升 pin 合同要求；本机全局 `dsh` 已升级至 `0.2.2-rc.5`，可直接执行真实全局通道冒烟。前置依赖 = [Slice 1（已结）](../_archive/settled_issues/2026-12-06-dsh-022-slice1-toolchain-build-and-green-baseline.md)、[Slice 2（已结）](../_archive/settled_issues/2026-12-06-dsh-022-slice2-delegation-unification-and-host-semantics.md)、[Slice 3（已结）](../_archive/settled_issues/2026-12-06-dsh-022-slice3-client-subagent-catalog-and-ui-shelf.md)。
**未决问题：** 届时需用户在收口前审核人审证据 JSON、5 组 replay diff、并在观察窗验收 1 场真实 CEO 组队动议，随后授权带 `DSH_ALLOW_VENDOR_PIN_BUMP=1` 原子提交并合入 `master`。
**下一步：** 待 Slice 1–3 全部落地绿灯后按本卡验收标准收口。

---

## 范围与排除项

### 纳入本卡（Slice 4 · 工具/快照收口、人审证据与 0.12.0 发布闭环）

1. **评测、诊断与驱动工具迁新语义（`tools/`、`checks/`）**：
   - [tools/drivers/sdk-eval-preset-bridge.mjs](../../tools/drivers/sdk-eval-preset-bridge.mjs)：移除已删 `options.parentAgent` 判断，改用 `ctx.subagents` / `session.header.origin !== 'subagent'`；
   - [tools/drivers/sdk-eval-driver.mjs](../../tools/drivers/sdk-eval-driver.mjs)、[tools/lib/session/session-diagnose.mjs](../../tools/lib/session/session-diagnose.mjs)（L641 补读 `subagent/catalog` v3 `data.name`）、[tools/lib/session/tool-usage-audit.mjs](../../tools/lib/session/tool-usage-audit.mjs)（L30–37 补 `schedule_view`/`schedule_edit`，历史旧名仅留注释）、[tools/lib/eval/behavior-eval-corpus.mjs](../../tools/lib/eval/behavior-eval-corpus.mjs)：同步 `0.2.2` 统一具名子代理、新 `send_message({ agent })` 与 `schedule_{create,list,view,edit}`（注：`motion-trajectory-oracle.mjs` 已在 Slice 2 提前更新）；
   - 评估 [tools/repo/sync-dsh.mjs](../../tools/repo/sync-dsh.mjs)：评估是否补齐清晰的破坏性跨 minor 升 pin 指引/分阶段核验提示，保持 P0 守卫零放松。
2. **5 组 `snapshots/replay/` 重录与 `replay-logic.mjs` 核验**：
   - 检查 [checks/lib/replay-logic.mjs](../../checks/lib/replay-logic.mjs)（L120）与 [checks/lanes/replay.e2e.mjs](../../checks/lanes/replay.e2e.mjs)（L509）对 `subagent/catalog` v3 在场折算与 `<system-reminder>` 包裹的兼容性；
   - 重跑并逐项人工审核 5 组 runnable replay 场景（`company-cfo-signoff-surface`、`company-handbook-smoke`、`company-support-isolation`、`company-vp-eng-prd-gate`、`foundation-workspace`）的 `session.v4.jsonl`、`system-prompt.expected.md`（核对 `ui:deliverable-file-references` 与 `skill-office` 零泄漏）与 `tool-schemas.expected.json`。
3. **升 Pin 合同四件套与 `0.12.0` 发版准备（全量 10 处 `engines.dsh` + 62 条 `peerDependencies` 对齐）**：
   - 生成并经人审提交 `notes/archived/process/<YYYY-MM-DD>-pin-review-<tag>.json`（严格满足 `tools/lib/release/pin-transaction.mjs` `assertProcessReview` 必填字段：`fromSha`/`toSha`/`reviewedBy`/`reviewedAt`/`processContractReview`，完整覆盖 [release.md](../../docs/contracts/release.md) §升 pin 程序 四项）并入 `notes/archived/manifest.json` 封存；
   - 同步四处簿记：`tools/lib/core/pin.mjs`、`AGENTS.md`、`tools/lib/core/compat-tags.json` 与 `vendor/dsh` gitlink；
   - `packages/company-pack/package.json` 升次版本 `0.12.0`（走 `release --bump minor` 自动联动 `market-index.staged.json`）、`engines.dsh` 推进至 `>=0.2.2-rc.5 <0.3.0`、62 条 `peerDependencies` 同步对齐 `^0.2.2-rc.5`；同步全量版本窗口与 pin 声明文件：`README.md`、`packages/company-pack/README.md`（L8/L42/L43，含 `pin-currency` 扫描）、`packages/company-pack/README.shipped.md`、`tools/lib/release/install-manual.mjs`（L30/L55）、`tools/lib/release/shipped-shape.mjs`（L486，同步 `tests/repo/release/shipped-shape.spec.ts:113` 与 `tests/support/content-worlds.mjs:202`）、`tests/repo/pack/pack-engines.spec.ts`（L18）、`tests/checks/gates-negative.test.mjs`（L554）、`CHANGELOG.md`、`docs/contracts/release.md` 与 `docs/guides/run-ops.md`（补 `0.2.2-rc.4` `web_search` 自定义网关路由提示）；运行 `pnpm gen:catalog -- --write` 与 `pnpm release:prepare` 重导 `_dist/`。
4. **全套发布冒烟与观察窗真模型验收**：
   - 跑通 `pnpm verify`（72/72 全绿）、`pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm smoke:all`、`pnpm release:verify`（含 `release-smoke` 与 `company-entry-smoke`）、以及基于本机全局 `0.2.2-rc.5` 的 `node checks/lanes/channel-matrix.entry.mjs --channel all`；
   - 观察窗启动真模型跑 1 场 CEO 跨职能组队动议，验证新 `wait_agent` + 显式 `send_message({ agent })` 流畅闭环、无死等；
   - 经人审确认后以 `DSH_ALLOW_VENDOR_PIN_BUMP=1` 原子提交并合流 `master`，随末张活跃消费者整目录归档研究题 [dsh-0-2-2-upgrade-assessment](../research/dsh-0-2-2-upgrade-assessment/README.md)。

### 明确排除项

- **严禁改动 `vendor/dsh/` 内部受控文件一字节**（[policy §P0](../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）；
- 不在本卡替用户执行公网 `npm publish`（仍归人工 handoff，见 [publish-handoff.md](../../docs/guides/publish-handoff.md)）。

---

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - 所属域合同：[release.md](../../docs/contracts/release.md)、[testing.md](../../docs/testing.md)、[policy.md](../../docs/policy.md)；
  - `notes/rejected/` 全目录（5 篇）：无冲突禁区；
  - 历史升 pin 范例与纪律：遵循 [policy.md §P0](../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh) 与 [pre-commit](../../.githooks/pre-commit) 四方对齐校验。

---

## 方案与取舍

- **把 `vendor/dsh` 指针提交集中到 Slice 4 原子收口**：避免在 `feat/dsh-0.2.2-upgrade` 中途强行绕过 `pre-commit` 或在半成品状态修改 `pin.mjs`/`AGENTS.md`/`compat-tags.json`；Slice 1–3 在分支上验证全部业务逻辑与单测，Slice 4 补齐人审 JSON 与全量认证档冒烟后一次性合法原子提交。
- **充分利用已就绪的全局 `0.2.2-rc.5`**：直接在收口前跑 `channel-matrix-smoke --channel all` 实证真实 npm 全局 CLI 通道安装与六角色可建，不留“本地测不到全局”的缺口。

---

## 事实与读者

- **事实（新增/修改）**：`pin.mjs` / `AGENTS.md` / `compat-tags.json` 新 pin 簿记、`engines.dsh >=0.2.2-rc.5 <0.3.0`、`0.12.0` 发布物与安装手册、5 组新 replay 预期、人审证据 JSON 与毕业 Note。
- **唯一入口**：`tools/lib/core/pin.mjs`、`AGENTS.md`、`packages/company-pack/package.json`、`CHANGELOG.md`。
- **读载体 / 写载体**：`pnpm verify`（`vendor-pin`/`pin-currency`/`pack-engines`/`dist-manual`/`release-ready`）、`pnpm release:verify`、`channel-matrix.entry.mjs`。
- **环境坏法**：四处簿记任一未对齐即被 `pre-commit` 与 `vendor-pin` 硬拒；`sourceFingerprint` 漂移即被 `release --check` 拒；若 `0.2.2-rc.4` `web_search` 默认路由与自定义网关冲突须在观察窗验收时当场核对。

---

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm verify && pnpm typecheck && pnpm lint && pnpm test` | 72/72 门禁全绿、5 路 `tsc` 0 错、oxlint + static audit 0 错、全量 Vitest 0 failed | 簿记/窗口/快照/门禁任一漂移即红 |
| `source tools/dev/env.sh && node checks/lanes/replay.e2e.mjs` | 5/5 组 runnable replay 场景 0 diff 通过 | `<system-reminder>` 未归一或旧快照未更新即红 |
| `source tools/dev/env.sh && pnpm release:prepare && pnpm release:verify` | `_dist` tarball + 安装手册 sha256 一致、`release-smoke` / `company-entry-smoke` / `coverage:ratchet` 全绿 | `engines.dsh` 不覆盖新 pin 或 tarball 缺文件即红 |
| `node checks/lanes/channel-matrix.entry.mjs --channel all` | vendor built CLI + 本机真实全局 `dsh 0.2.2-rc.5` 均六角色零 broken、六会话可建 | `0.2.2` 全局通道加载失败或 `engines.dsh` 拒装即红 |
| `source tools/dev/env.sh && pnpm window --detach`（人工真模型实跑 1 场 CEO 组队） | CEO 命名委派 + 共享任务板 + `send_message({ agent })` 闭环无死等，UI 双语双主题无异常 | 模型仍调 `spawn_teammate` 或改任务不发信导致死等即红 |

---

## 关闭条件

Slice 1–3 全部已结、本卡全部验收标准绿灯、用户复核人审证据 JSON 与观察窗实跑结果、经 Policy §P5 独立只读子代理盲审 0 Blocker 并落 `notes/implemented/process/` 毕业 Note、带 `DSH_ALLOW_VENDOR_PIN_BUMP=1` 原子提交合入 `master` 后归档（同步整目录归档研究题 `dsh-0-2-2-upgrade-assessment`）。

## 落地证据

- **立卡基线（2026-12-06 方式 A 只读实证；待 Slice 1–3 落地与本卡收口后回填真实改动面、人审 JSON 与全量冒烟结果）**：
  - 基线验证：`dsh --version`（本机全局 `0.2.2-rc.5` 就绪）、`git -C vendor/dsh rev-parse HEAD`（`9c2670d3bce5275e0d1610272958121af87787bb`）、`git -C vendor/dsh status --porcelain`（空，0 字节改动）；
  - 计划改动系统面：`tools/drivers/sdk-eval-preset-bridge.mjs`、`tools/drivers/sdk-eval-driver.mjs`、`tools/lib/session/session-diagnose.mjs`、`tools/lib/session/tool-usage-audit.mjs`、`tools/lib/eval/behavior-eval-corpus.mjs`、`checks/lib/replay-logic.mjs`、`checks/lanes/replay.e2e.mjs`、`snapshots/replay/`、`tools/lib/core/pin.mjs`、`tools/lib/core/compat-tags.json`、`AGENTS.md`、`packages/company-pack/package.json`、`packages/company-pack/README.md`、`packages/company-pack/README.shipped.md`、`tools/lib/release/install-manual.mjs`、`tools/lib/release/shipped-shape.mjs`、`tests/repo/pack/pack-engines.spec.ts`、`tests/checks/gates-negative.test.mjs`、`README.md`、`CHANGELOG.md`、`docs/contracts/release.md`、`docs/guides/run-ops.md`、`docs/reference/package-catalog.generated.md`、`notes/archived/process/`。
