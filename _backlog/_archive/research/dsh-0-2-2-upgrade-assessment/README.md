---
status: 已定性
opened: 2026-12-06
---

# DSH `0.2.1` → `0.2.2` 升级时机与风险评估：全局先升还是仓内先改？障碍有多大？

> 问题：评估两个问题——① 现在是否应该立刻把本机全局 `dsh` 从 `0.2.1-rc.5` 升到 `0.2.2-rc.5`（是否会让 agent 对本仓的判断更准）；② 将本仓 `vendor/dsh` 及 `packages/company-pack` 从当前 pin（见 [AGENTS.md](../../../../AGENTS.md)）升到上游 `0.2.2-rc.5` 的真实阻碍、风险等级、受影响文件面与推荐迁移路径。
> 消费者：用户 2026-12-06 直接委托的升级可行性摸底与全量 4 切片迁移执行（Slice 1–4 已全部结项）。
> 产出的卡：[Slice 1 · 工具链与绿灯底座（已结）](../../settled_issues/2026-12-06-dsh-022-slice1-toolchain-build-and-green-baseline.md) · [Slice 2 · 委派合流与 Host 语义（已结）](../../settled_issues/2026-12-06-dsh-022-slice2-delegation-unification-and-host-semantics.md) · [Slice 3 · Client 切轨与 UI 货架（已结）](../../settled_issues/2026-12-06-dsh-022-slice3-client-subagent-catalog-and-ui-shelf.md) · [Slice 4 · Replay 人审与 0.12.0 收口（已结）](../../settled_issues/2026-12-06-dsh-022-slice4-replay-pin-review-and-release-cutover.md)
> 结论：① 全局 `dsh` 与分支 `feat/dsh-0.2.2-upgrade` 下的 `vendor/dsh` 均已干净落位 `0.2.2-rc.5`（0 字节脏改动），且 `0.12.x` 明确面向 DSH `>=0.2.2-rc.5 <0.3.0`；② 在全量 89 包 / 72 符号 / 50 CSS 变量 / 101 篇升级指南与方式 A 实机红灯实测基础上，动工前三路源码深挖另锁定 10 处高危暗坑（含 `skill-office` 绕过 `includeDefaultRoots` 泄漏、`companySessionPulse` `started subagent <name>` vs `senderSessionId` 永不归零、`DUPLICATE_AGENT_NAME` 二次动议冲突、`tool-agent-team` 全局层向 support 泄漏、`surface-purification` #3/#4 双失效、`TeamViewLike.members` Slice 1 编译断口、`motion-trajectory-oracle` `two-artifact-shortcut` 冲突及 Slice 4 漏列 `engines.dsh` 文件）；③ Owner 已按长远正确原则定案 D1–D5，4 张独立 Issue 卡全部落地绿灯并通过 P5 独立盲审结项归档。
> 归档：2026-12-06

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-06-global-and-vendor-upgrade-assessment.md](2026-12-06-global-and-vendor-upgrade-assessment.md) | 一轮全景评估：全局 `dsh` 升级时机利弊、4 级障碍地图、安全区核对与 4 切片路线 | 2026-12-06 |
| [2026-12-06-deep-source-audit-and-decision-matrix.md](2026-12-06-deep-source-audit-and-decision-matrix.md) | 二轮源码级深挖：89 包 / 72 符号 / 50 CSS 变量 / 101 指南全量核验、119 文件精确爆炸半径、6 个隐藏雷区、7 个全局插件真 SemVer 实测与 4 项拍板决策矩阵 | 2026-12-06 |
| [2026-12-06-live-red-light-diagnosis.md](2026-12-06-live-red-light-diagnosis.md) | 方式 A 实机切版红灯实测：`feat/dsh-0.2.2-upgrade` 分支下零改业务代码的 5 路 `tsc`、`pnpm verify`、`pnpm test` 实跑结果、5 个新发现与 7 类根因归档 | 2026-12-06 |
| [2026-12-06-migration-plan-v2.md](2026-12-06-migration-plan-v2.md) | 动工前全量深挖校准的 V3 定稿迁移计划：10 处高危暗坑源码实证、Owner 长远裁决（D1–D5）、11 条 `web-app` 新增行过账与 4 切片零盲区映射 | 2026-12-06 |
