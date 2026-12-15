---
status: 已结
opened: 2026-12-15
---

# 推敲：DSH 0.3.0 页面级来源校验未消化——观察窗 URL 交付与自检须对齐同站边界

> 立卡：2026-12-15 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（无历史上下文只读盲审 — APPROVE (BLOCKERS: 0)）
>
> **结论/去向**：note — [2026-12-15-window-handoff-source-gate](../../../notes/implemented/process/2026-12-15-window-handoff-source-gate.md)

**问题与期望结果：** 2026-12-15 在本机用 `pnpm window --detach --restart` 启动升级后的公司观察窗，把 `READY` 行里的 URL 交给用户后，页面只显示 `forbidden`；同一实例的 roster 与真页面探针全绿。核对源码后确认：相对旧钉版 `dsh-v0.2.2-rc.5`，DSH 0.3.0 系列（当前钉 `dsh-v0.3.0-rc.2`）新增了页面级来源准入（`webserver/authorize` + Connection auth provider / 来源策略），而本仓的观察窗交付说明、run-ops 与自检仍按旧钉版 `dsh-v0.2.2-rc.5` 的“直接导航能开 = 可以交付”工作。期望把这 0.3.0 差异完整消化：交付规则、工具提醒与文档对齐来源边界，让用户按交付说明能进入窗口；完成判据是一套可复验的规则与修订，而不只是留下一次事故记录。

**当前情况：**

