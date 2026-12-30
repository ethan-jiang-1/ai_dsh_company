# Agent Note: HQ 页签名 = 页内承诺，且页面级页签用上游 `SegmentedTabs`

Status: implemented

> Owns: `packages/company-pack/src/client/ux/company-hq.tsx#HqSection`
> Pin: `tests/client/ux/company-hq.spec.ts`
> Supersedes: 部分 notes/implemented/feature/2026-12-06-v65-slice4-chairman-hq-charter-and-inline-coaching.md（HQ 四空间的页签命名与内容归属；该 Note 的 `/cultivation enact`、底牌活读与规矩库决定不受影响）
>
> **2026-12-30 部分被取代**：HQ 四页签及其命名/控件、规矩库留底牌页、底牌与红线备选否决，见 [HQ 整屏信息架构](2026-12-30-hq-whole-screen-ia.md)；培养下钻专页决定继续有效。
>
> **2026-12-09 部分被取代**：「高管班子」页顶的卡墙升为卡墙 ↔ 下钻专页两态、页内角色药丸与「只读视角」退场、深链直落专页（原「滚到培养板」锚点删除）见 [培养下钻专页与事故现场入口](2026-12-09-cultivation-drilldown-and-scene-bubble.md)；该条当时确认的页签命名、内容归属与页签控件，已于 2026-12-30 被上方整屏 IA Note 取代；培养下钻专页决定继续有效。

> （2026-12-09）；现行合同 = [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md)。

## 问题

总部 HQ 的页签名字与页内内容不再互相对得上，用户体验退化成「点哪个都差不多」：

- **要务页（当时的 `overview`「今日早报」）没有时间维度**，页内是待拍板事项 + 进行中会话 + 6 张高管班子卡 + 示例场景；「早报」承诺的是「今天的简报」，用户第一眼就质疑这一格。
- **「高管班子」页签叫班子，内容却是培养工坊**（收件箱 / 已采纳 / 工作笔记 / 反馈 + 对话工坊），真正的班子卡（谁在岗、管什么、怎么叫得动）留在要务页。名字承诺「人」，内容给的是「对人的培养」，同一事实分散在两个页签。
- **页签行不像页签**：用的是 `SegmentedControl`——上游把它定位成「卡片/面板内的少数模式切换」，标签只能是 `string`，视觉是灰轨道上的白色滑片，与主题切换、筛选开关同形；它还与同高同排的描边按钮「返回对话」并列，动作被读成第 5 个页签。

反面事实（读码纠正了「什么都错位」的直觉，须一并记下，否则下一次会照着错的直觉再改一遍）：「底牌与规矩」页本来就同时含底牌、签字红线、项目默认口径**与已立规矩库**，名字已兑现；`hq.subtitle` 也覆盖四个页签；「已自动收起 N 条日常对话」是在告诉用户有会话没列出，不是实现细节外泄。

## 决定

