# Agent Note: 观察窗 READY URL 以复制到地址栏交付（DSH 0.3.0 页面级来源准入）

Status: implemented

> Owns: `.agents/skills/web-window-ops/SKILL.md`
> Pin: `tests/tools/window-contract.spec.ts`
> Supersedes: 无

> 关联：交付合同 = [window-one-command-start](2026-11-30-window-one-command-start.md) · 运行模式 = [window-detach-daemon](2026-12-06-window-detach-daemon.md) · 升级主线 = [dsh-030-pin-graduation-and-release](2026-12-15-dsh-030-pin-graduation-and-release.md) · 本次来源 = `settled_issue: 2026-12-15-dsh-030-web-admission-window-handoff`

## 问题

相对旧钉版 `dsh-v0.2.2-rc.5`，DSH 0.3.0 系列（本仓钉 `dsh-v0.3.0-rc.4`）把 Web 来源准入扩展到所有 WebServer 路由：WebServer 为每条路由发 `webserver/authorize`，Connection 的钩子先执行 `isTrustedApiRequest`，拒绝 `Sec-Fetch-Site: cross-site`，随后 WebServer 回 403 `forbidden`（[rpc-host.ts](../../../vendor/dsh/packages/client/connection/src/rpc-host.ts)、[api-request-trust.ts](../../../vendor/dsh/packages/client/connection/src/api-request-trust.ts)）。旧钉版 `dsh-v0.2.2-rc.5` 的来源围栏只作用在 `/api` 与 `/connect`，index 只走 browser cookie 鉴权；按旧版代码推断，同一条 READY URL 在旧版的跨站打开失败形态会是 401（未实跑旧版），而不是这个页面级 403。

观察窗自检与 cdp-probe 是无发起方的直接导航，所以仍然全绿；本仓的交付规范、demo runbook 与 run-ops 此前只写“把 READY URL 交给用户 / 浏览器打开”。2026-12-15 的实际交付因此让用户点开链接只看到 `forbidden`（浏览器具体触发的是 cross-site 还是 Host/Origin 判据，未留证），而升级证据把直开通过当成了交付路径通过。把责任归给公司插件或在 vendor 里开口子都不对；缺的是 0.3.0 这条来源边界在交付面的表达与提醒。

## 决定

2026-12-31 事实修订（收口 `d44d56c3` 后的“拿不到浏览器 host 永远退回代码块”问题）：观察窗的 READY URL 在本地浏览器对话中默认直接交付**同行双链可点击 Markdown 链接**，把“复制到地址栏”降级为跨站 `403 forbidden` 兜底：

1. **交付形态**：agent 默认直接输出可点击 Markdown 链接（`127.0.0.1` 主链 + 同行同端口 `localhost` 备链，禁放代码块、禁截断 token）；DSH 0.3.0 的 `isLoopbackHostname` 同时放行 `127.0.0.1` 与 `localhost` 同站导航（`Sec-Fetch-Site: same-site`），且 `launchToken` 进程内可复用。不再要求 agent 先猜浏览器地址栏 host，避免因上下文缺 `location.host` 永远退回代码块。
2. **工具提醒**：`pnpm window` 在 READY 前固定打印 `WINDOW_HANDOFF_NOTICE`，由 `deliveryOutput()` 统一拼装（[window-contract.ts](../../../tools/lib/core/window-contract.ts)）；最后一行仍然是唯一的 `READY <url>` 锚点。工具仍只证明直接导航可渲染，不把“探针绿”说成跨站交付已验证。
3. **文档与首面注入对齐**：[`AGENTS.md`](../../../AGENTS.md)、[web-window-ops skill](../../../.agents/skills/web-window-ops/SKILL.md)、[demo-scenes §前置](../../../docs/guides/demo-scenes.md)、[run-ops §4](../../../docs/guides/run-ops.md) 与 [multi-human-runbook](../../../docs/guides/multi-human-runbook.md) 写明同一交付口径与 `forbidden` 兜底动作。
4. **跨站 403 兜底**：用户处于 `https://` 反代或异 host 客户端点击只见 `forbidden` 时，提示右键复制链接到新标签页地址栏打开；若 token 已换过 cookie，直接打开同 host:port 根地址（去掉 `?token=`）即可；仍不行就重新取新窗口 URL 再复制打开。
5. **不碰上游**：来源策略是 DSH 的安全行为；不改 `vendor/dsh`，不新增绕开跨站检查的入口。这不是公司插件产品行为，不涉及公司角色/预设。

## 备选方案

- **只改文档，不改窗口输出**：文档会漂，agent 交付时也容易退回“点链接试试”。工具在 READY 前打印提醒，把口径放进每次交付的必经输出；文档负责解释与兜底，因此两者都做。
- **让 READY URL 自动匹配聊天页 host，做成可点击链接**：`localhost` 版 token URL 实测也能进，但窗口工具不知道用户浏览器实际 host；遇到反代/桌面客户端/侧栏 iframe 仍然跨站。自动匹配只覆盖已知 host，不能替代复制口径，保留为可选人工做法。
- **在 `vendor/dsh` 放宽来源检查或加代理入口**：直接违反 [policy P0](../../../docs/policy.md)，且会拆掉跨站 confused-deputy 的防线；不可选。
- **让窗口自检把跨站打开判为失败**：跨站拒斥是上游有意行为，不是实例故障；自检失败会造成假红。正确的验证是钉住“交付输出必须带提醒 + 文档规则”，不是要求自检去否定安全策略。

## 后果

- **买到**：每次 `pnpm window` 交付都带同一提醒；三份操作面文档与 skill 口径一致；`tests/tools/window-contract.spec.ts` 会在提醒或文档规则被删掉时先红。
- **代价与边界**：交付规则依赖人/agent 按代码块转述，工具提醒不能阻止用户主动点链接；页面级来源策略仍然会让跨站点击失败。0.3.0 的其它 Web/auth 面（`authentication-token`、`remote-connection`、browser login/device hub）未在本篇中重新审计；本 Note 只拥有观察窗交付面，不暗示这些面已经全部消化。
- **没有改**：`vendor/dsh`、公司插件产品代码与日用 GUI；`pnpm window` 的最后一行与 `READY` 契约不变。

## 验证

- [`tests/tools/window-contract.spec.ts`](../../../tests/tools/window-contract.spec.ts) 的交付输出用例：删除 `WINDOW_HANDOFF_NOTICE` 或把 READY 放到提醒前时红；skill/demo/run-ops 口径用例在删除“复制到地址栏”或 `forbidden` 规则时红。
- `pnpm verify` 的 md-links / doc-budget / notes-format 等门禁守文档链接、字节预算与该 Note 的三边；`pnpm test` 守上述单测。
