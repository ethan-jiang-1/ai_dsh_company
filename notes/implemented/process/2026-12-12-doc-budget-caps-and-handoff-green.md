# Agent Note: 文档预算 caps 跟随内容收紧，交接验收只承诺可复跑命令

Status: implemented

> Owns: `checks/gates/doc-budget.ts#DOC_BYTE_BUDGETS`
> Pin: `checks/gates/doc-budget.ts`
> Supersedes: 无

## 问题

交接面有两处「写的和跑的不一致」。其一，`docs/contracts/client-ui.md` 把十几条 Note 链接当手写索引，压缩后占用 cap 不足八成，反而触发 `doc-budget` 的反向棘轮——预算上限长期高于内容，会诱导继续把决策索引抄回文档。其二，`docs/guides/repo-handoff.md` 把「`verify` ALL PASS、`test` 全绿」写成静态验收事实；干净 HEAD 上的门禁与生成物一旦漂移，这句话就与可执行证据打架，新接手者无法判断是仓库旧红还是自己弄坏。

## 决定

1. **预算 cap 按现行内容下调，不反向提额**：`docs/contracts/client-ui.md` 由 6656 降到 5600；四份超限文档按 `docs/AGENTS.md` 次序处理——client-ui Note 索引与 notes/README 对齐节搬走，external 参考表按许可纯压，不直接提额。`DOC_BYTE_BUDGETS` 仍是 cap 唯一源。
2. **交接验收只写可复跑命令**：`repo-handoff.md` 的验收行改为 `tsx tools/dev/setup.ts --check` → `verify`（0 FAIL）→ `test`（0 fail）→ `typecheck`；绿点证据 = 本 commit 的 CI run 或本地输出，旧 `_dist` manifest 只证明上次发布，不顶替本次。
3. **生成物只跑生成器、孤儿 Note 补链**：`tests/BUG-COVERAGE.generated.md` 由 `tools/repo/bug-coverage.ts --write` 刷新；`notes/implemented/process/2026-12-11-resident-prefix-is-a-stable-pointer.md` 从 `docs/contracts/presets.md` 补入链，保留其决策价值。
4. **发布点态保持 release-gated**：以 `_dist/release-manifest.json` 的 `gitSha` 与包源码指纹比对；落后时 `release --check` 红是 release-gated，先 bump/prepare/verify 再谈 READY，不伪造通过。

## 备选方案

- **保留 6656 并加回 Note 索引填满 80%**：能骗过反向棘轮，但把刚搬走的决策索引又抄回合同页，违反「一处事实一个家」；不选。
- **提额到 8000 换宽松 headroom**：违反文档预算「只降不升」棘轮，且下一轮还会再涨；不选。
- **把静态验收改成「以 CI 为准」**：仍是不可复跑的断言，不能告诉接手者当前 commit 是否绿；不选。
- **为 0.13.0 直接 `--prepare --force` 复用同版**：包源码已变，违反版本纪律；不选。

## 后果

- 买到：交接页的验收命令可复跑，文档 cap 与内容重新贴合；生成库存和 Note 入链回到门禁可判的状态。
- 付出：`client-ui.md` 最多还能再加 31B（+32B 触发 5% headroom 红；+312B 撞 cap；把 cap 抬回 6656 的惩罚窗口约 36B），必须先搬/压；`repo-handoff.md` 也不再把「绿」写成永久事实。
- 同轮清掉两处 type-aware lint 红灯：`dom-anchors` 去无谓泛型、`preset-health` 测试 cast 换 `vi.spyOn`/`Object.defineProperty`；不新增决策面。
- 已知边界：`client-ui.md` 的 6 篇 UI Note（`dsh-022-slice3` / `v65-slice2` / `manager-friendly` / `curated` / `flagship` / `native-ux`）现在零活 docs 入链，只剩 `_backlog` 摘要墙与 `notes:for` 可达；`adr-lookup-consistency` 钉住的 5 篇 core 仍保留在 `client-ui.md`。
- 未覆盖缺口：`client-load` 已跑（本机 Chromium，ALL PASS）；clean-clone 全量 build、HEAD tarball 安装仍未复跑，按交接页 §2/§3 与 `tests/README.md` 的验证分层继续。

## 验证

- `pnpm verify`（`doc-budget`）：`client-ui.md` 超过 5600B 时红；空置 >20% 自 2026-12-28 起改非阻塞 WARN（见 [2026-12-28-r2-w1-doc-budget-slack-warn.md](2026-12-28-r2-w1-doc-budget-slack-warn.md)）。
- `pnpm test`（`tests/repo/budget/bug-coverage.spec.ts`）：生成物与盘面不一致时红；生成器 `--write` 后绿。
- `pnpm test:checks`（`tests/checks/adr-lookup-consistency.test.ts`）：删掉 `client-ui.md` 的核心 Note 入链时红。
- `pnpm verify`（`notes-supersession`）：新 Note 无任何活区/Note 入链时红。
- `pnpm lint`：`dom-anchors` 泛型或 `preset-health` 的 `as unknown as` 回归时红；`pnpm test tests/client/` + `client-load.entry` 兜底 client 行为。
- 同轮相关：company-state 读侧 v3 = [已归档](../../archived/process/2026-12-12-company-state-v3-read-side.md)；release 指纹 = [Note](2026-12-12-release-lane-fingerprint.md)。
