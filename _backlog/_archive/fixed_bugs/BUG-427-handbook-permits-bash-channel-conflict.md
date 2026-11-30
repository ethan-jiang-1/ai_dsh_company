---
status: 已修
severity: P1
opened: 2026-12-01
---

# BUG-427：出厂手册仍把「approved bash channels」列为可用取证通道，与技能新口径相反

> 严重级别：P1（重要）｜发现：2026-12-01｜状态：已修（`22320a47`）｜审查：agent（独立只读盲审）— 首轮 4 阻断（手册漏回 `browser-use` 工具通道 / 守卫 helper 与 import 缺失 / Note `Owns` 与卡面矛盾 / 断言声称面与实现不一致）全部修毕，修后 `verify`/`test`/`typecheck`/`lint`/`preset.entry` 复跑绿｜留痕：[Note](../../../notes/implemented/process/2026-12-01-network-never-via-bash.md)（与 BUG-426 同一提交收口）
>
> **留痕**：Note [`2026-12-01-network-never-via-bash`](../../../notes/implemented/process/2026-12-01-network-never-via-bash.md)（该 Note 的 `Owns` 钉的是 playbook 单路径；本手册是同一条决定的第二个落点，理由与备选住该 Note）。

## 症状

`packages/company-pack/content/AGENTS.md:34`（随每个公司会话注入 system prompt 的出厂手册）仍写：

> **Evidence capability boundary**: `web_fetch` may be blocked by domain/DNS checks; when external retrieval is permitted by the session's active sandbox and approval policy, use `web_search` or approved `bash`/`browser` channels per CEO skill `fact-finding-playbook`; never bypass sandbox or permission denials — escalate via HITL only after permitted channels are exhausted.

而 `fact-finding-playbook` 已在 `8668655b` 明确：**bash 不是网络通道**，触网即 `danger-full-access` 申请；DoH/`--resolve` 只在人明确开通道后可用。
同一条会话里，手册说「可用 bash 通道」，技能说「不许」，角色取手册（system prompt 比按需加载的 skill 更靠前）⇒ 老行为会复燃。

## 运行面

`content`（只读出厂手册，注入 system prompt）+ `presets/**`（技能文案）。两处都是本包对模型可见的行为面。

## 复现

```sh
grep -n "approved \`bash\`/\`browser\` channels" packages/company-pack/content/AGENTS.md
grep -n "Network never goes through \`bash\`" packages/company-pack/presets/ceo/skills/chairing-staff-meeting/SKILL.md
```

两条同时存在即复现：同一仓库对同一动作给出相反授权口径。

## 根因与证据

- 根因：`8668655b` 只改技能与 preset 注释，没有回收手册里「approved bash channels」这句；手册是 **shipped content**，与技能同属 model-visible 面，本应同 diff 对齐。
- 证据：`content/AGENTS.md:34` 原文；三份 `snapshots/replay/*/replay/system-prompt.expected.md`（`company-handbook-smoke` / `company-cfo-signoff-surface` / `company-vp-eng-prd-gate`）逐字包含这句，说明它确实进 system prompt。

## 失败类与同类排查

- 失败类 = 「同一规则两个 owner、改一处漏一处」（同类：手册与技能对 HITL、present 顺序、pending-sources 的各一份表述）。
- 扫了什么：`packages/company-pack/content/**` 搜 `bash`/`curl`/`web_fetch`；仅此一句把 bash 列为可用取证通道。
- 不扫：`vendor/dsh` 文档（上游工具说明，不属本包口径）。

## 修复方案与范围

- 把该句改成与技能一致的口径：外部取证经 `web_search` / `web_fetch`；需要越过沙箱或审批的通道**不算可用通道**——记事实缺口、依赖任务标 `pending-sources`、交人决定。
- **同 diff 必须更新**三份 `system-prompt.expected.md`（逐字包含该句）与 [BUG-426](BUG-426-replay-fixture-stale-skill-catalog.md) 的技能目录，否则 replay 红。
- 明确不改：手册其余段落；`vendor/`。
- 材料性：触碰 shipped content（公司行为面）⇒ 材料性，需用户授权。

## 已修判定

1. `content/AGENTS.md` 不再把 bash 列为取证通道（grep `approved \`bash\`` 为 0）；
2. 三份 `system-prompt.expected.md` 与手册逐字一致，replay 车道绿；
3. 与 BUG-426 同一提交收口（两份期望产物同源）。

## 修复证据

- 改动面：`packages/company-pack/content/AGENTS.md` · `tests/presets/network-channel.spec.ts`
- 红：先加第 4 条断言、手册仍是旧句时 `pnpm test tests/presets` 失败（`network-channel.spec.ts → 出厂手册不把 bash 写成可用的取证通道（BUG-427）`：`content/AGENTS.md → approved `bash``）。
- 绿：改手册后同一条命令 `pnpm test tests/presets` 通过（14 files / 142 passed）；`pnpm verify` 的 `replay-fixture-freshness` 先报 3 个场景「注入手册第 34 行与现行不一致」→ `--refresh` 后 PASS。
- 提交：commit 22320a47
