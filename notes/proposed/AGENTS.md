# AGENTS.md —— proposed/

`proposed/` 只收**已批**的 RFC：未批准的思考住 [_backlog/issues/](../../_backlog/issues/README.md)。
批准标记 = 头部之后一行 `> 批准：<用户令或 Plan Mode 通过日期>`（`proposal-scheduled` 门禁查前 12 个结构行）。

格式 = [../README.md](../README.md) §五 的 proposed 骨架：`## 问题` / `## 提案` / `## 备选方案` /
`## 验收标准` / `## 风险`。

- **验收标准先写「怎么测」**：机制面 = 实现前先红的检查；行为/UX 面 = Given/When/Then 场景；
  文档/流程面 = 走查判据。写不出可执行验收 = 提案未成熟，回推敲卡（分层判据 =
  [docs/testing.md](../../docs/testing.md) §3.7/§3.8）。
- **实施走红绿环**：先想怎么测 → 最小实现 → 复跑见绿 → 一个切片一个循环；弱化断言凑绿不是修法。
- **毕业 = 每一条有归宿**，不是全部实现：同 diff 把 `## 提案` 改写成现在时 `## 决定`，
  `## 验收标准` 与 `## 风险` 折进 `## 后果`，改 `Status:` 后移入 `implemented/<class>/`。
