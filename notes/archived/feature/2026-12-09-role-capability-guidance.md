# Agent Note: 角色被问「去哪调能力」时按产品入口指路，不给仓库路径

Status: implemented
Archived: 2026-12-13

> Owns: `packages/company-pack/presets/ceo/skills/tuning-a-role/SKILL.md`
> Pin: `checks/lanes/replay.e2e.ts`
> Supersedes: 无

> （2026-12-09）现行合同 = [cultivation.md](../../../docs/contracts/cultivation.md) · [presets.md](../../../docs/contracts/presets.md)。

## 问题

管理者问 CEO「我想调 CEO 的能力应该到哪去调」，CEO 给出的是仓库文件路径（角色章程、preset、`.dsh-company/overrides/`），其中一个目录其实存在——它拿 glob 判目录存在性，而 glob 只返回文件。
根因不在模型笨：角色 skills 只有公司业务方法论，没有产品入口地图；fs 围栏又让它看不见仓库，于是只能把「看得见的文件」当答案。

产品里其实已有一键入口：HQ →「高管班子」→「立规矩」/「培养工坊」，采纳后落 `<DSH_HOME>/company/methods/<role>/`，新会话生效、pack 升级不擦；正式会审或出成品后，回复下还有「记成规矩」。缺的是**指路词**，不是能力。

## 决定

1. 新增 CEO 专属 skill `tuning-a-role`（`presets/ceo/skills/`）：把「调能力」类问题映射到产品入口（HQ → 高管班子 → 立规矩 / 培养工坊 / 收件箱），写明技术面（persona、工具面、模型路由、组合）不由 UI 调、要找 pack 维护者，并指定角色只能用 `cultivation_propose` 提案、不能自采纳。skill 的 catalog 描述即常驻的指路词，随每轮注入，不占 persona 预算。
2. 明确**不造 URL 深链**（理由见备选）。

## 备选方案

- **在 CEO persona 加一行路由**：否。常驻 persona 预算已到顶（`handbook-budget` 的 persona-budget 子判据按字节判，超即红），且细则本应进 skill；catalog 描述已承担常驻可见的指路词，persona 加行只会挤掉既有不变量。
- **加 Web 端 hash 深链**（`#company/hq/...` → `openHq('cultivation', { cultivationRole })`，零改 vendor，客户端已有该入口）：否。入口今天就在回复下方与 HQ 页签里，URL 只多一层；且端口随观察窗重启变化、模型只拿到不带 token 的 base URL（同浏览器靠 30 天 cookie 可用，跨浏览器/分享必失效）。重开条件 = 出现「必须分享或收藏到某个面板」的真实诉求。
- **把产品地图写进 persona 正文**：否。persona 每请求计费，方法类细节不进 persona（[content-charter](../../../docs/contracts/content-charter.md) 红牌）。
- **写进公司手册 `content/AGENTS.md`**：否。手册管公司行为口径，不管产品操作；且注入全部角色，成本更高。
- **放进 `_shared/skills` 给全角色**：暂不。当前消费者只有 CEO（「调谁的能力」都从 CEO 入口进来）；其他角色真被问到时再升层，届时按 capability-addition 点名第二消费者。

## 后果

- **买到**：CEO 被问「去哪调」时给可执行入口 + 一句下一步；技术面不会被误导成改文件；有具体改法时走 `cultivation_propose` 进收件箱等采纳。
- **付出**：CEO skill catalog 多一条（常驻 2KB 量级以内）；`company-handbook-smoke` 的系统提示词 sidecar 随本 diff 更新；回答里没有可点 URL（skill 明说本 build 无路由）；persona 不承载该规则，模型须靠 catalog 描述自行加载 skill（见「未覆盖」）。

## 验证

- `checks/lanes/replay.e2e.ts --scenario company-handbook-smoke`：系统提示词 sidecar 逐字比对；删 persona 行或 skill 即红。
- `checks/lanes/preset.entry.ts`：真挂载并断言 CEO 只看见自己的 skills；skill 缺席或 frontmatter 坏即红。
- **未覆盖**：模型是否真按此指路（行为面）。keyless 判据只钉注入面与挂载；要判行为需真模型 eval，本 diff 未新增。
