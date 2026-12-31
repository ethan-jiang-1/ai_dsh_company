---
topic: ui-e2e-adjustment-audit
intent: 在真实观察窗逐页走查近期界面调整，先保存可复核的现场证据与候选异常，再归纳结构性问题
---

# 第一轮端到端走查：逐页现场与候选异常

> 本文是调研材料（证据，不设状态）。下面「候选异常」是现场观察，保留原文/截图/度量。
> 环境：`pnpm window --detach` 的隔离观察窗（本机 63705）；Playwright 新浏览器上下文，1440×900、Light；`company-workspace` 公司盘，出厂样例底牌。

## 1. 走查范围与方法

用新 context 打开交付 URL，等页面稳定后按用户路径点击：

1. 梦之队总部（overview）：首页横幅、待拍板、最近成品、高管席位、示例场景、直派条。
2. 公司角色：6 高管卡墙 → CEO 专页 →「规矩与待批」→「职责档案与近期动议」。
3. 公司与红线：源文件菜单、三个源文件只读预览、`Escape` 关闭、编辑公司档案表单、单条红线编辑表单。
4. 档案室（左下）：成品目录/动议台账、搜索、活跃筛选、专注阅读、刷新、复制业务摘要。
5. 交接：阅卷 → 档案室选中态；进入会话 → 会话；查看公司与红线；告诉 CEO 真实业务（新建会话 + 预填）；公司盘/侧栏入口。

证据截图留在同题目录 `evidence/`（见各节引用）。截图是当时的 DOM 与像素，不代替源码事实。

## 2. 逐页事实卡（第一轮）

| 页 | 已走通的路径 | 证据 |
|---|---|---|
| 梦之队总部 | 4 个待拍板区、3 项推进中、6 位高管、示例场景展开、直派高管菜单、`编制与规矩 →`、`阅卷`、`进入会话`、`查看公司与红线`、`告诉 CEO 真实业务` | [01](evidence/01-overview-1440.png) · [15](evidence/15-overview-scenes-expanded.png) · [16](evidence/16-overview-dispatch-menu.png) · [17](evidence/17-overview-tell-ceo-prefilled.png) |
| 公司角色 | 卡墙 → CEO 专页 → 两栏（规矩与待批 / 职责档案与近期动议）；6 个角色切换胶囊、默认标记、培养开场白 | [02](evidence/02-roles-1440.png) · [03](evidence/03-role-ceo-detail-loading.png) · [04](evidence/04-role-ceo-detail-settled.png) · [05](evidence/05-role-ceo-profile-tab.png) |
| 公司与红线 | `查看源文件 ▾` 三个菜单项、只读抽屉、Esc 关闭、身份编辑表单、单条红线编辑表单、角色芯片、商议按钮 | [06](evidence/06-charter-1440.png) · [07](evidence/07-charter-source-menu.png) · [08](evidence/08-charter-source-drawer.png) · [09](evidence/09-charter-identity-edit.png) · [10](evidence/10-charter-policy-edit-raw-token.png) |
| 档案室 | 成品目录 67、动议台账 58、搜索命中/空态/清空、活跃筛选 20、专注阅读、刷新、复制业务摘要 | [11](evidence/11-archive-1440.png) · [12](evidence/12-archive-search-empty.png) · [13](evidence/13-archive-ledger.png) · [14](evidence/14-archive-focus.png) |

交接实测通过：总部第一条「阅卷」带选中态进入档案室（选中 `org-atlas-2026`，不是只开空页）；「进入会话」到达 `组织结构图与职责介绍` 对应会话；「查看公司与红线」到 `strategy` 页；「告诉 CEO 真实业务」会新建草稿会话并把 `请帮我把出厂示例改成我们自己的真实公司…` 预填到 composer（见 [17](evidence/17-overview-tell-ceo-prefilled.png)）。

## 3. 候选异常（先记现象，不定性、不抢修）

### C1 档案室搜索框把自带快捷键提示截掉（几何 + 发现性）

- 1440×900 稳定后，搜索输入框实际宽度 **158px**（`flex: 1 1 220px; min-width: 160px` 的外层被挤压）；用同字体测得 placeholder 全文约 **304px**。
- 画面实际只露出「搜索成品、结论或高管（」，后面的「按 / 聚焦，↑/↓ 连翻」不可见；见 [11](evidence/11-archive-1440.png) / [14](evidence/14-archive-focus.png)。`aria-label` 仍保留全文。
- 这使得可发现性提示（键盘 `/` 与 ↑/↓）对普通视觉用户形同不存在。源码位置：`hq-archive-reader.tsx` 的 `Input` + `company-hq.module.css` 的 `.wk-hq-archive-toolbar-inner/.wk-hq-archive-search`。待查：1024/1280、英文更长的文案与换行策略。

### C2 「只看」和「编辑」对同一条红线的文字不一致，编辑态回吐内部术语

