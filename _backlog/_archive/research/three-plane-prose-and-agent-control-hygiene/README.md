---
status: 已定性
opened: 2026-12-27
---

# 三面散文卫生、AI 控制流派与“先证有效再动手”治理框架：面向本仓的一手实证与红蓝对抗

> 状态：已定性 ｜ 立题：2026-12-27
> 归档：2026-12-27
> 问题：汲取 `ai_dsh_assitant` 仓反影子散文哲学与五大控制流派的方法论精华，在不盲搬的前提下摸清 `ai_dsh_company`（多角色虚拟公司 DSH 插件仓）“传统代码与静态审计/门禁（平面 A）× 运行态内容与行为评测/校准尺子（平面 B）× 研发治理与记忆文档（平面 C）”三面的真实熵增与确定性缺陷，并经独立红蓝对抗排雷后形成可闭环落地的 `a（修存量）+ b（防未来）` 切片蓝图。
> 消费者：[2026-12-27 三面散文卫生与智能体控制治理推敲卡](../../settled_issues/2026-12-27-three-plane-prose-and-agent-control-hygiene.md)
> 产出的卡：[2026-12-27 三面散文卫生与智能体控制治理推敲卡](../../settled_issues/2026-12-27-three-plane-prose-and-agent-control-hygiene.md)（已结）
> 结论：已完成两轮全量只读核验（Round-1 三面源码审计 + 双路 Fresh-Context 红队 A/B；Round-2 四路并行深度核验覆盖 `vendor/dsh` 真实 SDK 协议、20 题行为语料与 host 护栏、非劣效统计闭式解、S2 零 vendor 导入链与 11 preset 字节表及 replay 爆炸半径、S3/S4 全部负测与文档字节精算）。核心结论：① 平面 A 证实源码零死代码注释、1,142 行 `BUG-NNN` 注释为高价值不变量，严禁剥号或新增第 59 道门禁；同时实锤 R4 `failOpenUndefined` 92.3%–96.2% 假阳性、68 单位未收紧棘轮盈余、`picker-store` `void error` 吞错（须走 `onComposedError` 回调守分层）、5 处用户可见 `BUG-NNN` 泄漏与 7 处 IME 可零抑制收敛（`oxlint-disable-next-line` `8→2`）；② 平面 B 挖出 DSH 0.3.0-rc.4 下 5 个致命坏尺子（桥接死代码、`dsh-sdk-app` 排在公司包后污染 Host 工具面须换 `@deepseek-ai/dsh-sdk-preset`、`approval: 'never'` 短路 `onRequest` 且须返回 `{ outcome }`、`tool-ask-user` 无 `onUserQuestion` 硬睡 120s、CFO 3 题与只读 `human-interface.md` 矛盾须走方案 A、15/18 号 stub 草稿撞 `prd-gate`），以及 `drift-eval.yml` 单 job 55m 必超时须拆并行校准 job、非劣效须用 Pooled Newcombe-Wilson + Exact Rule-of-Three $N_{\min}$；③ 平面 C 与 S2 精算锁定 `CompanyLanguage` 落点（禁新建纯类型文件）、`mirror.spec.ts`、CJK 棘轮迁移、`vp-eng` 真实 `section` 21,585B / `context` 908B、`client-ui.md` +1B 余量、`demo.md` 221B `SLACK_FLOOR` 下限、`AGENTS.md:50` 单点 `tests/` 正则锁与 2 份被单测锁死须保持不动的技能行。全部未决点已在 issue 卡归零，达 >95% 实施前可证信心。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-27-plane-a-code-comments-static-audit-and-gates.md](2026-12-27-plane-a-code-comments-static-audit-and-gates.md) | 平面 A 一手源码审计：坏注释分类、`BUG-NNN` 冷库外键、近 30 提交增量、R4 静态审计、68 单位盈余与 58 道门禁体检 | 2026-12-27 |
| [2026-12-27-plane-b-runtime-content-and-eval-rulers-audit.md](2026-12-27-plane-b-runtime-content-and-eval-rulers-audit.md) | 平面 B 一手源码审计：运行态内容全景、DSH 0.3.0 下坏尺子（preset 桥接死代码、CFO 死锁、校准与预算漂移）及 replay 耦合图谱 | 2026-12-27 |
| [2026-12-27-plane-c-governance-docs-and-p7-audit.md](2026-12-27-plane-c-governance-docs-and-p7-audit.md) | 平面 C 一手源码审计：文档预算留白、失活观测器 `entry-probe.ts`、活文档硬错、政策 `§P7` 台账与机械护栏清单 | 2026-12-27 |
| [2026-12-27-red-blue-adversarial-review-and-evoi-blueprint.md](2026-12-27-red-blue-adversarial-review-and-evoi-blueprint.md) | 双路独立红蓝对抗、14 项源码事实勘误、10 个致命事前验尸、本仓四面 EVOI 证明体系与 S1–S5 最终蓝图 | 2026-12-27 |
| [2026-12-27-round2-deep-verification-sdk-corpus-math-and-traps.md](2026-12-27-round2-deep-verification-sdk-corpus-math-and-traps.md) | Round-2 四路深度只读核验：DSH SDK 协议、`dsh-sdk-preset`、20 题逐题表、NI 功效闭式解、S2 11 preset 字节表及 S3/S4 暗雷精算 | 2026-12-27 |
