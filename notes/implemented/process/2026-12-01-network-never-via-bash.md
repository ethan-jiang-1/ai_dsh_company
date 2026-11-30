# Agent Note: 网络取证不走 `bash`，只走 `web_search` / `web_fetch`

Status: implemented

> Owns: `packages/company-pack/presets/ceo/skills/fact-finding-playbook/SKILL.md` · `packages/company-pack/content/AGENTS.md`
> Pin: tests/presets/network-channel.spec.ts
> Supersedes: 无

> （2026-12-01）

> 关联：规则正文 = [fact-finding-playbook](../../../packages/company-pack/presets/ceo/skills/fact-finding-playbook/SKILL.md) · [chairing-staff-meeting](../../../packages/company-pack/presets/ceo/skills/chairing-staff-meeting/SKILL.md) · [assembling-the-team](../../../packages/company-pack/presets/ceo/skills/assembling-the-team/SKILL.md)；机制 = `vendor/dsh/packages/sandbox/sandbox/src/escalation.ts`。

## 问题

用户在做尽调动议时被一张张审批卡打断，卡面写着「允许本次操作使用 danger-full-access 权限：能力探针：确认本机 shell 出网是否可用」。
根子在公司的取证手册：三个 CEO skill 教角色「先打能力探针（一次 `web_search` + 一次 `bash curl`）」，并断言「shell 出网不受限」。
而在 DSH 的 `workspace-write` 下，bash 触网不在沙箱内——它是一次 `danger-full-access` 申请，必须人点批准。角色越照手册办事，用户被弹得越多。
这不是偶发：6 个 preset 注释与 3 个 skill 都把「一次无沙箱环境的实测」写成了产品事实。

## 决定

公司角色的外部事实取证只走 `web_search` / `web_fetch`；**`bash` 不是网络通道**。
`web_fetch` 被域名检查拦住 = 这条通道关闭：记事实缺口、依赖任务标 `pending-sources`、交人决定。
取消 `curl` 的"能力探针"；DoH / `--resolve` 只在人明确为这场动议开网络通道后才可用（仍走 bash，仍要人批准）。

由此立**常设规则**（规则正文 = [policy §P4](../../../docs/policy.md#p4-工具态与越界写入) 第 4 条「零审批纪律」，理由住本篇）：
**会弹用户授权（sandbox 升级 / approval）的动作默认不做**——先找免审批通道，没有就停手说「这条路要授权」，交人显式定档位。
反复弹授权是严重设计失误：批准后跑的仍是同一条无围栏命令，卡片只消耗注意力，还会把「点同意」训成肌肉记忆。

## 备选方案

- **保留 curl，教用户点批准**：把一次"假的全权授权"训练成肌肉记忆，正是审批疲劳与体验崩塌的来源；用户已明确否决。
- **改 DSH 上游让 bash 网络免审批**：上游不是我们的仓库（用户裁定），且 `workspace-write` 下网络本就该受沙箱约束。
- **在 pack 里自建网络代理工具**：换一个工具名解决不了"谁去要权限"，还新增一块要长期维护的公开工具面。
- **只删"能力探针"一句、保留 playbook 的 curl 首选**：探针源与通道源不同步，角色读 playbook 仍会回到 curl 路径；必须一起改。

## 后果

- **付出**：没有 `curl` 兜底后，`web_fetch` DNS 拦截的站点真的取不到；这类动议只能带 `pending-sources` 收口，或在人开通道后补。
- **买到**：公司会话不再因为"看一眼网页"把用户拖进全权审批；取证通道与沙箱事实一致（能走的就是工具通道）。
- **不变**：`web_search` 成本仍是一次完整模型回合；`web_fetch` 仍只收公开 HTTP(S)。

## 未覆盖轴

- [unprovable] 模型是否真的不再选 bash 网络：无 keyless 判据，只能看线上审批事件。
- [environment-gap] 本机 `sandbox-exec` 被禁 → 任何 `bash` 调用（含本地命令）仍会要 danger-full-access；这是部署态，本条决定不消除。
- [covered] `web_fetch` 的 DNS 拦截行为：工具层事实，随 vendor pin 走，不归本仓判定。

## 验证

- 内容面（Pin）：`pnpm test tests/presets` 的 `network-channel.spec.ts`（断言清单与红配方见 spec 头注）；红样 = 把旧文案放回真树后的 `AssertionError … to deeply equal []`，报出命中的文件与原文片段。
- 注入面：`pnpm verify` 的 `replay-fixture-freshness`——手册一改它就报「注入手册第 N 行与现行不一致」（逐场景点名），刷新录制后绿；`replay-smoke` 的 full 档零 diff 是最终判据。
- 挂载面：`node checks/lanes/preset.entry.mjs`，红样 = `preset-smoke: … FAIL`（任一 preset 行或 skills 组合坏掉）；它只证明挂得上，不证明模型换路。
- 结构面：`pnpm verify` 的 `content-contract` / `doc-taxonomy` 在 skill 文件缺 frontmatter 或被误链时红。
- 行为面：没有 keyless 判据（Pin 只到内容面）——可观察的失败是会话日志里再次出现 bash 网络审批，只能人工复核。
