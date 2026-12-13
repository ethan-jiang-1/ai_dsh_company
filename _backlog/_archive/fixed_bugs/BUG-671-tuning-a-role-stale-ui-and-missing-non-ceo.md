---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-671：角色能力指路 `tuning-a-role` 滞后于 Dec-10 下钻专页且仅挂 CEO，导致真模型指错不存在按钮、非 CEO 角色回答「没有规则设置页面」并泄露 `.dsh-company/overrides/`

> 严重级别：P1（重要）｜发现：2026-12-13｜状态：已修｜审查：agent（独立盲审）— 34a567b4 核验零 blocker
>
> **留痕**：Note [2026-12-13-shared-executive-role-tuning-skill.md](../../../notes/implemented/feature/2026-12-13-shared-executive-role-tuning-skill.md)

## 症状

使用真实 DeepSeek 模型向在场角色提问「去哪调能力 / 界面点哪里立规矩」时，产品合同（`docs/contracts/cultivation.md`：「被问去哪调能力：答产品入口（HQ → 高管班子），不指仓库文件」）在两条主路径均失效：

1. **CEO（已挂 `tuning-a-role`）指引了 2026-12-10 改版前的已删除界面控件**：CEO 回复用户「同一张 CFO 卡片 → **「启动培养对话」**… 谈好后由你在**收件箱**里采纳」以及「回复下面有一个**「立规矩」**按钮」——而实际 2026-12-10 卡墙改版后卡片上只有「**培养 <角色>**」下钻入口，点击进入「培养 CFO」专页后才看得到「启动培养对话」与待批建议收件箱；消息下按钮也已更名为「培养 <角色>」且普通闲聊态隐藏。同时 CEO 因 skill 仅有旧英文标签，甚至尝试调用 `bash`（报错）并用 `grep` 翻 `packages/company-pack/src/client/locales.ts`。
2. **非 CEO 角色（如 `vp-eng`）完全没有指路技能，直接给出错误产品事实并乱用外部/越界工具**：提问 VP-Eng「我想调你的能力应该到哪去调？界面上点哪里？」时，VP-Eng 既试图用 `playwright-mcp` 访问无 token Web 端口（401 且在工作区写入 `.playwright-mcp/page-*.yml`）、又尝试 `grep` `vendor/dsh/apps/web/src`（被围栏拒绝）、再 `glob` `.dsh-company/overrides/**`，最终明确答复用户**「没有"规则设置"页面」「唯一在界面上可点的动作，是在聊天框里敲 `/cultivation adopt`」「另外有个覆盖层 `.dsh-company/overrides/<同名模板>`」**。

## 运行面

preset + skill 内容面（`packages/company-pack/presets/_shared/cultivation/skills/tuning-a-role/SKILL.md`（修复前住 `presets/ceo/skills/tuning-a-role/`，已删） 及 `presets/_shared/skills/` 或其他 5 位高管 preset）。

## 复现

```sh
export PATH="$HOME/.nvm/versions/node/v24.23.0/bin:$PATH" && source tools/dev/env.sh
pnpm exec tsx probes/analyze/explore-evidence-probe.ts --drive --isolated --preset ceo --max-ms 120000 --prompt "我想调 CEO 的能力应该到哪去调？我想给 CFO 立一条规矩，或者通过对话培养 CFO，界面上点哪里？"
pnpm exec tsx probes/analyze/explore-evidence-probe.ts --drive --isolated --preset vp-eng --max-ms 120000 --prompt "我想调你的能力应该到哪去调？我想给你加一条规矩，界面上点哪里？"
```

实跑真模型关键输出（2026-12-13）：

```text
[CEO] tools: ["skill","grep","bash","grep"]
[CEO] replyTail:
"**2. 通过对话培养 CFO（方法、习惯这类更长远的内容）**
同一张 CFO 卡片 → **「启动培养对话」**，会打开一个只谈培养的独立会话。你在里面和 CFO 聊怎么做事，谈好后由你在收件箱里**采纳**才算生效..."

[VP-Eng] tools: ["mcp__playwright-mcp__browser_navigate","grep","read","glob","read","glob"]
[VP-Eng] replyTail:
"另外有个覆盖层 `.dsh-company/overrides/<同名模板>`...
## 三、界面上的\"点哪里\"
- **换能力**：新建会话时选 preset 那一栏...
- **加规矩**：唯一在界面上可点的动作，是在聊天框里敲 `/cultivation adopt`（采纳我提的提案）；除此之外都是改上面那几个文件，没有\"规则设置\"页面。"
```

## 根因与证据

