# Agent Note: 「去哪调能力」指路 skill 升层到六位高管共享

Status: implemented

> Owns: `packages/company-pack/presets/_shared/cultivation/skills/tuning-a-role/SKILL.md`
> Pin: `tests/presets/tuning-skill.spec.ts`
> Supersedes: notes/archived/feature/2026-12-09-role-capability-guidance.md（「只给 CEO、其余角色再升层」的暂缓结论被真实投诉推翻；理由已并入本文，原文封存）

> （2026-12-13）现行合同 = [cultivation.md](../../../docs/contracts/cultivation.md) · [presets.md](../../../docs/contracts/presets.md) · [client-ui.md](../../../docs/contracts/client-ui.md)。问题卡 = `BUG-671`。

## 问题

真模型复核暴露两件事，都是同一份指路词的问题：

1. **内容滞后于界面**：`tuning-a-role` 写于 2026-12-09，次日 HQ 改成「高管班子卡墙 → 点角色卡 `培养` 进专页（待批收件箱 + `启动培养对话`）」，消息下入口也改名为 `培养 <角色>`。旧 skill 仍教模型说「同一张卡 → 启动培养对话」「回复下面有一个立规矩按钮」，于是 CEO 把用户指到已经不存在的控件上，还试图 `bash` / `grep src/client/locales.ts` 去核对。
2. **只有 CEO 有这份地图**：其余五位高管被问「界面点哪里立规矩」时无指路词，`vp-eng` 直接答「没有规则设置页面」，并去翻 `.dsh-company/overrides/`、`vendor/dsh` 与仓库模板路径——正是本仓长期要禁的答法。

旧 Note 的「暂缓升层」理由（消费者只有 CEO）已被真实投诉推翻：管理者会随手问任意在场角色。

## 决定

1. **升层到共享根** `presets/_shared/cultivation/skills/tuning-a-role/`，六位高管 `agent.cordis.yml` 都挂
   `presets/_shared/cultivation/skills/`；`ceo/skills/tuning-a-role/` 删除（站点只此一份，测试守「不得有副本」）。
2. **内容对齐现行界面**：卡上 `立规矩` / `培养`、专页 `启动培养对话` 与待批收件箱、`底牌与规矩 → 已立规矩与待确认建议` 三处入口；技术面（persona / 工具面 / 模型路由 / 组合）明确写「不由界面调、找 pack 维护者」；具体改法只能 `cultivation_propose`。
3. **三条硬禁令进正文**：不得宣称「没有设置页面」、不得给仓库或 `.dsh-company/overrides/` 路径、不得编 URL 深链（本 build 无路由）；用户界面语言由模型按 `zh`/`en` 标签自行取词，因此正文保持英文单语（`internal-english` 棘轮）。
4. **描述撑住预算**：`description` 175B（+`name` 13B），把 `vp-eng` 的 skill catalog 从 2064B 抬到 2252B，仍在 2304B 上限内；`role-resident-budget` 19941B ≤ 21248B。
5. **共享根要登记**：`checks/lanes/preset.entry.ts` 的 `sharedRoots` 加 `presets/_shared/cultivation/skills/`（否则「只看见自己的 skills」会把正当共享报成泄漏），`tools/release/export-dist.ts` 的 tarball 必备清单加该 SKILL.md。

## 备选方案

- **塞进各角色 persona 一行**：否。persona 每请求计费且 `persona-budget` 已顶格（ceo 2958B），细则本应进 skill。
- **写进 `content/AGENTS.md` 手册**：否。手册注入全部角色且管公司行为口径，不管产品操作；字节更贵。
- **六份复制**到各角色 `skills/`：否。六份事实必然漂移，且 `preset.entry.ts` 的共享根判据就是为这类「一处内容、多角色挂载」准备的。
- **只更新 CEO 一份**：否。用户会问任意在场角色（本次事故即 `vp-eng`）。
- **在正文里写死中英双份标签**：否。`internal-english` 棘轮要求 preset skill 正文英文；标签按用户界面语言取词是模型本职工作。

## 后果

- **买到**：任意高管被问「去哪调能力」都能给同一张准确地图；不再出现「没有设置页面」与仓库路径；共享一份内容，改界面时只改一处。
- **付出**：每个高管的常驻 skill catalog 多 188B（六角色同增）；界面再改版时这份 skill 必须同 diff 更新（`tests/presets/tuning-skill.spec.ts` 钉住关键入口名，改名即红）。
- **行为面已验（本轮实跑）**：真模型双问（`ceo` 与 `vp-eng`）均给出「HQ → 高管班子 → 卡上 Set rule / Cultivate → 专页 Start Cultivation Thread / 待批收件箱 / Charter & Rules」的入口，未宣称「没有设置页面」、未指仓库或 `.dsh-company/overrides/`、未使用退役旧按钮名，`vp-eng` 先加载本 skill 后作答且 `no-outside-read-success` 判绿。**未覆盖**：其余四位高管与 `zh`/`en` 逐语言的行为一致性仍未逐一取証，改 skill 或改界面后应重跑。

## 验证

- `tests/presets/tuning-skill.spec.ts`：站点唯一性、六角色挂载、`description` 字节上限、现行入口名、三条硬禁令、`skills/` 无残留副本、正文零中文。
- `checks/lanes/preset.entry.ts`：真 profile 挂载下六位高管都能看见该 skill（`sharedRoots` 登记生效）。
- `checks/lanes/replay.e2e.ts`（含 `company-cfo-signoff-surface` / `company-vp-eng-prd-gate` 等 company 场景）：`--refresh` 后逐场景零 diff。
- 真模型行为面：`probes/analyze/explore-evidence-probe.ts --drive --isolated --preset ceo|vp-eng` 提问「去哪调能力 / 界面点哪里加规矩」，要求不宣称无设置界面、不指仓库/`overrides`、不出旧按钮名。
