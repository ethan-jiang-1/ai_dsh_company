# suspended_bugs/ · 已查明但未修复的缺陷（L0 豁免池）

难复现、依赖上游或明确决定暂不修的已确认缺陷留在这里，永久豁免 GC 剪枝。状态既非已修也非删除，编号仍占用；编号权威 = [`../../bugs/README.md`](../../bugs/README.md)。需要重新处理时，经新的明确优先级决定迁回 [`../../bugs/`](../../bugs/README.md) 并恢复活跃索引。本页自持本目录索引；归档总枢 = [`../README.md`](../README.md)。

## 待修清单

| 卡 | 挂起原因 | 重新处理触发器 |
|---|---|---|
| [BUG-212](BUG-212-pre-push-and-release-tail-budget-overrun.md) | docs-only 收尾快速路径已修；pre-push 暖树 ~46s（coverage 22s + run-gates 11s）是成本-only，不是正确性缺口 | 连续两次 push >60s，或真实 push 阻塞投诉；届时单独设计并行/分档 |
| [BUG-754](BUG-754-engines-lt-030-admits-rc.md) | 依赖上游 `vendor/dsh` `app-boot`（`includePrerelease: true` 使 `<0.3.0` 放行 `0.3.0-rc.2`）；按 P0 禁改 `vendor/dsh`，本包 `0.14.1` 已用 `>=0.3.0-rc.2 <0.4.0` | 上游 `deepseek-harness` 发布修复预发布上界比较器的 tag，且人类要求走 `pnpm sync-dsh` 同步新 pin |
