---
status: 已定性
opened: 2026-12-06
---

# DSH `0.2.1` → `0.2.2` 升级时机与风险评估：全局先升还是仓内先改？障碍有多大？

> 问题：评估两个问题——① 现在是否应该立刻把本机全局 `dsh` 从 `0.2.1-rc.5` 升到 `0.2.2-rc.5`（是否会让 agent 对本仓的判断更准）；② 将本仓 `vendor/dsh` 及 `packages/company-pack` 从当前 pin（见 [AGENTS.md](../../../AGENTS.md)）升到上游 `0.2.2-rc.5` 的真实阻碍、风险等级、受影响文件面与推荐迁移路径。
> 消费者：用户 2026-12-06 直接委托的升级前可行性与风险摸底（尚未授权实施升 pin；仅作决策依据）。
> 产出的卡：—
> 结论：① **不建议为了“让 agent 判断更准”而立刻升全局 `dsh`**——本仓判断全靠 `vendor/dsh` 与本机上游源码仓 `0.2.2-rc.5`（比全局二进制更精确）；虽经真 `app-boot` SemVer 实测本机全局 7 个插件 `7/7 [OK]` 且 0 命中高危删除符号，但立刻升全局仍会打断当前 `0.2.1` 发布线的 `channel-matrix-smoke --channel global` 并引入 Session 单向存储约束；② **本仓升级属于中等偏大（Medium-High，约 2.5–4 天、精确波及 119 个受控活跃文件）的结构性迁移，但全量 89 包 / 72 导入符号 / 50 CSS 变量 / 101 篇升级指南已全部源码核验完毕，无未知黑盒**；除 `agent-team` 毕业转正与 `spawn_teammate` 退役外，二轮深挖另锁定 6 个必提前处理的具体雷区（含测试桩缺 `sessionProjections` 静默挂起、`tool-subagent` 缺省名 `agent-1`、`ui-agent-team` 模型菜单开关冲突、`MenuRegistry` 无法隐藏 `session-id` 等）及 4 项开工前必拍板决策。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-06-global-and-vendor-upgrade-assessment.md](2026-12-06-global-and-vendor-upgrade-assessment.md) | 一轮全景评估：全局 `dsh` 升级时机利弊、4 级障碍地图、安全区核对与 4 切片路线 | 2026-12-06 |
| [2026-12-06-deep-source-audit-and-decision-matrix.md](2026-12-06-deep-source-audit-and-decision-matrix.md) | 二轮源码级深挖：89 包 / 72 符号 / 50 CSS 变量 / 101 指南全量核验、119 文件精确爆炸半径、6 个隐藏雷区、7 个全局插件真 SemVer 实测与 4 项拍板决策矩阵 | 2026-12-06 |
