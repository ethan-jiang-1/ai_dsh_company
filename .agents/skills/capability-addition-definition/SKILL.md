---
name: capability-addition-definition
description: Use when adding or moving company content (role, capability, method, template, workflow, policy) or deciding its layer — run the four lifetime questions, two deletion tests, and second-consumer check before editing.
---

# 新增内容的归位完成定义

适用：新增或搬动角色/persona、能力档、方法包、模板、流程 skill、政策线、默认状态。
规则唯一家 = [内容宪章](../../../docs/contracts/content-charter.md)（四槽、三层、铁律、成本表、红牌、变更协议）；本 skill 只管**先答后改**的次序与判据，因层越高搬家越贵。

## 步骤

1. **定四槽**（宪章 §2）：人（身份/工具面）、流程（次序/交接/裁决）、方法（怎么做/检查表/判据）、政策（强制线/阈值/升级/签字）。答不出 → 回卡。
2. **答四问**（按序写进卡 `## 抽象度`）：① 换公司要改 → 公司层；② 换产品类型要改 → 产品类型层；③ 换做法要改 → 方法层；④ 仅机制变才改 → 通用/契约层。全「不」= 未找到不变量，停。
3. **跑两测**（草案上真删）：**换公司测试**（删公司名/行业词/人名/具体阈值）；**换方法测试**（删方法名/层级名/编号族/检查表）。骨架垮了 → 回第 1 步。
4. **点名第二消费者。** 标「通用」须在盘上指出第二家公司、第二产品类型或第二套 fixture（如 `tests/fixtures/companies/`、`tests/fixtures/`）。说不出 → 降一层；确有平台理由 → 登记单例例外（复审日期 + 搬家成本 + 触发条件）。
5. **按成本定抽象度**（宪章 §8）：高成本缝（preset/工具面/流程契约/门禁）首日抽象；低成本内容（方法/检查表/领域词/政策数字）先具体。
6. **落层并同 diff 更清单**：内容文件 + [manifest.json](../../../packages/company-pack/content/manifest.json)（content 新增/改名必改）+ 卡与 Note。目录 ↔ 层 = [content/README](../../../packages/company-pack/content/README.md)。
7. **宪章 §9 红牌自查**：公司名/行业词进通用层、方法名进 persona、无方法槽的「通用能力」、为单一消费者造通用层、例子当规则、清单未更新。
8. **Note 写「归位」三问**：为什么这层 / 什么逼它搬家 / 哪个更低层被排除。

## 样例（真实教训）

**SA/SQA（2026-11-06 → 2026-11-09）**：E/V 分家 = 流程（不变）；V 模型、`TC-###`、五学科 = 方法（随公司/产品类型变）。初版全塞 persona 与 skill（最高成本层），换公司即须改包，被迫退役重做。正确归位 = 短 preset 能力档（人）+ 共享流程 skill（流程）+ `<DSH_HOME>/company/methods/<role>/<slug>/SKILL.md`（方法）+ 公司政策层（政策）。见 `_backlog/_archive/settled_issues/`（`producer-verifier-quality-loop`）。

## 完成判据

- [ ] 遵守 [policy §P0](../../../docs/policy.md#p0-绝对铁律严禁改动-vendordsh)。
- [ ] 四槽与变更共变体明确；卡 `## 抽象度` 四问逐条作答。
- [ ] 两测在草案上实删过（说得出删了什么、垮没垮）。
- [ ] 第二消费者可指认，或单例例外三件已登记。
- [ ] 宪章 §9 六条红牌逐条有结论；manifest/索引同 diff 更新；Note「归位」三问已写。

## 指针

[内容宪章](../../../docs/contracts/content-charter.md) · [content/README](../../../packages/company-pack/content/README.md) · [manifest.json](../../../packages/company-pack/content/manifest.json) · [_backlog 问题卡模板](../../../_backlog/issues/README.md) · [notes/README](../../../notes/README.md) · persona 预算唯一家 = `checks/gates/` 目录