1. **页签名 = 页内承诺，只改兑现不了的两格**：`hq.tab.overview` zh「今日早报」→「要务」、en「Briefing」→「Priorities」；`hq.tab.ledger` zh「决策档案」→「决策与成品」、en「Outcomes」→「Decisions & Outcomes」，并把页内 H2 `hq.outcomes.title` 中英同步成与页签名逐字相同的字串。「底牌与规矩」「高管班子」两个名字不动——前者名实本就相符，后者靠搬内容兑现。
2. **同一事实只有一个家**：「核心高管团队」6 张班子卡从要务面板原样平移到高管班子面板顶部（`data-hq-executives` / `data-hq-exec-card` / `data-hq-start-role` / `data-hq-role-profile` / `data-hq-enact-role` 钩子与行为不变）。要务页只剩待拍板、进行中与示例场景。
3. **页面级页签用上游原生控件**：`SegmentedControl` → `SegmentedTabs size="sm"`（DSH 自己的页面级页签：插件管理页、预设指南同款），标签因此可放节点；「返回对话」移出页签行、成为头部左上角返回链接；页签独占一行。tab `id` 与 `aria-controls` 继续沿用 `company-hq-segments-<value>` / `…-<value>-panel`，与既有 `SegmentedTabPanels` 配对不变。
4. **要务页签自带待拍板角标**：数量取组件内既有的 `pendingItems`；历史窗口被截断（`hqPendingBounded`）时角标显示下限 `N+`、标题改「至少 N 项待你拍板」，不假装精确。角标数字对读屏隐藏，整句由视觉隐藏文本承载。
5. **深链直达培养板**：从聊天里的培养入口 `openHq('cultivation', { cultivationRole })` 切入本页时，滚到培养板一次——班子卡墙在页顶，不滚动就等于把「培养」入口挡在墙后。判据 = 「切入本页」与「受控角色变化」同一帧发生：首次挂载就落在本页（上一帧不存在）也算切入；直接点页签（角色未变）不滚，页内切角色（section 未变）不滚，受控角色残留时点回页签也不滚。
6. **规矩摘要加载器跟着消费者走**：`useCultivationRecordSummaries` 的 `enabled` 从 `overview｜strategy` 收到 `strategy｜cultivation`——班子卡归位后要务不再展示生效规矩数，只有底牌与规矩的规矩库与高管班子页需要它。

## 备选方案

### 为什么不选「下划线页签」

下划线是「页签」最通用的形象，但落地只能靠属性选择器覆盖上游 `SegmentedControl` 的内部结构（隐藏指示器 span、改轨道），既依赖上游 DOM 形状（升 pin 回归面大），又与 DSH 自己的页面级页签和仓内右栏 Hub 的页签形态不一致。最后选原生 `SegmentedTabs`：观感比下划线弱，但「像不像页签」靠的是独占一行 + 与动作分离 + 标签能带角标，这三件事不需要改上游 DOM。若窗口验收后仍嫌不够，再单开卡评估下划线，并写明偏离原生的理由。

### 为什么不选「底牌与规矩」改名「底牌与红线」

一度判断「规矩」一词双关（政策红线 vs 人立的规矩），主张把「规矩」让给高管页。读码证明该页含 `data-hq-rules-library`（按高管筛选、验证、撤回、一句话立规矩），双关不成立，改名会让名字变窄。保留原名，改为在页内保持两个区的标题各自说清。

### 为什么不选「仅改名、不搬卡」

最省，但班子卡继续留在要务页，「要务 / 总览」这类名字会变成什么都装的口袋；「高管班子」页签继续只有培养工坊，人与对人的培养继续混。名字变泛不等于变准。

### 为什么不选「保留今日早报、补时间维度」

要兑现「今天」需要今日过滤与阅读式简报体验，而该页主体是可操作待办；补时间维度的成本远高于改名，且用户对「早报」的第一反应是「读的」，不是「办的」。

### 为什么不选「班子卡落地页 + 按卡下钻」

培养面不是「每位高管一个详情」：左侧板可只读切换 6 角色，写操作与右侧对话工坊只属于当前会话角色（`viewerRole`）。按卡下钻会造出「点了 CFO 却在和别的高管聊」的错觉。本轮只把卡墙平移到页顶，培养板与工坊原样保留。

### 为什么不选「用属性选择器做角标 / 保留 `SegmentedControl`」

`SegmentedControl` 的 `options[].label` 是 `string`，放不了角标节点；要带数字就必须换控件。反过来，`SegmentedTabs` 的 `items[].label` 是 `ReactNode`，这是选它的直接原因之一。

## 后果