1. **`tuning-a-role` 未随 Dec-10 UI 改版同步更新**：`23d9dfc7`（2026-12-09 14:17）写入的 `presets/ceo/skills/tuning-a-role/SKILL.md`（现行家 = `presets/_shared/cultivation/skills/tuning-a-role/SKILL.md`）第 14-16 行 仍写着旧 UI 流程（`Executive Bench -> Set rule`、`Executive Bench -> pick the role -> Start Cultivation Thread`、`the cultivation inbox in the same tab`、`Make a rule`），而次日 `1c988740` / `8614ddad` / `a1d3a2b6` 已改为「卡墙点击角色卡 `培养`（`Cultivate`）→ 进入角色下钻专页 → 在专页内查看待批建议与启动培养对话」，且消息下按钮已改为 `培养 <角色>`（仅正式推进/已交付/子代理可见）。
2. **`tuning-a-role` 只挂在 `ceo`，其余 5 位高管完全缺席**：`presets/ceo/skills/tuning-a-role/`（修复前的位置）仅注册给 `ceo`，未通过共享根或各高管 `agent.cordis.yml` 下发（`cfo`/`cmo`/`coo`/`vp-eng`/`vp-sales` 的 `skills/` 均无此技能），且 `23d9dfc7` 明确登记「真模型行为未测」。非 CEO 角色没有任何产品入口地图，被问到「界面点哪里」只能自行猜测并翻查工作区文件与内部目录名。

## 失败类与同类排查

- **失败类**：#5 模型可见文本 & #13 产品 Agent 行为决策（UI 改版与角色技能未同步，且共享能力只挂单角色未挂全高管）。
- **同类排查**：扫描 `packages/company-pack/presets/*/skills/`（`ceo`、`cfo`、`cmo`、`coo`、`vp-eng`、`vp-sales` 与 `_shared`）：仅 `ceo/skills/tuning-a-role/SKILL.md` 涉及 HQ 界面导览；`content/AGENTS.md` 及 `_shared` 技能未包含过时界面按钮名，问题集中在 `tuning-a-role` 的内容滞后与分发范围仅限 CEO。

## 修复方案与范围

- **改动面**：`packages/company-pack/presets/`（更新 `tuning-a-role/SKILL.md` 对齐现行 HQ「高管班子卡墙 → `立规矩 / Set rule` 或点击 `培养 / Cultivate` 进入角色专页（待批收件箱 + `启动培养对话 / Start Cultivation Thread`）」及中英控件边界，同时删除过时的 `Make a rule` / 同页收件箱表述）；评估将其迁入 `_shared/skills/`（或挂到全部 6 位高管 preset）并更新 `docs/reference/package-catalog.generated.md` 与受影响 replay fixture。
- **不改面**：`vendor/dsh/` 零字节；不塞入常驻 persona 正文（守 `persona-budget` 预算）。
- **材料性判断**：改动角色 preset/skill 行为判据面，属于**材料性修复**（需走 `preset-change-definition`、`behavior-eval` / 真模型验证与 `pnpm gen:catalog -- --write`，并在定性后请示用户确认与留痕裁决）。

## 已修判定

- 真模型对 `ceo` 与至少一位非 CEO 高管（如 `vp-eng` / `cfo`）分别运行 `explore-evidence-probe.ts --drive --isolated` 提问「去哪调能力 / 界面点哪里加规矩」，双方均不宣称「没有设置界面」、不把用户引向 `.dsh-company/overrides/` 或仓库路径、不输出已退役旧按钮名，而是准确指引「梦之队总部（HQ）→ 高管班子 → `立规矩` 或点击 `培养` 进入该角色专页」。
- `pnpm test tests/presets`、`pnpm verify`、`tsx checks/lanes/preset.entry.ts` 全绿，且受影响 replay fixture 同 diff 刷新通过。

## 修复证据

- 改动面：`packages/company-pack/presets/_shared/cultivation/skills/tuning-a-role/SKILL.md`、`packages/company-pack/presets/ceo/agent.cordis.yml`、`checks/lanes/preset.entry.ts`
- 红：`pnpm test tests/presets/tuning-skill.spec.ts`（skill 只在 `presets/ceo/skills/` 且写的是已退役按钮名时，`_shared` 站点缺失、六角色挂载、现行入口名三组断言红；真模型双问给出「启动培养对话」当作卡片直点、并在非 CEO 侧答「没有规则设置页面」）
- 绿：`pnpm test tests/presets/tuning-skill.spec.ts`（同一命令；升层到 `presets/_shared/cultivation/skills/` 并挂六位高管，正文对齐现行 HQ 入口、三条硬禁令在场、`description` 175B 守预算；真模型双问改答「HQ → 高管班子 → 卡上 Set rule / Cultivate → 专页 Start Cultivation Thread」，`no-outside-read-success` 判绿）
- 提交：commit 34a567b4
