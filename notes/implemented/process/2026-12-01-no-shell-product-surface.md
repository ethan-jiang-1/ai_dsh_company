# Agent Note: 公司产品面不挂 `shell`——角色只在 workspace 内用手

Status: implemented

> Owns: `packages/company-pack/presets/worker/agent.cordis.yml`
> Pin: tests/presets/network-channel.spec.ts
> Supersedes: 无

> （2026-12-01）

> 关联：[BUG-428](../../../_backlog/_archive/fixed_bugs/BUG-428-company-roles-mount-bash-approval-storm.md) · 前篇 [网络取证不走 bash](./2026-12-01-network-never-via-bash.md) · 工具面事实 = `vendor/dsh/packages/fs/{tool-fs,tool-fs-search}/src`（`read`/`write`/`edit`/`read_image`/`glob`/`grep`）· 成员不能提问 = [human-interface](../../../packages/company-pack/content/generic/human-interface.md)

## 问题

用户随口一句「公司现在手头有什么活」，界面弹出一张 `danger-full-access` 审批卡，轮次停在那里等人点。
复盘：CEO 挂 `tool-bash`，模型的习惯动作是 `ls`/`wc -l`/`tail` 看盘；本机 `sandbox-exec` 不可用 ⇒ DSH fail-closed ⇒ 每次 shell 都是一次升级申请。
前一篇（`network-never-via-bash`）只清了「教角色用 bash」的**文案**，通道本身还在——角色照旧会伸手，用户照旧被弹。
更深一层：**公司所有工作内容本来就在自己的 workspace 里**——看盘、数文件、比内容、看图，`read`/`write`/`edit`/`glob`/`grep`/`read_image` 全都覆盖。也就是说，shell 在这个产品里不是"能力"，是**唯一的越界入口**。

## 决定

**公司 9 个 preset 一律不声明 `tool-bash`**（6 角色 + `worker` / `worker-orchestrator` / `quality-loop-producer`），模型可见正文里凡提 bash/shell 必须是禁止语境。

三条支撑事实：

1. **能力已覆盖**：`glob` 按 mtime 排序返回路径（"最新两个文件"直接可答），`read` 带行号（数行直接可数），`grep` 搜内容，`read_image` 看图——都在 workspace 内。
2. **成员弹不出卡**：委派成员会话的 `request_signoff`/问询一律自动拒绝且人看不见（[human-interface](../../../packages/company-pack/content/generic/human-interface.md)）⇒ 成员手里的 shell 不是"可能弹卡"，是**必然空转到失败**。
3. **产品身份**：用户是业务负责人，不是运维（[policy §P4](../../../docs/policy.md#p4-工具态与越界写入) 第 5 条）。要用户裁决"要不要给 AI 全权"是产品失败，不是问句。

## 备选方案

- **只删六个角色、留 support 三档**：support 档确实在委派会话里跑，而成员弹不出审批卡 ⇒ 留下的不是能力，是死路；且同族不一致，下一个人会照 support 的样子把 bash 加回来。
- **保留 bash + 文案严令"不许用"**：已实测反例（BUG-428 r4）：规矩加上后仍 2/5 轮弹卡——模型在"找不到文件"时会退回最熟的手。
- **改公司会话默认 `danger-full-access`**：撤围栏治标，把越界变成默认，代价整个产品面。
- **自建一个受限 shell 工具**：等于替上游重做 `tool-fs`，还要长期维护一个公开工具面；现有 fs 工具已经够用。

## 后果

- **付出**：彻底失去"跑命令"的能力——真正需要执行构建/测试的活（例如跑整套检查）不能在公司会话里做，只能交外部 CI 或人。这是有意的：需要跑东西的场合本来就不该由一个业务角色在用户桌面上跑。
- **买到**：普通提问不再把用户拖进权限裁决；沙箱不可用的主机上公司会话也不再是"每轮一张卡"。
- **未覆盖**：模型习惯残留仍会试一次不存在的 `bash`（得到 `unknown tool`，无审批、无权限风险，只多一步）；`vendor` 的 `tool-bash` 错误串仍教「otherwise switch the consumer to danger-full-access」——上游面只登记反哺。
