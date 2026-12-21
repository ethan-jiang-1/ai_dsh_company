---
status: 已定性
opened: 2026-12-21
---

# 提交时质量：把防线前移到「首次提交」的四层体系

> 问题：三轮全仓找 bug（81 张卡）之后，如何从编译期、静态审计、测试资产与流程上让代码首次提交就高质量，而不是事后反复大扫荡？
> 消费者：[2026-12-21-first-shot-commit-quality-system.md](../../settled_issues/2026-12-21-first-shot-commit-quality-system.md)（用户 2026-12-21 授权系统补齐并静默落地）
> 产出的卡：[2026-12-21-first-shot-commit-quality-system.md](../../settled_issues/2026-12-21-first-shot-commit-quality-system.md)
> 结论：第三轮 29 张卡里 27–28 张是遗漏型缺陷与跨边界漂移，初版「pre-push diff 变异 + 归档回退必红」对首次提交拦截率 < 4%。改落四层首次拦截体系：编译期穷尽/单一源、升级 R1/R5 静态能力墙（0 新增 gate）、四类高危面首写不变量/差分、Feature 切片合入前 6 项遗漏只读盲审 + escape-rate 多波次结构债校准。
> 归档：2026-12-21

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-21-commit-time-quality.md](2026-12-21-commit-time-quality.md) | 第三轮 29 卡逐张遗漏反证、四层首次拦截方案、度量校准与明确不做清单 | 2026-12-21 |