- 只读行：`项目毛利 < 30% → CFO 不签字；需 CFO + CEO 双签（走 高管双签）。`
- 点「编辑」后输入框：`项目毛利 < 30% → CFO 不签字；需 CFO + CEO 双签（走 \`request_signoff\`）。`
- 证据见 [10](evidence/10-charter-policy-edit-raw-token.png)。源码里 `sanitizePolicyDetail()` 只作用于展示，编辑初值直接取 `line.detail`。待确认是否为有意的「编辑原值」；若不是，这是「展示投影 / 可写值」两条文案路径漂移，并会把刚刚隐藏的研发间词重新露给业务用户。

### C3 首次进入 HQ 时用「0 待拍板 / 0 项推进中」当加载态，扫描完成后才变真值

- 同一 context 的实测时间线：1.0s `0 待拍板 · 0 项推进中 · 6 位高管就绪` → 2.5s `0 待拍板 · 3 项推进中` → 4.5s `1 项待你拍板 · 3 项推进中 · 6 位高管就绪 · 出厂示例底牌`，此时「需要你拍板」里的建议卡才出现。
- 截图（[01](evidence/01-overview-1440.png) 是已稳定的完整态）。待查：这是可接受的渐进水合，还是应按 `hqPendingBounded` 呈「扫描中」而非确定的 0；快速走进 HQ 时用户可能先读到一个假负数。

### C4 源文件预览抽屉打开后焦点不进入、Tab 穿透到背景，Esc 后也不归还触发点

- 打开 `查看源文件 ▾ → 红线总账本` 后，`document.activeElement` 仍是背后的 `查看源文件 ▾` 按钮；`role=dialog` 无 `aria-modal`、无 focus trap。
- 连续 Tab 的落点：`编辑公司档案` → `FCFO` → `CCEO` → `编辑` → `找 CFO 商议 →`，全在抽屉背后；Esc 关闭后 activeElement 留在 `找 CFO 商议 →`，未回到触发的「查看源文件」。
- 这是 12-31 新增的 `HqSourcePreviewDrawer` 的 Interaction 轴缺口（见 `hq-governance-sections.tsx`，仅 window keydown Esc，无焦点管理）。

### C5 待核：档案室筛选计数混排，看似可以相加

- 顶部显示 `全部 67 | 活跃 20 | 归档 47 | 未入台账 10`。`活跃` + `归档` 恰好 = 67；`未入台账` 却是与前两者重叠的覆盖口径（源码 `unledgered = !ledgered`）。
- 画面没有说明它是不互斥的维度；如果用户按常规筛选器理解，20+47+10=77 会以为数字有错。待确认是否应把「未入台账」单列成覆盖提示而不是与状态过滤同排。

### C6 待核：术语相近造成跨页误读

- 公司角色页头 `0 条生效规矩`（指角色个人「规矩」）；公司与红线页 `全公司红线总览 · 7 条生效`（指 `policy-lines.md` 的公司政策线）。两页都出现「生效」，所指对象不同；是否构成新用户混淆，需再走读。

## 4. 写路径实测（全部经 UI，有备份并已原字节还原）

### C7 走一遍「编辑 → 保存」会把红线里的 Markdown 加粗永久抹掉（未改数值也会）

- 经 UI 把 30% 改 31% 保存、再改回 30% 保存；文件字节 diff 显示：
  - 原：`- **毛利底线**：项目毛利 < **30%** → …`
  - 保存后：`- **毛利底线**：项目毛利 < 30% → …`
- 原因：`parsePolicyLinesWithMeta()` 的 `line.detail` 已执行 `.replace(/\*\*([^*]+)\*\*/g,'$1')`，而编辑框初值就是 `line.detail`，保存又把这个纯文本当 `nextDetail` 写回。用户没有要求去掉标记，属于「编辑通道」的数据形状丢失。
- 已从 `runtime` 备份还原并比对一致。源码 `charter-docs.ts:243`、`hq-governance-sections.tsx:377-420`；现场读/编辑态截图见 [10](evidence/10-charter-policy-edit-raw-token.png)；原文 diff 留存见 [27](evidence/27-roundtrip-raw-notes.md)。

### C8 「保存并启用真实公司」后，业务简介变成部署注释头

- 备份公司文件后走 UI：`编辑公司档案` → 公司名称填 `测试公司` → `保存并启用真实公司` → toast `已安全写回 company.md（原文件注释与正文保持不变）`；`样例: false` 写盘成功，标题从「出厂示例」变「已定制」。
- 但同一卡片「业务简介」随即显示 **`公司身份（部署配置——出厂样例）`**。`formatCharterBodyForDisplay(body, isSample)` 在 `isSample=true` 且正文只有标题时把空骨架藏掉；`isSample=false` 后同一段不再隐藏，露出「部署配置——出厂样例」这个内部部署标题。证据 [18](evidence/18-charter-identity-saved-boilerplate.png)。已原字节还原。
- 待确认：是否应在保存身份时同步清理/替换 body 骨架，或把「业务简介」与部署配置分开；当前用户会把这句明确错误的样板话当成自己的业务简介。

