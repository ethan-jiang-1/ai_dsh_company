---
status: 已定性
opened: 2026-12-27
---

# 研究：用户故事第三轮端到端探索（28 张修复后的回归敲打）与 E2E 工具投资复核

> 问题：上一轮 28 张缺陷（BUG-1184..1211）刚修完，插件在真实的边界/并发/截断/多节点场景里还有哪些 P0/P1 缺陷？从「启动 → 模拟 → 留痕 → 日志 → 截屏 → 还原」看，E2E 工具还缺什么、值不值得投？
> 消费者：用户 2026-12-27「看看刚才提交的调整 → 拟订多样的端到端测试 → 开始敲打这个插件 → 至少 20 个 P0/P1 bug」委托。
> 产出的卡：[2026-12-27-defect-tally.md](2026-12-27-defect-tally.md)（46 张 `BUG-1212..1257`：**21 P1 + 25 P2**，逐卡链接在总表）；[story charters](2026-12-27-story-charters.md) · [探索记录](2026-12-27-exploration-log.md) · [E2E 投资复核](2026-12-27-e2e-tooling-investment.md)
> 结论：修复后的插件仍有成片的**边界假绿与判据分裂**——HQ 历史扫描在途的空态/共享源 ready 语义、self 席位缺席回落、截断边界（interface.md / finalFull 2000 行 / 缺料恢复只读 240 行）、date-pending 排序、StrategyPanel 排队覆盖、desk 抬头丢 activeDelegations——共 46 张（21 P1）。工具面不需要新框架；本轮只落地「receipt 卫生 + 身份」这条薄修补（token 脱敏、argv/gitSha/seed/steps 指纹），journey manifest 与 per-step 证据仍待。
> 归档：2026-12-27

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-27-story-charters.md](2026-12-27-story-charters.md) | 第三轮 44 条 Story Charter（多样轴：状态机、截断、排序、席位、i18n/a11y、键盘、流归属），每条带结果/对应卡 | 2026-12-27 |
| [2026-12-27-exploration-log.md](2026-12-27-exploration-log.md) | 基线（verify/test/ui-scene/窗口）、实跑命令、探针、证伪与观察留痕 | 2026-12-27 |
| [2026-12-27-defect-tally.md](2026-12-27-defect-tally.md) | 46 张缺陷总表（21 P1 + 25 P2）与 8 个源簇 | 2026-12-27 |
| [2026-12-27-e2e-tooling-investment.md](2026-12-27-e2e-tooling-investment.md) | E2E 能力复核、仍缺的薄缝与「不再买框架」的裁决 | 2026-12-27 |
| [2026-12-27-round3-fix-plan.md](2026-12-27-round3-fix-plan.md) | 用户 2026-12-27 授权分批修复后的 46 卡盘点、6 批根因聚类、红→绿→独立盲审→归档闭环判据、预算与执行台账 | 2026-12-27 |

## 范围与排除项

- 范围：28 张修复（2026-12-27 05:03 的 HEAD `c8e7bcf7`）之后的用户可见行为；真浏览器（隔离 seeded 世界 + 开发观察窗）只做导航/发现，界定边界用 Slot 级真渲染 / 纯函数探针钉死；不新增 gate / lane / CI 层。
- 排除：不改 `vendor/dsh/`；本轮只报不修（修复待用户授权）；一次性探针已归档 `probes/`（研究材料，不升格常驻回归）。
- `derived_from_sut_code: false` 只对「期望」成立：期望来自 docs / README / 界面承诺 / 盘上事实，源码只用于根因定位与找路（灰盒找路）。
