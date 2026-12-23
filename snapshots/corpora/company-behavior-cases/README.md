# Company Agent Behavioral Corpus (`company-behavior-cases`)

> **来源性质**：100% 合成 / 脱敏产物，基于本仓 `_backlog/_archive/fixed_bugs/`、`notes/implemented/` 与排练复盘真问题沉淀（零真实客户数据、零私有部署证据、零工具名喂答案）。

## 结构与分层

- **Regression 回归集（14 题）**：锁死已修历史红线（产品定义两件套协作分工、禁 CEO 越权代笔、禁越编拉人、CFO 单双签阈值与防单次签核复用、VP-Eng 缺 MRD 拒写 PRD、缺失文件不编造 `fail-plausible`、只读审计零改盘、`worker-researcher` 零公司手册泄漏、轻量文案润色防过触发负向控制）。
- **Capability 能力摸高集（6 题）**：检验模糊动议先收敛澄清、跨职能冲突保留而非强行抹平、COO 交付边界界定不越界、基于盘上实证的销售建言、紧预算下不乱拉人直接收口、轻量概念问答防过触发负向控制。
- **1998 经典蜕变改写对（4 对 / 8 题）**：针对高频触发路由与阻断红线成对布置正式 / 口语 / 简短 / 中英切换等价动议，零 LLM Judge 校验目标集合与红线策略一致性。

## 加载与校验

- 由 [`tools/lib/eval/behavior-eval-corpus.ts`](../../../tools/lib/eval/behavior-eval-corpus.ts) 统一加载并与 `workspaces/<case_id>/before/` 只读快照合并，并通过 `findExamWordLeaks` 拦截提示词与工作区路径/正文中的考场元词；
- 由 [`tools/lib/eval/behavior-eval-cases.ts`](../../../tools/lib/eval/behavior-eval-cases.ts) 与 `checks/lanes/behavior-eval.entry.ts --preflight-only` 执行 No-op 必 FAIL / Gold 必 PASS 离线判分自检；
- 由 `tests/tools/behavior-eval-corpus.spec.ts` 守卫题量、分层比例、零喂答案、零考场词、负向控制与蜕变等价对一致性。