### C9 时区是「只能设不能清」：清空后保存仍回到旧值；产品类型无「未设置」项

- 经 UI 设 `时区 = Asia/Shanghai`（保存后文件出现 `时区: Asia/Shanghai`，字段正确落盘），再重新打开编辑、清空时区、保存：**文件仍有 `时区: Asia/Shanghai`，reload 后卡片仍显示它**。证据 [25](evidence/25-identity-timezone-after-clear.png)；原始记录见 [27](evidence/27-roundtrip-raw-notes.md)。
- 源码 `submitCompanyEdit()` 只在 `timeZoneDraft.trim() !== ''` 时发 `timeZone`；空串不发，后端没有 patch 该字段。`productTypeItems` 也只有两个已知识别项加当前未知值，**没有「未设置」**，一旦设置便无 UI 途径撤销。
- 源码 `hq-governance-sections.tsx:260-296`。已字节级还原。这是读-写 round-trip 不闭合，不只是文案。

### C10 进入旧会话时多次出现 `/api/changes.summary` 404 的控制台红字（界面仍可用）

- 路径：HQ → 第一条成品「进入会话」→ 进入 `组织结构图与职责介绍` 后，网络：`GET /api/changes.summary?sessionId=session-8d563bb5-986e-4095-8af6-ffba813f8e42&seq=253` 与 `&seq=656` 均 404；两次走查均出现。
- 上游 `present-open.ts#handleChangesSummary` 注释写「404 once the Host no longer serves it」——旧会话的 change summary 缓存已不在，是可预期的上游失效态；但客户端没吞掉 fetch 错误，浏览器 console 红字。是否允许需查，先登记为「底层支持已退化为可控但会冒红」。
- 另一次刚开右栏时出现 `Sidebar Session opening failed: Session reference ... is released` + `generation is still not ready after 3000ms` 的偶发 error/warning（重跑未复制）；未定性。
- 成功路径：右栏「开始」→「作战室」可用（内容正常，见 [20](evidence/20-chat-session.png) · [21](evidence/21-chat-right-sidebar.png) · [22](evidence/22-right-sidebar-workshop.png)）。

### C11 其它已完成验证 / 负向确认

- 红线 CAS 编辑成功：toast `已通过 CAS 校验写回 policy-lines.md，相关角色页已同步更新`，无需刷新即显示 31%，reload 后仍在；再改回 30% 并用户可见。证据 [24](evidence/24-charter-policy-save-success.png)。
- 公司身份保存：toast、reload、`样例:false` 与标题变「已定制」都成功；已从备份恢复原文件。
- 快速速查 `Modal`（`?`）开时焦点进「知道了」，Tab 在弹窗内循环，Esc 关后回到 `?`；对比场景化自绘的源文件抽屉见 C4。
- 英文模式扫过 overview / roles / role detail / charter / edit / archive / ledger：界面框架零新增 CJK；公司名、红线正文、成品内容与角色培养资料本身都是中文（数据，不算 UI 漏翻译）。英文下 charter policy 编辑框同样存在 C2。已通过设置还原中文（`cordis.patch.yml` 无 `locale` override，回到默认）。
- 1280×800 / 1024×800 / 960×720 / 768×720 初扫无文档横向溢出；1440 与各宽档 archive 搜索框都稳定在 158px（C1）。390×844 另见 C13。

### C12 待核：「项目策略 / 这个项目里」与「本工作区运行覆盖」并称

- 同名同一块配置在收起态的页头写「本工作区运行覆盖」，展开后的内部说明却写「项目策略」「这个项目里所有角色都按这里来」；`startup.json` 的摘要行本身正确（`业务形态：沿用默认 · 交付：沿用默认 · 参考资料：未设置`）。证据 [19](evidence/19-charter-strategy-expanded.png)。
- 属术语待核，不与前面的 C5/C6 当作确证缺陷。

### C13 390px 宽的单角色专页：角色快切被挤成 68px 竖列，页头严重占用首屏

- 经 390×844（mobile 上下文）从侧栏「公司角色」点 CEO 卡进入专页，滚到顶部：`[data-hq-cultivation-detail]` 整个微信号头部只有 **68px 宽 × 229px 高**；6 个 `[data-hq-role-switch]` 按钮全部一行一个，`返回公司角色` 被拆为「返回公司 / 角色」两行，分隔 `/` 单独一行。
- 同时 `公司盘：company-workspace` 菜单占 **234×28** 在它右侧（x≈100,y≈181），两者在同一段 285px 高的页头里错位相叠，首屏被页头占掉近 1/3；[26](evidence/26-mobile-role-detail-header-390.png)。文档总宽仍 390（没有横向滚动，所以纯宽度溢出型门禁抓不到）。
- 这属于「功能齐但窄屏没有布局策略」的响应式几何缺口；1440 下角色快切横排正常（对比 [04](evidence/04-role-ceo-detail-settled.png)）。需复核 390 是否在验收宽度内（6 轴 DoD 写 390×844）。
