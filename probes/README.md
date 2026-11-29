# probes/ · 展示面（show）

> 面：show（给人看的证据——截图、摘要、报表、导出；红了只是让人来看，不阻塞变更）。规则与例外 = [surface-contract](../docs/policy.md)。
> 什么时候读：要复核某机制/视觉行为、收现场证据，或给新探针选域时。逐探针的触发、成本与状态 = 各自头注；库存 = [检查索引](../checks/INDEX.generated.md) 的探针节。
> 现行两域 = 按证据通道分（`analyze/` = 只读日志/静态分析运维工具，7 支；`browser-visual/` = CDP 浏览器探针，1 支）。一次性端到端探索放 `runtime/tmp/` 用完即删，不回灌常驻探针树（见 [测试宪法](../docs/testing.md)）。
> `lib/` = show 专属证据/判词与开场步骤（被探针与 keyless spec 消费；不是 judge 判据、不是入口）；fixture 入口（`<域>/<fixture>/index.mjs`）不是探针。

本页是目录规则，不是清单（清单 = 目录本身）。
