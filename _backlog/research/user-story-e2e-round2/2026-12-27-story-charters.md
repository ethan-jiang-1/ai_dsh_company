---
topic: "端到端用户故事第二轮：界面调整后的 Story Charter 集"
intent: "先写期望（界面承诺 / docs / README / 盘上事实），再用真浏览器与只读真值对账；期望不从实现反写（derived_from_sut_code false）"
---

# Story Charter 集（2026-12-27，用户故事第二轮）

`derived_from_sut_code: false` — 下表的**期望**来自界面自身承诺、`README.md`、`docs/`、`packages/company-pack/content/` 与盘上已有事实（文件、catalog、ledger）；源码只用于灰盒找路（决定下一站看哪里）与根因定位，不用于决定“正确”。

运行面：`runtime/harness-home` 隔离观察窗（`http://127.0.0.1:55177`，dev company-workspace）+ `ui-scene --isolated` 空壳档/满载档；每一条真浏览器断言的通用判据 = 0 个 pageerror + 0 个未预期 console error（`changes.summary` 404 属 vendor 预期，单列）。

| # | 用户故事（前置 → 跨步动作 → 可见 Oracle） | 只读真值 Oracle | 对抗变体 | no_claim | 结果 |
|---|---|---|---|---|---|
| C-01 | 全新隔离 home（无会话）→ 落 HQ 要务 → 必见「出厂示例」横幅、「查看底牌与红线」→ 点到 底牌与规矩 → 「公司名称」字段与 ≥7 条红线可见 | 种子 `company.md` 的 `sample: true`；7 条 policy 条目 | 先从「返回对话」再点「梦之队总部」回到 HQ 仍应一致 | 不证明真模型行为 | PASS（空壳 --isolated） |
| C-02 | 满载 company-workspace → HQ → 决策与成品 → 顶部「共 67 份成品」→ 依次点 `全部 67` / `活跃 20` / `归档 47` / `未入台账 11` → 每组 listitem 数 = 按钮数字 | `deliverables-index.json` counts；`find deliverables -name final.md` = 20 / archive 47 | 选「未入台账」→ 搜索 gibberish → 仍 0 条且有清空入口；清空后回到 11 | 不证明每条 summary 质量 | PASS（67/20/47/11） |
| C-03 | HQ 决策与成品 → 搜 `org-atlas` → 命中 1 条 → 点「打开」→ 右栏出现 final.md 且正文含「组织全景 2026」 | `2026-12-18-org-atlas-2026/final.md` 在盘 | 搜索大写 `ORG-ATLAS` 同样命中（大小写不敏感） | 不证明 Markdown 完整渲染 | PASS（打开成功） |
| C-04 | HQ 决策与成品 → 点台账区 slug `reconciliation-stress`（种盘）→ 打开动议卷宗 → 出现卷宗标题；返回 HQ 仍可继续 | ledger 行存在（种子） | 空搜索结果 → 点清空 → 恢复全量行 | 不证明台账时间字段正确性 | PASS（ui-scene --seeded） |
| C-05 | 左栏点「搜索会话」→ 输入 `委派` → 只剩「委派 CMO 起草 MRD 并评审」1 条 → Esc → 恢复原侧栏 | 会话列表真有该标题 | 输入 `zzzzzz` → 显示「无匹配会话」；Esc 后恢复 | 不证明跨工作区搜索 | PASS |
| C-06 | 展开 rehearsal-workspace → 点「解释 SaaS 的 ARR 概念」→ 回 HQ → 「当前公司盘：rehearsal-workspace」→ 列表里不出现 company-workspace 的成品/正式会话 | 两个 workspace 的 cwd 不同 | 再切回 company-workspace → 当前盘与成品回到 67 | 不证明「未分组」无 cwd 会话应否出现（本轮允许出现） | PASS |
| C-07 | 写 `collaboration.json`（enabled，self=ceo，cfo remote，coo local）→ reload → 要务出现四桶（找我的事 / 昨晚分身已代答 / 同事建议我改的规矩 / 请求我签字的动议）→ 高管班子：CEO=我的席位·本节点，CFO=其他席位·独立节点，COO=本节点 | `viewerSeatsFromCollaboration` 的 self/remote 语义 | 删除文件 reload → 四桶消失回单机 | 不证明多节点网络面 | PASS（UI 出现） |
| C-08 | 让 `.dsh-company/kb/company.md` 超过 200 行（加长正文）→ 刷新 HQ 底牌与规矩 → 底牌卡必须显示「截断」提示，不得把半份底牌当完整 | `CHARTER_READ_LIMIT=200`；`WorkspaceTextRead.eof=false` | 只改 company.md → focus 后应重读生效；不显示提示 = 红 | 不证明 >200 行的内容应如何渲染 | **BUG → BUG-1190** |
| C-09 | HQ 底牌与规矩 → 点「一句话立规矩」→ 不填任何文字点「立刻生效」→ 不得成功/不得发 RPC；取消关闭 | 表单承诺「一句话立刻生效」 | 只填空白 → 同样不得成功（trim） | 不证明真的写入成功（会改盘，未跑） | PASS（空提交被禁用） |
| C-10 | HQ 高管班子 → 对 VP-Sales 点「以此角色开会」→ 新会话打开，`data-company-role=vp-sales`，composer 可用 | 角色卡声明「以此角色开会」 | 回 HQ → 高管班子仍可再开一次（不重复丢状态） | 不证明真模型应答 | PASS |
| C-11 | HQ 要务 → 点「告诉 CEO 真实业务」→ 新 CEO 会话打开，composer 预填「更新公司底牌…」；**不自动发送** | `hq.day0.askCeoPrompt` 的承诺 | 不点发送 → 没有新轮；返回 HQ 再点仍应可用 | 不证明真模型完成 | PASS |
| C-12 | HQ 高管班子 → 点「培养」→ 出现「返回高管班子 / 培养 CEO」专页与「开始记录一项工作」；返回后是卡墙 | CEO 卡的「培养」入口 | 点「返回高管班子」→ 回六卡墙；刷新后不回丢失 | 不证明培养提交流程 | PASS |
| C-13 | 打开任一会话 → 右栏 → 作战室（本案现场）→ 顶部「本案现场」；点开折叠的「任务拆解、委派依赖与协作动态」→ 有内容；console 0 error | 右栏页签说明 | 无会话数据时：空态必须说「暂无…」而非假绿 | 不证明所有分支 | PASS |
| C-14 | 右栏 → 档案室 → 成品 / 台账 两个分段按钮 → 两个列表均可读；计数等于通用真值 | 同 C-02 的 catalog | 点「刷新」→ 重读成功（不空白、不报错） | 不证明静态索引实时性 | PASS |
| C-15 | 右栏页签 `...` 菜单 → 「督战分屏 / 审稿分屏 / 清净专注」→ 选「清净专注」后右栏收起；再点会话工具 → 可重开 | `sidebar.right.tab.menu.item` 的菜单声明 | 在右栏 tab 上重复开关 3 次：无残留 tab / 无 console error | 不证明拖出浮窗的几形态 | PASS（菜单可见） |
| C-16 | `ui-scene --isolated --seeded --lang en` → 2 右栏页签 + HQ 4 视图 → 页面可见文本零中文残留（数据内容除外） | `--lang en` 的承诺（locale.preference=en） | 用 zh 场景再跑 → 应有中文；不允许只 en 过 | 不证明 aria/placeholder 全量 | PASS（en 6 视图 0 残留） |
| C-17 | 1440→390→768→1024 四档视口 × HQ 四空间 → doc 横向溢出 = 0、交互控件裁剪 = 0、可见文本对比度审计 0 issue | `scanHorizontalOverflow` / `scanContainerClipping` 的判据 | 1024×500 矮视口也要过 | 不证明缩放/字体放大 | PASS |
| C-18 | 有满 epoch 的 lead 会话、follow 打开快照已被 50 message 截（hasMore=true）、更早仍有 pending question → 右栏 AttentionTab「等你处理」必须显示该问题 | `readPendingAcrossSessions(page,['lead'])` 能读出同一条 | **必须**和顶部 attention badge/HQ 徽标同源一致 | 不证明提问真的还活着 | **BUG → BUG-1184** |
| C-19 | AttentionTab 历史扫描 in flight 时，不得先渲染「暂无待你拍板的事项」全清态 | 面板承诺「涵盖本会话与同工作区其它会话」 | 扫描完成后有 approval → 应显示它、不重新闪空态 | 不证明扫描失败态 | **BUG → BUG-1186** |
| C-20 | follow 因 50-message 快照被截而 hasMore=true → 边界文案不得声称「只保留最近 1000 条事件」 | 实测 `/api/session/page` maxMessages=50 → 343 records hasMore；maxMessages=800 → 659/无 hasMore | 1000 事件确被内存窗口截时 → 保留原提示 | 不证明 vendor 默认窗口是否合理 | **BUG → BUG-1187** |
| C-21 | HQ 底牌与规矩 → 编辑 wiki → **一次**点击「做什么」select → 菜单应打开（不能吞第一下） | 组件自己 `disabled={busy}` 的承诺 | 950ms 后第二次点击正常（对照） | 不证明保存成功与否 | **BUG → BUG-1192** |
| C-22 | multi-node 切主会话/工作区（s1 /ws/a → s2 /ws/b）→ 新盘四桶读取尚 pending 时，旧盘「OLD WORKSPACE ITEM」不得还挂在 DOM | collaboration inbox 按 scope 分开读 | 新盘 resolve 后应只显示新盘条目 | 不证明多节点网络 | **BUG → BUG-1189** |
| C-23 | delegation tree 有 `terminal='unavailable'` 的席 → 不得显示为「已交稿 / done」（DelegationNode 文档说 unavailable 不算完成） | `delegation-tree.ts` 的 terminal 语义 | 同树 `terminal='completed'` → done；`failed` → failed | 不证明真实 subagent 事件 | **BUG → BUG-1185** |
| C-24 | 成品 meta 的 slug 是日期前缀（`2026-11-05-reconciliation-product`）而 ledger 行是基名（`reconciliation-product`）→ 该条 `ledgered` 必须为 true，「未入台账」数 11 → 10 | ledger 第 84 行有 `reconciliation-product` | 无基名匹配的日期 slug 仍是 false | 不证明别的 slug 归一 | **BUG → BUG-1188** |
| C-25 | 多节点要务桶 1 的 fromSeat 标签应显示本地化角色名（CEO / 首席执行官），不得是裸 `ceo` | 界面其它桶都用 `roleText` | en 界面同样要 label，不泄漏中文 | 不证明其他字段 | **BUG → BUG-1191** |
| C-26 | signoff displayReason=`{zh:'',en:'Approve discount'}` 时，zh 取空串不得遮住 en fallback | `resolveSignoffReason` 的 fallback 约定 | `{zh:'批准',en:'Approve'}` 时取 zh | 不证明真 signoff 流 | **BUG → BUG-1193** |
| C-27 | 每一条 story 的全流程：0 pageerror、0 未预期 console error（`changes.summary` 404 以外的 HTTP >= 400 视为红） | 页面错误环承诺 | 主动 reload / 切工作区 / 切 tab 后仍为 0 | 不证明网络断开等 | PASS（除单列 404） |
| C-28 | C2 之后：右栏只应有 2 个公司 guide 页签（作战室 / 档案室），无旧 5 页签内容；guide 卡「打开」仍能开 tab | `company-tab-registration` 的 2 条 registration | 先后点 2 个 guide 卡 → 两个都开、不替换 Start | 不证明所有旧引用 | PASS（--expected 空壳） |

> 注：C-18..C-26 的「只读真值」与「可见 Oracle」来自各自缺陷卡；`no_claim` 列是防止把通过当安全。