- **买到**：四个页签都能被页内内容兑现；页签名与页内标题逐字一致；动作（返回对话）不再冒充页签；要务页签自己就说「有几件事等你」；从聊天点「培养」进来不会被班子卡墙挡住。
- **付出**：
  - 班子卡墙约 350px 压在培养面之上，培养 composer 不再保证首屏可见。`cdp-probe` 的判据从「首屏可见」改为「滚到 composer 后落在视口内且无横向溢出」——这是有意的信息架构改动，不是为过检查而弱化断言。
  - `checks/lanes/ui-scene.entry.ts` 的 EN 页签巡检按新名改并改为「找不到页签即红」——原实现以旧名 `Briefing` 查找再静默 `continue`，改名后会让两个 HQ 视图悄悄退出 EN 清洁度检查（BUG-641 回退）。
  - 五处既有 spec 的断言宿主页随内容搬迁：`BUG-390` 的顺序守卫（原「待拍板在高管墙之前」失去对象，改守示例区顺序）、`W3`、`BUG-415`、`BUG-600`、`V6.5 Slice 4` 改为在高管班子页渲染后断言；判据本身未放宽。
  - 要务页不再预热规矩摘要，切到高管班子页时该页才扫 `cultivation/records`（一次 `listRecords` + 记录头读取，仍不打 journal RPC）。
- **未覆盖（后续卡，不在本次）**：班子页签的待确认建议数角标；每页一句「承诺句」；HQ「决策与成品」与右栏「档案室」用同一对组件的内容重叠；原生页签观感若仍不足是否转下划线。

## 验证

- [`tests/client/ux/company-hq.spec.ts`](../../../tests/client/ux/company-hq.spec.ts)：新增两条用例钉住本次决定——①班子卡只在高管班子页（要务页 0 张、班子页 6 张且在 `[data-hq-space="bench"]` 内、卡墙在培养板之前、开会/档案动作原样可用），页签名 zh/en 成对且 `en` 零 CJK，决策与成品页 H2 与页签名逐字相同，深链只滚一次、点页签与页内切角色不滚；②`[role="tablist"]` 带 `data-size="sm"`、「返回对话」不在页签行且在标题之前、四个 tab 的 `id`/`aria-controls` 与 tabpanel 配对、要务角标随待拍板数出现/消失、有界时显示 `N+`；③冷挂载（HQ 未打开时从聊天点「培养」）同样滚一次。页签名断言写字面量而非拿词典自比。红形态：把班子卡墙放回要务面板、把任一页签名改回旧文案、把「返回对话」放回页签行、换回 `SegmentedControl`、删掉深链滚动、把「切入」判据放宽成「角色存在就滚」或让角标忽略有界，任一都会红。
- [`tests/client/ui/client-css.spec.ts`](../../../tests/client/ui/client-css.spec.ts)：钉住角标样式守 CSS 债线（无裸 hex、无 >500 字重、圆角走令牌/整圆），红形态：给角标写 `font-weight: 600` 或 `border-radius: 8px` 即红。
- [`checks/lanes/ui-scene.entry.ts`](../../../checks/lanes/ui-scene.entry.ts)（`--isolated --audit-layout --slash-check`、`--isolated --lang en --audit-layout`）：真 Chromium 多视口双主题巡检，红形态：页签溢框、窄屏横向溢出、`pageerror`、英文残中、找不到英文页签。窄屏长标签的判据在 390 宽视口 + 英文界面时成立：轨道按最宽标签取宽、外层滚动容器可横滚、标签文字不被夹断、页面无横向溢出——这依赖 `.wk-hq-tabs` 的 `flex: none`，因为上游列宽 `minmax(0, 1fr)` 的最小宽度是 0，缺 `flex: none` 时 flex 父级会把轨道压回容器宽。
- [`probes/browser-visual/cdp-probe.ts`](../../../probes/browser-visual/cdp-probe.ts)：活体逐页签点击——断言要务首屏不再有班子卡、高管班子页确有 6 张卡、培养 composer 经滚动可达、页签 hit-test 与 tabpanel 提交、WCAG AA 对比度。红形态：卡墙留在要务页、班子页无卡、composer 滚不到、页签被遮挡。
