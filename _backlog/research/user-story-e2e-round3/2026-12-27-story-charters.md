---
topic: 用户故事第三轮：28 张修复后的多样端到端 Story Charter 集
intent: 用多样轴（状态机并发 / 截断边界 / 排序日期 / 多节点席位 / 跨会话归属 / i18n·a11y·键盘 / 加载态）先立期望，再用探针与真浏览器对账；期望不从实现反写
---

# Story Charter 集（2026-12-27，第三轮）

`derived_from_sut_code: false`：下表的**期望**来自界面自身承诺、README / docs / 模板 / 台账盘上事实；源码只用于灰盒找路与根因定位。承载：隔离 seeded 实例（`ui-scene --isolated --seeded --keep`，15 份成品 + 5 个会话）、开发观察窗（`runtime/harness-home`，55177）、以及 Slot 级 / 纯函数探针（`_backlog/research/user-story-e2e-round3/probes/hunt-*`）。

本轮与第二轮的分野：**不再只走主流程的 happy path**，而是专门打「上一轮刚修过的地方的邻接边界」——同一判据的反面、在途态、第二个消费方、缺失来源、加载前首帧、name-only 缓存、跨会话归属。

| # | 轴 | 故事（前置 → 跨步动作 → 可见 Oracle） | 结果 |
|---|---|---|---|
| D-01 | 在途空态 | HQ 要务页，`pageHistory` 永不 resolve → 不得说「当前没有需要你拍板的事项」，不得给精确 0 角标 | **BUG-1212** P1 |
| D-02 | 共享源 ready | 共享 attention 源订阅后首轮扫描未落地 → `ready` 不得为 true（否则 HQ 用空 boundary 下结论） | **BUG-1213** P1 |
| D-03 | 多节点席位 | multi-node、self=cfo、byId 只有 ceo 会话 → pulse 等 self 动作必须拒绝，不得打 primary 会话 | **BUG-1214** P1 |
| D-04 | 会话归属 | byId 里一条仅 subagentCatalog 宣告的子代理 → 不得进 HQ 会话清单 / 不得当 primary | BUG-1215 P2 |
| D-05 | 事件形状 | vendor 形状 `present` 参数 `{files:[{path}]}` → completion label 用真实文件名，不得 null → 「Deliverable」 | BUG-1216 P2 |
| D-06 | 截断边界 | 6 条 escalation 进 `streamAttention` → 不得只出 5 条且无 capped / 文案 | **BUG-1217** P1 |
| D-07 | 截断边界 | interface.md 120+ 行（eof=false）→ 名片不得变空，须有截断提示 | **BUG-1218** P1 |
| D-08 | 排序 / 日期 | 角色档案近期参与：一条 date-pending + 9 条真实日期 → 前 8 必须是真实最新，pending 不得排第一 | **BUG-1219** P1 |
| D-09 | 同族漏接线 | final 第 300 行有 pending-sources → 缺料恢复卡必出现（finalFull 已存在，pendingSources 仍用 240 行 preview） | **BUG-1220** P1 |
| D-10 | 字符边界 | summary = `见 .dsh-company/deliverables/x/final.md后按此执行` → 业务摘要不得吞掉「后按此执行」 | **BUG-1221** P1 |
| D-11 | 字符边界 | 引文锚点 `drafts/cfo.md#毛利底线！后文` → section 止于「毛利底线」，不得吞后文 | BUG-1222 P2 |
| D-12 | 截断边界 | final 超 2000 行（eof=false）→ 必须有「只读了前 N 行」的告警，不得静默 | **BUG-1223** P1 |
| D-13 | sanitize | 一键外发 brief 不得含 `drafts/*.md#锚点` 内部路径 | BUG-1224 P2 |
| D-14 | 旧盘兼容 | 台账参与列写 `全员+交叉核对` / `CEO+全职能` → 旧写法匹配全六人，`全员五人` 仍只五人 | BUG-1225 P2 |
| D-15 | 校验文案 | 培养正文 16001 字 → 显示「补充说明不得超过 16000 字」而非 2000 字工作事实文案 | BUG-1226 P2 |
| D-16 | 排序 / head | 某角色 5 篇 journal → 面板最新的 3 条要显示真标题，不得回退文件名 | **BUG-1227** P1 |
| D-17 | 内容完整性 | 我提交的 rejected 建议 → 必见 expectation（和拒绝理由） | **BUG-1228** P1 |
| D-18 | 反馈态 | 跨角色 suggestion 提交成功 → 那条出现「刚记下」高亮（Mine 也要渲染 highlightId） | BUG-1229 P2 |
| D-19 | 选项面 | 背景 picker：同 workspace 其它 root 的子会话 → host 会拒（parent≠caller）的不得被列；HQ 工坊 caller 两源必须一致 | **BUG-1230** P1 |
| D-20 | 空态计数 | viewer 只有 open 的「给 CFO 的建议」→ 不得说「已处理的在下面」 | BUG-1231 P2 |
| D-21 | i18n | zh 的 hub inbox 写失败回执 → 不得夹 `(note: collaboration inbox update failed: …)` 英文 | BUG-1232 P2 |
| D-22 | 校验文案 | 非法 contextToken → 不得显示「正文不能为空」 | BUG-1233 P2 |
| D-23 | 并发队列 | wiki autosave in-flight，连 pick productType=alpha、deliveryMode=gamma → alpha 不得被覆盖丢 | **BUG-1234** P1 |
| D-24 | 读坏 vs 缺失 | startup-options 不可读 → 不得把已存值标「公司内容里已经没有这个值」 | BUG-1235 P2 |
| D-25 | 加载态 | `face.loaded=false` 的 StrategyPanel → 不得显示三行「自动」+「无选项」假值 | **BUG-1236** P1 |
| D-26 | 只读回看 | review 里 `selected:[]` 的题 → 展开回看显示「已跳过本题」 | BUG-1237 P2 |
| D-27 | 反馈状态 | 未答完/提交失败后修改答案/答完最后一题 → 旧提示必须消失 | BUG-1238 P2 |
| D-28 | 订阅粒度 | roster metadata 刷新（status ready→ready）→ preset header 的 name/description 必须更新 | BUG-1239 P2 |
| D-29 | 哨兵冲突 | wiki 目录字面名叫 `auto` → 存进去；不得被当 null 清空 | BUG-1240 P2 |
| D-30 | 缓存失效 | composed fallback 第一次='ceo'，remote.composed→'cfo' 再 load → chip 必须跟新 | **BUG-1241** P1 |
| D-31 | 状态汇总 | done seat + activeDelegations=1 → 抬头不得说「已交稿/暂无在途」；单个 failed seat 也不得说「暂无在途」 | **BUG-1242** P1 |
| D-32 | 跨会话归属 | A 会话 stream events → 切 B 的首帧 B tasks 不得含 A 的 OLD-TASK | **BUG-1243** P1 |
| D-33 | mode 判据 | byId row + tree node mode=unknown → 不得被兜成 continuable / 「推门直聊」 | BUG-1244 P2 |
| D-34 | 状态优先级 | row failed + tree running → 必须 failed，保留遇阻 Tag 与重派入口 | **BUG-1245** P1 |
| D-35 | 状态一致 | DelegationFlow 的 terminal failed/interrupted 节点 → StateDot 不得 idle | BUG-1246 P2 |
| D-36 | 计数一致 | team_task_update 流 overlay 与 agentTeam 投影滞后 → TasksAction 的头计数与看板一致 | BUG-1247 P2 |
| D-37 | 有界边界 | 9+ 份过程草稿 → 显示 8 份时必须说还有 N 份（或无累加式漏） | BUG-1248 P2 |
| D-38 | 有界性 | 大量 catalog 子代理 → pageHistory 目标有总 cap 且边界可见 | BUG-1249 P2 |
| D-39 | i18n 占位符 | `coaching.sceneClipped` → 6000 渲染不许带 `{}` 字面量 | BUG-1250 P2 |
| D-40 | 入口状态 | guide 的「立即处理」→ 先 select attention 子视图，不得落在 presence | **BUG-1251** P1 |
| D-41 | 标题 | subagentchat 根会话（displayTitle）→ 显示会话标题，不得一律「成员对话」 | **BUG-1252** P1 |
| D-42 | 键盘 | 树 leaf ← 回父、expanded → 进首子（ARIA tree 语义） | BUG-1253 P2 |
| D-43 | a11y | huddle 的 aria-live 不得包每秒变化的 elapsed | BUG-1254 P2 |
| D-44 | 健壮性 | localStorage 抛 SecurityError → startInstanceGuard 不抛、按无存储降级 | BUG-1255 P2 |
| D-45 | 计数语义 | 仅 1 条 completion → 不得显示「1 项待你拍板」（guide / session-chrome） | **BUG-1256** P1 |
| D-46 | HMR 清理 | sidebar-tree-keyboard dispose → tabIndex 恢复原值，无残留 | BUG-1257 P2 |

> 注：D-01..D-46 与 BUG-1212..1257 一一对应（46 张）。真浏览器巡检另立：round-3 探索在 seeded 实例与 55177 窗口走了 HQ 四空间 / 会话右栏 / 培养 / 立规矩 / 新会话 + preset picker，见 [探索记录](2026-12-27-exploration-log.md)；浏览器观察（如页面首屏 1–2 秒英文）列为观察，不据此立案。
