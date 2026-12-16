# Agent Note: 插件清单读取不走 `plugin_manager`

Status: implemented

> Owns: `docs/contracts/profile.md`
> Pin: tests/tools/window-contract.spec.ts
> Supersedes: 无

> （2026-11-30）

> 关联：规则正文 = [profile.md §安装形状](../../../docs/contracts/profile.md#安装形状)；启动入口 = [window-one-command-start](2026-11-30-window-one-command-start.md)；审批机制 = `vendor/dsh/packages/sandbox/sandbox/src/escalation.ts`。

## 决定

**读**（这个 profile 装了什么、装没装成）走免审批三通道：`--dump-config` 里数 `company-pack`、直接读该 profile 的 `package.json` / `cordis.patch.yml`、或 `cordis_inspect_query`（host `Config.listConfigs`）。
`plugin_manager` 只作**变更**入口（装/删/启停）；变更那一次 `danger-full-access` 审批是设计本意，不当噪音消除。
vendor 一个字节不动，也不要求上游改：我们要的是「继承上游、在我们这层选对通道」。

## 为什么读也会要全权

上游 [`plugin-manager/src/tools.ts`](../../../vendor/dsh/packages/boot/plugin-manager/src/tools.ts) 的 `execute()` 进门先
`approveEscalation({ requestedMode: 'danger-full-access', ... })`，**不区分 action**；`escalation.ts` 只在
`requestedMode === effectiveMode` 时直接放行，其余一律去问审批。会话沙箱是 `workspace-write`（本机 `sandbox-exec`
被禁时 fail-closed 也停在这一档），于是 `list_plugins` 也弹「允许本次操作使用 danger-full-access 权限」。

两处让这条提示更像缺陷而不是策略：审批返回的 mode 在 `tools.ts` 里**被丢弃**（`await` 未接收），所以并没有真的给出全权；
同一个调用在 [`presentCall`](../../../vendor/dsh/packages/boot/plugin-manager/src/tools.ts) 里按 `kind: 'read'` 渲染。
上游测试把「8 个 action 各弹一次」钉成现状，`origin/master` 与更新的 tag 同样未改——升 pin 也解决不了（当前 pin 簿记见 [AGENTS.md](../../../AGENTS.md)）。

## 备选方案

- **改 DSH upstream 再升 pin**：用户 2026-11-30 明确否掉——上游不是我们的仓库，不能改人家的；且改了也只活在我们自己的分支上，升 pin 时还得长期背这个分叉。
- **在 pack 里自建只读 inventory 工具**（直接调 `pluginManager.listPlugins()`）：换一条工具名解决不了「谁来选工具」，而且在 company profile 之外的会话（含维护者日常会话）根本加载不到，消费者只有维护会话一个，维护成本高于收益。
- **profile 级自动审批**：DSH 的审批配置只有整档 `ask` / `never`，没有逐工具白名单；整档 `never` 会把装包、删包也一并免掉，是安全面倒退。
- **继续用 `plugin_manager` 读、教育用户点批准**：把一次假的全权授权训练成肌肉记忆，正是审批疲劳的起点。

## 未覆盖轴

- [unprovable] 「agent 下次会选对通道」没有仓库内检查面（见 Pin）；本文与 profile.md 的规则是唯一可读面。
- [environment-gap] 本机 `sandbox-exec` 被禁 → 一切工作区外写入仍需逐次批准（`env.sh` 明示，非本决定范围）。
- [covered] 变更仍必须走 `plugin_manager`：装/删/启停的审批、版本兼容拒绝、安装脚本白名单由上游工具与 `dsh plugin` 同源保证。

## 验证

| 检查 | 命令 | 结果 |
|---|---|---|
| 免审批读可用 | `pnpm orient` / `cordis_inspect_list` / 读 profile `package.json` | 三通道均拿到清单类事实，全程无审批弹窗 |
| 审批行为复现 | 本会话调用 `plugin_manager{action:'list_plugins'}` | 审批原文 `escalate sandbox to danger-full-access: plugin_manager {"action":"list_plugins"...}` |
| 文档面 | `pnpm verify` | 见提交点：doc-budget / notes-format / doc-taxonomy 全绿 |

## 后果（2026-12-16 补记）

维护者在「启动/重新启动这个插件」时若先调 `plugin_manager`（含 `list_plugins`）或给观察窗 `bash` 传 `sandbox_permissions`，会把用户拖进假的全权审批卡——与上文「读清单别拿它当只读工具」同根。起窗唯一动作 = `pnpm window [--restart] --detach`；交付物 = 输出里整行 `READY <url>`。观察窗口令与总部首屏见 `.agents/skills/web-window-ops/SKILL.md`；Pin 增 `tests/tools/window-contract.spec.ts`「观察窗零审批」。`plugin_manager` 审批行为仍由上游 `vendor/dsh/packages/boot/plugin-manager/tests/tools.spec.ts` 持有。
