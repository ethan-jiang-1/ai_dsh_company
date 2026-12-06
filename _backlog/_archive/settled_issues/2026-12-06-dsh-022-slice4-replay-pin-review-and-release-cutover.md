---
status: 已结
opened: 2026-12-06
closed: 2026-12-06
---

# 推敲：DSH 0.2.2 迁移 Slice 4 — Replay 快照重录、升 Pin 人审证据、0.12.0 发布验收与合流收口

> 立卡：2026-12-06 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 审查：agent — 独立只读盲审子代理 e577b222 两轮审核 APPROVE（0 Blocker） ｜ 可关闭：是
>
> **结论/去向**：note — [DSH 0.2.2 升 Pin 毕业与 0.12.0 发布 Note](../../../notes/implemented/process/2026-12-06-dsh-022-pin-graduation-and-release.md)（伴生人审证据见 [2026-12-06-pin-review-dsh-v0.2.2-rc.5.json](../../../notes/archived/process/2026-12-06-pin-review-dsh-v0.2.2-rc.5.json)）

**问题与期望结果：** Slice 1–3 完成底座、Host 委派合流与 Client 数据面/UI 迁移后，仍需完成收口闭环才能合法提交 `vendor/dsh` 指针并发布 `0.2.2` 版 `dsh-company-pack`（`0.12.0`）：① `tools/` 与 `checks/` 中的评测驱动、轨迹判官、会话诊断与工具审计仍引用 `spawn_teammate`/`parentAgent`/`schedule_update`；② 5 组 `snapshots/replay/` 预期提示词与工具 schema 须按 `0.2.2`（`fs-observation-policy`、`exit_plan_mode` 默认隐藏、`schedule_*`、`tool-agent-team` 条件化、`<system-reminder>`）重录审核，同时核验 `replay-logic.mjs` 跨机归一；③ 按 [docs/contracts/release.md](../../../docs/contracts/release.md) §升 pin 程序 补齐 4 项人审证据 JSON、同步四处簿记（`pin.mjs` / `AGENTS.md` / `compat-tags.json` / `vendor/dsh`）与全量 `engines.dsh` 窗口（`>=0.2.2-rc.5 <0.3.0`）；④ 跑通全量 `pnpm verify`（72/72）、`pnpm test`、`pnpm release:verify`、真全局 `0.2.2-rc.5` 下的 `channel-matrix-smoke --channel all` 以及观察窗就绪验收，最终原子提交于 `feat/dsh-0.2.2-upgrade` 分支供用户验收合流。
**当前情况：** 已结归档。前置研究 [dsh-0-2-2-upgrade-assessment](../research/dsh-0-2-2-upgrade-assessment/README.md) 随末张活跃消费者同步整目录归档。前置依赖 = [Slice 1（已结）](./2026-12-06-dsh-022-slice1-toolchain-build-and-green-baseline.md)、[Slice 2（已结）](./2026-12-06-dsh-022-slice2-delegation-unification-and-host-semantics.md)、[Slice 3（已结）](./2026-12-06-dsh-022-slice3-client-subagent-catalog-and-ui-shelf.md)。
**未决问题：** 无（公网 `npm publish` 与合入 `master` 按既定纪律留待用户确认）。
**下一步：** 已结归档。

---

## 范围与排除项

### 纳入本卡（Slice 4 · 工具/快照收口、人审证据与 0.12.0 发布闭环）

1. **评测、诊断与驱动工具迁新语义（`tools/`、`checks/`）**：
   - [tools/drivers/sdk-eval-preset-bridge.mjs](../../../tools/drivers/sdk-eval-preset-bridge.mjs)：移除已删 `options.parentAgent` 判断，改用 `options.meta?.origin === 'subagent' || options.meta?.parentSession !== undefined`；
   - [tools/drivers/sdk-eval-driver.mjs](../../../tools/drivers/sdk-eval-driver.mjs)、[tools/lib/session/session-diagnose.mjs](../../../tools/lib/session/session-diagnose.mjs)（L641 补读 `subagent/catalog` v3 `data.name`）、[tools/lib/session/tool-usage-audit.mjs](../../../tools/lib/session/tool-usage-audit.mjs)（补 `schedule_view`/`schedule_edit`/`subagent_fork`，历史旧名仅留注释）、[tools/lib/eval/behavior-eval-corpus.mjs](../../../tools/lib/eval/behavior-eval-corpus.mjs)：同步 `0.2.2` 统一具名子代理、新 `send_message({ agent })` 与 `schedule_{create,list,view,edit}`（注：`motion-trajectory-oracle.mjs` 已在 Slice 2 提前更新）；
   - [tools/repo/sync-dsh.mjs](../../../tools/repo/sync-dsh.mjs)：保持 P0 守卫零放松。
2. **5 组 `snapshots/replay/` 重录与 `replay-logic.mjs` / `session/page` 游标协议核验**：
   - 检查 [checks/lib/replay-logic.mjs](../../../checks/lib/replay-logic.mjs)（L120 纳入 `subagent/catalog`）与 [checks/lanes/replay.e2e.mjs](../../../checks/lanes/replay.e2e.mjs)，并现场捕获修复 DSH 0.2.2 `session/page` 超界报错改写（`session history cut N exceeds M`，同步修复 `attention-history.ts`、`session-log.mjs`、`replay.e2e.mjs`、`probe.entry.mjs` 及单测）；
   - 重跑并逐项人工审核 5 组 runnable replay 场景（`company-cfo-signoff-surface`、`company-handbook-smoke`、`company-support-isolation`、`company-vp-eng-prd-gate`、`foundation-workspace`）的 `session.v4.jsonl`、`system-prompt.expected.md`（0 `office-*` 泄漏）与 `tool-schemas.expected.json`（高管 `teamTasks=4`、support `0`、`interrupt_agent` 仅 CEO）。