- **版本与代码差异（事实）**：
  - 旧钉版 `dsh-v0.2.2-rc.5` 的 index 只走 `authorizeIndex` 的 token/cookie；`isTrustedApiRequest` 只用于 `/api` 与 `/connect`，WebServer 侧没有 `webserver/authorize` 事件（`git grep` 旧 tag 零命中）。
  - 当前 `dsh-v0.3.0-rc.2` 在 Connection 安装了 `webserver/authorize` 钩子（[rpc-host.ts](../../../vendor/dsh/packages/client/connection/src/rpc-host.ts#L87)），对所有路由先做 `isTrustedApiRequest`；后者在 [api-request-trust.ts:143](../../../vendor/dsh/packages/client/connection/src/api-request-trust.ts#L143) 拒绝 `Sec-Fetch-Site: cross-site`，由 [webserver/src/index.ts:639](../../../vendor/dsh/packages/host/webserver/src/index.ts#L639) 返回 403 正文 `forbidden`。`0.3.0` 的 [web-server 文档](../../../vendor/dsh/docs/subsystems/web-server.zh.md) 明确“匿名资源免凭据，但不能免除活动 Connection 的来源策略”。
  - 引入 Connection auth provider 的提交是 `71753fdf914`（2026-11-12）；`git merge-base --is-ancestor` 校验：不在旧钉版 `dsh-v0.2.2-rc.5` 中，在 `dsh-v0.3.0-rc.2` 中。
  - 0.2.2 的 cookie 也是 `SameSite=Strict`（旧 tag 的浏览器认证实现），所以跨站打开旧版大概率会落到 index 鉴权而得到 **401**；**403 这个页面级来源拒斥是新症状**，“需要同站/地址栏进入”的约束则不是全新。
- **2026-12-15 事故与复现（事实）**：
  - 观察窗 URL 的 token 有效：直接请求 `/?token=…` 得 303 + 认证 cookie，随后 `/` 得 200；错误 token 得 401。
  - 同一带有效 cookie 的请求加 `Sec-Fetch-Site: cross-site`（模拟从别站导航）→ 403，正文只有 `forbidden`。
  - 无头 Chromium 实测：从 `127.0.0.1` 另一端口（同站）点链接 → 200 并进入公司页面；从异站页面点链接 → 403 `forbidden`。
  - **未留证**：用户聊天页实际显示在浏览器地址栏的 origin（`127.0.0.1:3080`？`localhost:3080`？其他/反代/客户端？）未确认；只知那次请求被来源门禁拒绝（具体是 `Sec-Fetch-Site`、Host 还是 Origin，未留证）。
- **本仓工作面的缺口（事实）**：
  - [web-window-ops skill](../../../.agents/skills/web-window-ops/SKILL.md) 步骤 3 只写“只把这一行的 URL 交给用户”，没有交付形态（代码块/复制到地址栏）与同站边界。
  - [demo-scenes §前置](../../../docs/guides/demo-scenes.md) 只写“浏览器打开横幅 URL（必须带 token）”；[run-ops §4](../../../docs/guides/run-ops.md) 的症状表没有 `forbidden` / 403 这一行。
  - `pnpm window` 的自检和 cdp-probe 都是无发起方的直接导航，不会携带跨站 `Sec-Fetch-Site`；升级卡里的观察窗证据也只用这条直开路径（[升级卡归档](2026-12-15-dsh-030-upgrade-and-adaptation.md)）。
  - 升级影响盘点与毕业 Note 没有把 Connection auth provider / 页面级来源策略列为已消化的面（全仓 grep `authorizeIndex|webserver/authorize|isTrustedApiRequest|来源策略|Sec-Fetch` 在这些材料中零命中）；这证明升级审计漏了一个 Web 准入面，而不是只有文档措辞偏旧。

**未决问题：**

- 用户那次被来源门禁拒绝的浏览器上下文；具体触发项未留证，如果聊天页确实是 `127.0.0.1:3080`，还需查有没有第三层（例如链接在侧栏 iframe 打开）。这不阻塞“交付规则必须覆盖同站边界”的结论。
- 修复的落点与强度如何选：只改 skill/runbook，还是同时让 `pnpm window` 输出交付提醒并用单测钉住（见下“方案与取舍”）。
- 是否在本题内继续补查 0.3.0 的其它 Web/auth 面（`authentication-token`/Token、`remote-connection`、browser login/device hub、浏览器侧链接打开），还是另立一张问题卡；现有升级盘点的 P0/P1/P2 清单没有覆盖这些行为面。
- 材料性留痕走向：若采用可复用的交付规则，按 [policy P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家) 应落 Note 还是 `implementation`。

**定性（2026-12-15）：** 采用方案 A+B：skill / demo-scenes / run-ops / multi-human-runbook 统一交付口径，`pnpm window` 在 READY 前打印交付提醒，读该提醒的 skill/demo/run-ops 口径由 `window-contract.spec` 单测钉住；去向 `note`（见上）。用户那次实际 origin 仍未留证，不阻塞本卡；0.3.0 其余 Web/auth 面不纳入本卡，发现新差异另立卡。

**下一步：** 已按定性完成实施与验证，通过无历史上下文只读盲审并归档；证据见「验收标准」「落地证据」。

## 验收标准

| 命令 | 断言 | 红形态 |
|---|---|---|
| `pnpm exec vitest run tests/tools/window-contract.spec.ts` | 交付输出在 READY 前带 `WINDOW_HANDOFF_NOTICE`，最后一行仍是 READY；skill/demo/run-ops 保留交付口径 | 实现前该命令红（缺导出/规则句）；删提醒或文档规则后再红 |
| `node --import tsx/esm tools/dev/window.ts --help` | 帮助含 READY 前的复制到地址栏 / 403 说明 | 帮助缺该说明则失败 |
| `pnpm window --detach --no-probe`（复用现有健康窗口） | 输出含 `window: 交付提醒：` 且末行为 READY；不改动窗口进程 | 输出仍是旧 READY 行（无提醒）→ 红 |
| `pnpm verify` | ALL PASS（md-links、doc-budget、notes-format、backlog-liveness 等） | 断链 / 超字节 / Note 三边缺失 / 卡形状不合法 → 红 |
| `pnpm test` | 全量测试通过 | 任一回归失败 → 红 |

## 范围与排除项

- **纳入范围**：观察窗交付规则与自检面——[web-window-ops skill](../../../.agents/skills/web-window-ops/SKILL.md)、[demo-scenes §前置](../../../docs/guides/demo-scenes.md)、[run-ops §4](../../../docs/guides/run-ops.md)、[multi-human-runbook](../../../docs/guides/multi-human-runbook.md)、窗口合同提醒与单测、Note；0.3.0 Web 准入差异的证据与升级审计补记。
- **明确排除**：
  1. **不改 `vendor/dsh/` 任何字节**（[policy P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)）；来源护栏是上游安全行为，不能为“点链接方便”而绕开或打补丁。
  2. 不借机自造账号/权限/身份层或跨站代理；[已否决的账号权限层](../../../notes/rejected/architecture/2026-09-26-dsh-user-account-and-permission-layer.md)仍是红线。
  3. 不在本题顺手改公司插件的产品 UI/业务行为；日用 GUI 端口/实例不动。
  4. 未被本题纳入的 0.3.0 其它行为面（若发现）另记缺口，不静默扩围。

## 已知与未决

- 历史 ADR 与否决边界核对：
  - 已跑 `pnpm notes:for` 于 `.agents/skills/web-window-ops/SKILL.md`、`docs/guides/demo-scenes.md`、`docs/guides/run-ops.md`、`tools/dev/window.ts`、`probes/browser-visual/cdp-probe.ts`；直接相关 Note = [window-one-command-start](../../../notes/implemented/process/2026-11-30-window-one-command-start.md)、[window-detach-daemon](../../../notes/implemented/process/2026-12-06-window-detach-daemon.md) 与 [dev-cli-help](../../../notes/implemented/process/2026-12-05-dev-cli-help-is-observation.md)；无既有 Note 管“页面级来源准入 / URL 交付形态”。
  - 已逐篇检查 `notes/rejected/` 全部 5 篇决定 Note（另含目录门牌）：最近的红线是不在 DSH 之上自造账号/权限/身份层；本题修交付路径，不自造鉴权、不绕护栏。
- 事实证据的当前载体：vendor tag 与 commit 历史（`dsh-v0.2.2-rc.5` / `71753fdf914` / `dsh-v0.3.0-rc.2`）、本卡上面引用的源码与复现结果；升级研究 [影响盘点](../research/dsh-030-migration-readiness/2026-12-15-dsh-022-to-030-impact-audit.md) 与 [毕业 Note](../../../notes/implemented/process/2026-12-15-dsh-030-pin-graduation-and-release.md) 的未覆盖事实。
- 版本与用户 origin 的边界仍按“事实/未留证”分开，不写成升级一定破坏了同站点击。

## 方案与取舍

- **A. 只改交付文档与 skill**：在 skill/runbook 写明 URL 放代码块、复制到地址栏打开、同 host 交付与 403 症状动作。
  - 买到：最小改动，直接对齐 0.3.0 护栏；不触碰产品行为。
  - 代价：依赖 agent/人的执行；无机械检查钉住，容易再漂。
- **B. A + `pnpm window` 的交付提醒与单测**：窗口工具在 `READY` 前打印一条固定交付提醒（代码块/复制到地址栏/跨站 403），由 `window-contract` 单测钉住；skill 仍负责教 agent 如何转述与交付。
  - 买到：命令行输出本身携带规则，agent 与人都能看到；可在 keyless 测试里红→绿。
  - 代价：README/窗口契约需保持“最后一行仍是 READY”；提醒本身仍是文字，不替代人的操作。
- **C. 探测/拒绝跨站打开并在窗口启动时红**：不建议。页面级拒斥是上游故意行为，不是实例故障；把“跨站不可用”做成启动失败会制造假红。
- **D. 改 vendor 护栏或加绕过入口**：禁止（P0 + 安全回退），列为不可选。
- **E. 只把 URL host 改成与聊天页一致**：`localhost` 版 token URL 实测也能 200，但 agent 不知道用户浏览器实际 host；只能作为已知 host 时的辅助，不能替代复制/同站规则。
- 定性采用：**A + B**（交付规范 + 工具提醒 + 单测），去向 `note`；0.3.0 其余 Web/auth 面单列，不静默扩围。

## 事实与读者

- 读者与消费方：启动/交付观察窗的 agent 与维护者；升级 DSH 的维护者；按 runbook 排障的 operator。
- 唯一事实入口：本卡 + 所链 vendor 源码/升 research；现行操作规则写入 skill、demo-scenes、run-ops，避免同一事实在多处各写一份措辞。
- 读载体 / 写载体：只读 vendor；可写 `.agents/skills/`、`docs/guides/`、`tools/`、`tests/`（如采纳 B）与 `notes/`。
- 环境坏法相关：**来源**（浏览器发起 origin/`Sec-Fetch-Site`/Host 护栏）为主；**生命周期**（0.2.2→0.3.0 升级后的交付与验收流程）次之；不是内容错误或数据损坏。

## 关闭条件

- 范围与方案在定性门定下（含 A/B 取舍、是否需要补查其它 Web/auth 面），并在卡上写实“毕业/去向”。
- 实施落到系统面（skill/runbook 以及若采纳的窗口提醒/单测），通过验收命令；同 diff 带 Note（若判为可复用规则）。
- 相关验证（`pnpm verify`、受影响测试/实跑）通过；按 [policy P5](../../../docs/policy.md) 完成适用语义审（问题卡归档需独立只读盲审）。
- 本卡归档时写结论、去向与审查记录；范围外的 0.3.0 其它差异另立卡，不阻塞本卡。

## 落地证据

- 改了哪些系统面（路径）：`tools/lib/core/window-contract.ts`（`WINDOW_HANDOFF_NOTICE` / `deliveryOutput`）、`tools/dev/window.ts`（三处 READY 输出改走 `deliveryOutput`，头注/help 同步）、`tests/tools/window-contract.spec.ts`（交付输出 + skill/demo/run-ops 口径用例）、`.agents/skills/web-window-ops/SKILL.md`、`docs/guides/demo-scenes.md`、`docs/guides/run-ops.md`（新增 403 症状行；为 doc-budget 压了同页三处非判断性细节，`或等 120s` 已保留）、`docs/guides/multi-human-runbook.md`、`notes/implemented/process/2026-12-15-window-handoff-source-gate.md`、`notes/implemented/process/2026-12-15-dsh-030-pin-graduation-and-release.md`（补漏项指针）。
- 实跑命令与结果：`pnpm exec vitest run tests/tools/window-contract.spec.ts`（实现前 2 failed；实现后 10 passed）；`pnpm verify` → `verify: ALL PASS`；`pnpm test` → 3924 passed；`pnpm test:checks` → 227 passed；`pnpm typecheck`、`pnpm lint`、`pnpm dup` → exit 0；`node --import tsx/esm tools/dev/window.ts --help` 与 `pnpm window --detach --no-probe`（复用）→ 输出交付提醒且末行为 READY，exit 0。

## 抽象度

- 换公司要改吗？→ 不会：约束来自 DSH Web 准入与交付流程，不是公司角色/内容。
- 换产品类型要改吗？→ 不会：不依赖公司产品类型。
- 换做法要改吗？→ 若将来交付机制改变（例如 DSH 提供同站入口或来源策略调整），规则随机制重审；交付 URL 仍不能靠跨站点链接。
- 只有机制本身变才改吗？→ 是；触发重审 = DSH 页面级来源准入/ cookie 约束变化，或观察窗命令改交付形态。
- 第二消费者：升级 DSH 的验收者、维护 runbook 的 operator、任何启动并交付观察窗的 agent。
- 搬家成本：低；属于操作指南与 skill，新消费者直接读同一交付面。
