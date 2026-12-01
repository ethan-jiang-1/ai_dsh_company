# Agent Note: 会话库检索不进公司产品面——`session_search` 的摘除与恢复条件

Status: implemented

> Owns: `checks/lanes/preset.entry.mjs`
> Pin: tests/presets/presets.spec.ts
> Supersedes: 部分 notes/implemented/process/2026-11-01-plugin-lifecycle-publish.md

> （2026-12-01）

> 关联：[lifecycle Note](../process/2026-11-01-plugin-lifecycle-publish.md) · [BUG-430](../../../_backlog/_archive/fixed_bugs/BUG-430-session-search-always-times-out-on-real-homes.md) · 同族前篇 [无 shell 产品面](../process/2026-12-01-no-shell-product-surface.md) · 上游结构 = `vendor/dsh/packages/session-query/session-query-sqlite/src/index.ts`（`searchSessions` → `_serialize` → `_reconcile`）

## 问题

六个角色的 persona 都把「查历史会话」指给 `session_search`，而这个工具在真实 home 上**一次也回不来**：
4,453 场会话 / 343MB 索引，工具在 30s、120s、**300s** 三档全部 `timed out`。

排除项都是实测：
- **不是查询慢**：直接对索引跑 FTS5 `match 'reconciliation'` → 0.07s / 592 命中；
- **不是 IO**：全量读 + 解压 4,453 场 ≈ 3.3s；
- **不是积压**：索引一度追到 4,509 场（比盘上还多），**收敛后仍然超时**；
- **不是配置能救**：`searchTimeoutMs` 120s/300s、`openAt: startup` 都试过，无一奏效。

结构上的原因在 vendor：`searchSessions` 每次调用都先 `_reconcile`（对账 live 会话与索引），
`openAt` 只决定「什么时候打开库」，不决定 reconcile 在哪跑；reconcile 跑不完 ⇒ 调用超时。
两次实验的读法要分开：索引从 1,836 涨到 4,509 说明**增量会落盘**（不是死锁），但涨完仍然超时 ⇒
「太慢到任何试过的 deadline 都装不下」是可证的结论，「积压」不是（我没有证明它）。

## 决定

**本部署不挂这组工具**：`cordis.patch.yml` 删掉 `company-session-search` 组（provider + tool 两条），
六份 persona 的「查历史」改成「读 `kb/motion-ledger.md` + 各角色 CHARTER 的收敛纪要 + `deliverables-archive/`」（journal 只保当轮，不能当历史全文）。

配套三条判据（都在 keyless 面，谁挂回去谁红）：
1. `tests/presets/presets.spec.ts`：patch 的非注释行不得出现那三行声明；
2. `tests/presets/network-channel.spec.ts`：presets + content 里 `session_search` 出现 0 次；
3. `checks/lanes/preset.entry.mjs`：真挂载组合里这两行的条目数必须是 0。

## 备选方案

- **把超时调到 600s / 900s**：实测 300s 在索引已追平后仍超时 ⇒ 不是量的问题，调多大都只是让人等更久。
- **`openAt: startup` 预热**：只挪开库，不挪 reconcile（代码路径如此），实测 60s 仍超时。
- **自建预热插件在后台调一次 `searchSessions`**：provider 在 `isolate: { sessionQuery: true }` 组内，
  宿主 ctx 拿不到该服务；要做得再引一个组内 JS 入口 + 打包改动，收益不确定（后台那次同样可能跑不完）。
- **保留工具、只删 persona 文案**：角色仍会为「查历史」调它并空等 5 分钟——正是要消灭的体验。

## 后果

- **付出**：小 home（几百场会话以内）上本来可用的历史检索也没了；公司角色的历史只能靠 `kb/motion-ledger.md` / CHARTER 收敛纪要 / `deliverables-archive/`。
- **买到**：不再有「每次查历史白烧一轮、最长挂 5 分钟」的确定性坑；内容面与机制面一致（同族纪律：不承诺做不到的事）。
- **未覆盖**：① vendor 侧的 `session/search` 侧栏能力是另一条线（`openAt: never`，出厂即关），本次不动；
  ② 恢复时需要同时改回三处守卫与六份 persona（卡与 Note 都写了恢复条件）；
  ③ 索引库文件（`<DSH_HOME>/cache/company/session-search-*.db`，343MB）不再自动更新，可安全删除。

## 验证

- 钉住它的检查：`tests/presets/presets.spec.ts`（patch 形态）、`tests/presets/network-channel.spec.ts`（内容面承诺）、
  `checks/lanes/preset.entry.mjs`（真挂载为 0）。
- 红长什么样：把三行声明加回 `cordis.patch.yml`，前两条 keyless 用例即红、真挂载车道报「又被挂回」。