3. **升 Pin 合同四件套与 `0.12.0` 发版准备（全量 `engines.dsh` + 64 条 `peerDependencies` 对齐）**：
   - 生成并封存 `notes/archived/process/2026-12-06-pin-review-dsh-v0.2.2-rc.5.json`（覆盖 [release.md](../../../docs/contracts/release.md) §升 pin 程序 四项）并入 `notes/archived/manifest.json` 封存；
   - 同步四处簿记：`tools/lib/core/pin.mjs`、`AGENTS.md`、`tools/lib/core/compat-tags.json` 与 `vendor/dsh` gitlink；
   - `packages/company-pack/package.json` 升次版本 `0.12.0`、`engines.dsh` 推进至 `>=0.2.2-rc.5 <0.3.0`、64 条 `@deepseek-ai/dsh-*` `peerDependencies` 对齐 `^0.2.2-rc.5`；同步全部版本窗口、文档、安装手册（含 Node `>=24.9.0`）、`market-index*.json`、Node 24 覆盖率基线与 `_dist/`。
4. **全套发布冒烟与观察窗就绪**：
   - 跑通 `pnpm verify`（72/72 全绿）、`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm test`、`behavior-eval --mock`、`replay.e2e.mjs`、`release.mjs --verify` 与真实全局 `dsh 0.2.2-rc.5` `channel-matrix.entry.mjs --channel all`；
   - 观察窗 `pnpm window --detach` 就绪待人工验收；同步整目录归档研究题 [dsh-0-2-2-upgrade-assessment](../research/dsh-0-2-2-upgrade-assessment/README.md)。

### 明确排除项

- **严禁改动 `vendor/dsh/` 内部受控文件一字节**（[policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）；
- 不在本卡替用户执行公网 `npm publish`（仍归人工 handoff，见 [publish-handoff.md](../../../docs/guides/publish-handoff.md)）。

---

## 已知与未决

- **历史 ADR 与否决边界核对**：
  - 所属域合同：[release.md](../../../docs/contracts/release.md)、[testing.md](../../../docs/testing.md)、[policy.md](../../../docs/policy.md)；
  - `notes/rejected/` 全目录（5 篇）：无冲突禁区；
  - 历史升 pin 范例与纪律：遵循 [policy.md §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh) 与 [pre-commit](../../../.githooks/pre-commit) 四方对齐校验。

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

- **P0 核查**：`git -C vendor/dsh status --porcelain` 为空（0 字节改动）；`git -C vendor/dsh rev-parse HEAD` = `9c2670d3bce5275e0d1610272958121af87787bb`（`dsh-v0.2.2-rc.5`）。
- **核心落地摘要**：
  - 评测/诊断工具与 `session/page` 新游标协议：`sdk-eval-preset-bridge.mjs`、`sdk-eval-driver.mjs`、`behavior-eval-corpus.mjs`、`session-diagnose.mjs`、`tool-usage-audit.mjs`、`replay-logic.mjs`、`attention-history.ts` + 3 处超界正则兼容 `session history cut N exceeds M`；
  - 5 组 runnable replay 快照全量 `--refresh` 与 sidecar 人工复核（0 `office-*` 泄漏、0 已删工具、高管 `teamTasks=4` / support `0`、`interrupt_agent` 仅 CEO）；
  - 升 Pin 人审 JSON 封存（`notes/archived/process/2026-12-06-pin-review-dsh-v0.2.2-rc.5.json` + `notes/archived/manifest.json`）、四处簿记对齐、`0.12.0` + `engines.dsh >=0.2.2-rc.5 <0.3.0` + 64 条 `peerDependencies ^0.2.2-rc.5` + 安装手册 Node `>=24.9.0` + Node 24 覆盖率基线重锚（`company-team-mode.ts` 补测至 91.48% stmt / 86.53% branch）；
  - 毕业 Note：[2026-12-06-dsh-022-pin-graduation-and-release.md](../../../notes/implemented/process/2026-12-06-dsh-022-pin-graduation-and-release.md)。
- **实跑验证**：
  - `pnpm verify`：**72/72 ALL PASS**；`pnpm typecheck`（5/5 0 错）；`pnpm lint`（0 错）；`pnpm dup`（0 clones）；`pnpm notes:audit --strict`（0 hard findings）；
  - `pnpm test`：330/330 文件、3,399/3,399 用例 PASS；`pnpm test:checks`：19/19 PASS；
  - `node checks/lanes/replay.e2e.mjs`：5/5 PASS；
  - `node checks/lanes/behavior-eval.entry.mjs --mock`：ALL PASS（`pass@3=1.0000`、`pass^3=1.0000`、fault injection 3/3 PASS）；
  - `node checks/lanes/channel-matrix.entry.mjs --channel all`：vendor CLI 与本机真实全局 `dsh 0.2.2-rc.5` 双通道 11/11 preset 零 broken、6/6 高管会话可建；
  - `node tools/release/release.mjs --verify` + `release.mjs --check --allow-pre-publish-index`：ALL PASS / READY；
  - `pnpm window --detach`：独立观察窗就绪（11/11 preset、0 client errors、`diagnose --live` 单实例清洁）；
  - Policy §P5 独立只读子代理盲审（`e577b222`）：Round-1 提出 2 Blocker + 2 Suggestion 全部修毕复验，Round-2 给出 `APPROVE`（0 Blocker）。
