# Agent Note: 首次使用用户四层渐进式上手体验（零等待导览 · 自动退场 · 零写盘样例预览）

Status: implemented

> Owns: `packages/company-pack/src/client/ux/onboarding-state.ts#deriveUserOnboardingGraduated`
> Pin: `tests/client/ux/onboarding-ux.spec.ts`
> Supersedes: 无

> （2026-12-30）；现行合同 = [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md) · [`docs/contracts/presets.md`](../../../docs/contracts/presets.md)。

## 问题

首次使用的业务管理者面对梦之队存在四处叠加摩擦：① 直接问 CEO「怎么用你」时，模型先做多轮文件读取并弹出阻塞式追问，首字严重延迟且泄漏内部文件路径、对界面盲视；② 空白新会话未注册 `conversation.input.placeholder`，仍露出上游编码代理占位语；③ 梦之队总部 HQ 空盘首屏被「暂无待拍板 / 暂无重点工作」两个空框占据，且示范场景全为重型长流程，缺少快速看懂终态与轻起手阶梯；④ 邻近会话反复出现「图标不一样 / 上下文在哪 / 去哪看分工」的发现性困惑。同时必须严守 Day 7+ 白纸克制（不回填 `conversation.hero.options`）、`vendor/dsh/` 零改动、以及 `handbook-budget` 上限零膨胀。

## 决定

将「用户级产品上手（是否理解梦之队怎么用）」与「工作区级底牌定制（`company.md` `sample: true`）」正交解耦，在零改 `vendor/dsh/` 与不提高任何预算上限的前提下落地四层渐进式上手：

1. **对话侧零等待自引导**：新增六高管共享 `getting-started` skill（住 `packages/company-pack/presets/_shared/onboarding/skills/getting-started/SKILL.md`），登记进 `checks/lanes/preset.entry.ts` 与 `tools/release/export-dist.ts`；在 CEO `persona` 中收紧冗余措辞写入快路径不变量（零读盘/零 glob、零内部路径、禁阻塞式 `ask_user_question`、按用户界面语言给真实 UI 地图与三段式起手例句）。通过精炼 `quality-loop` frontmatter 描述腾出字节，守住现有 `persona-budget` 与 `skill-catalog-budget` 上限。
2. **空白页原生防冻屏与用户级自动退场**：在 `register-s2-ux.ts` 注册 `conversation.input.placeholder`（六高管各自双语角色化占位，常驻零噪音）与 `conversation.input.dock`（仅对未毕业空白公司会话渲染三枚「预填不自动发」胶囊 + 一键隐藏；不挂 `conversation.composer.dock`，规避上游 Hero 不渲染 `composer.dock` 的约束，改由 `input.dock` 按 `isBlank` 门控）。退场由 `deriveUserOnboardingGraduated` 驱动（显式隐藏、出现正式动议、或累计足够已启动非工坊公司会话后写入浏览器存储，跨工作区永久退场，零写盘污染）。
3. **总部 HQ 空盘重构与只读成品样例预览**：在单节点空盘（无正式事项且无待拍板）下，以 `HqDay0WelcomeDeck`（三步心智条 + 一键开聊 + 5 秒只读样例预览 + 内联示范底牌提示）与三档阶梯起手卡（热身 / 定制或本周优先项 / 红线拍板，重型示范收进独立折叠区）替代双空框；`HqSamplePreviewModal` 采用内存只读呈现零写盘零 token；HQ 顶栏增补低调「使用速查」弹窗作为后手（不污染 `/` 命令菜单）。产生正式事项或待拍板后自动切回原有老板早报。
4. **首轮后渐进微引导**：`SessionRowPulseHover` 补充推进/已交付悬停自解释文案（普通 CEO 纯对话仍保持静默留白）；非 CEO 专项会话 `@role` 补全对其他角色附加「仅提及，直聊请顶栏切换」消歧提示；`HuddleRibbon` 首次推进且右栏收起时使用引导文案，用户点击展开一次后恢复极简常态。

## 备选方案

- **新增 `/guide` 斜杠命令作为主引导入口**：新用户不知敲斜杠命令，空白会话亦无法渲染 `CommandView` 卡片（`BUG-554`），且违背 `/` 菜单净化原则；改为 HQ 顶栏低调速查弹窗做后手。
- **恢复 `conversation.hero.options` 挂起手菜单**：违背既有白纸起手决定，且触发 `cdp-probe` 的 `heroOptionsLeaked` 守卫；改用原生 `conversation.input.placeholder` 与自动退场的 `conversation.input.dock`。
- **引导点击「触发一次真跑演示」替代只读样例预览**：真跑耗时长、消耗 token、未配 Key 时直接撞墙，且可能向用户盘写入假数据；改用零等待零写盘的 `HqSamplePreviewModal`。
- **把上手卡片挂进 `conversation.composer.dock`**：源码核查上游 `InputBar.tsx` 在 `variant === 'hero'` 空白页根本不渲染 `conversation.composer.dock`，只能改挂空白页真实渲染的 `conversation.input.dock`（且与推进态 `HuddleRibbon` 天然互斥）。

## 后果

- **买到**：新用户在 0s（HQ）、5s（只读成品预览）、10s（空白页占位与可改预填胶囊）、15s（对话零读盘快路径）四个正门都能低成本理解核心差异化；已毕业用户与 Day 7+ 熟手零打扰回到纯净白纸；零改 `vendor/dsh/`、零污染 `.dsh-company/`、零提高提示词预算上限。
- **付出**：`getting-started` 共享 skill 与界面入口文案耦合（改 HQ/右栏入口名时须同步更新该 skill 并受测试守卫）；`quality-loop` frontmatter 描述被精炼，相关 replay 录制夹具须同 diff 同步刷新。

## 验证

- `tests/presets/getting-started-skill.spec.ts`：守卫共享站点唯一性、六高管挂载、英文正文、字节上限、零读盘/零内部路径/非阻塞硬规则及 CEO persona 快路径；删除规则或留副本即红。
- `tests/presets/presets.spec.ts` 与 `tests/presets/network-channel.spec.ts`：守卫 CEO 轻重分流及录制 skills catalog 与现行 `SKILL.md` 同源。
- `tests/client/ux/onboarding-ux.spec.ts`：守卫退场状态机、存储异常容错、六高管占位语、`standard`/工坊隔离、预填不自动发、输入/隐藏退场与 SlotTestRuntime HMR 卸载；恢复自动发送或漏卸载即红。
- `tests/client/ux/company-hq-wave3-b2.spec.ts`：守卫 HQ 空盘欢迎区替代双空框、只读样例预览与速查弹窗、正式事项出现后自动退场与英文零残中。
- `tests/client/ux/huddle-ribbon.spec.ts`、`tests/client/ux/session-chrome.spec.ts`、`tests/client/ux/company-triggers-shortcuts.spec.ts`：守卫首次推进微引导、悬停自解释与 `@role` 消歧。
- `checks/lanes/preset.entry.ts` 与 `checks/lanes/ui-scene.entry.ts`（含 `--audit-layout --slash-check`、`--lang en`）：真 profile 挂载与真 Chromium 多视口双主题对比度/布局验证。
