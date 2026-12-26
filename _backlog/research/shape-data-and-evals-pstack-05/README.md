---
status: 已定性
opened: 2026-12-26
---

# 围绕两头 Schema 与验收塑形：全仓实证 × pstack 05 深度消化与验证计划

> 问题：在 2026-12-23–26 刚完成 `pstack-04` 消化、L1 结构减熵、L4 行为评测净化、盲校与 P-E-V 盲验后，外部资料 `pstack/_for_coding_agents/05-shape-data-and-evals`（传统软件 × 智能体系统双对照：左头 Data/Schema、中间脚本杠杆与反官僚、右头行为契约/数字纪律/盲测 Eval）还有多少真高杠杆缺口值得借鉴？动筋骨前必须算清哪些向后兼容、既有测试/回放冲突与流程验证账，如何拆成低爆炸半径、先测后改的正交候选 Issue？
> 消费者：用户 2026-12-26 委托，并由以下 4 张问题卡消费（3 已结 / 1 活跃）：[W1 左头止血（P0·已结）](../../_archive/settled_issues/2026-12-26-pstack05-w1-left-end-schema-and-write-safety.md) · [W2 右头 Eval 与双编辑（P0/P1·已结）](../../_archive/settled_issues/2026-12-26-pstack05-w2-right-end-eval-integrity-and-double-edit.md) · [W3 智能体内容哈希与守卫下沉（P1·已结）](../../_archive/settled_issues/2026-12-26-pstack05-w3-agent-content-hash-guards-and-skill-diet.md) · [W4 维护脚本与 Skill 瘦身（P2）](../../issues/2026-12-26-pstack05-w4-maintenance-levers-and-skill-debloating.md)
> 产出的卡：[W1 左头止血（P0·已结）](../../_archive/settled_issues/2026-12-26-pstack05-w1-left-end-schema-and-write-safety.md) · [W2 右头 Eval 与双编辑（P0/P1·已结）](../../_archive/settled_issues/2026-12-26-pstack05-w2-right-end-eval-integrity-and-double-edit.md) · [W3 智能体内容哈希与守卫下沉（P1·已结）](../../_archive/settled_issues/2026-12-26-pstack05-w3-agent-content-hash-guards-and-skill-diet.md) · [W4 维护脚本与 Skill 瘦身（P2）](../../issues/2026-12-26-pstack05-w4-maintenance-levers-and-skill-debloating.md)
> 结论：`05-shape-data-and-evals` 约 50% 已落地、10%–15% 触碰既定 ADR 红线，真正高杠杆可吸收缺口约 35%–40%；经源码级动筋骨深挖提前避开 9 颗兼容/回放/门禁雷、并经 Owner 自我质询砍掉 6 项高债伪杠杆后，收敛并升格为 4 张边界正交、自带逐切片红→绿测试与流程验证计划的 `待落地` Issue（W1→W2→W3→W4），待用户从 issue 逐张审阅并授权实施。

## 核心判断摘要（已定性并升格为 4 张正交问题卡）

1. **借鉴比例与定位**：`05-shape-data-and-evals` 约 **50%** 内容本仓已经落地（部分已深于 05 包），约 **10%–15%** 与既定 ADR/宪章冲突（必须明文挡回），真正值得精准吸收的高杠杆硬缺口约 **35%–40%**，集中在四条主线：**传统软件左头边界穿透与竞态止血**、**智能体内容身份哈希绑定与纸面硬闸下沉**、**右头 Eval 假证/数学漏洞与双编辑卫生**、以及**维护脚本杠杆与 `.agents/skills/` 瘦身反官僚**。
2. **动筋骨前深挖避开的 9 颗真雷**：
   - `presented-ledger.ts` 直接反向导入 `presented-domain.ts` 会产生真实 ESM 循环依赖，且 `z.literal(1)` 会吞掉高版本账本的 `status: 'unsupported'` 语义（必须拆无环叶模块 `presented-schema.ts`）；
   - `jsonParseAs` 升棘轮前必须排除 4 处合法 `JSON.parse(...) as unknown`；
   - `prd-gate.ts` 切勿强检 `meta.md` 全量业务必填字段（会立刻炸穿 `prd-gate.spec.ts` 25+ 处、`cases.json` 6 道 CEO 题与已封存哈希的 `snapshots/replay/company-vp-eng-prd-gate`），应先下沉 **零冲突** 的 `to-fill` 占位符拦截与 `quality-loop/` 存在时的裁决/blocker 校验；
   - `compliance-guards.ts` 下沉 `drafts/ceo.md` 先行校验易误杀“已有交付物复审”与“引用历史旧盘作参考”，应砍掉脆弱 prompt 正则，只下沉零误杀的 `wait_agent` `timeout_ms <= 180000` 与 `quality_loop` `method:`（排在冒名校验之后）；
   - CEO Skill 瘦身严禁改动 frontmatter `description`（`snapshots/replay/company-handbook-smoke` 逐字快照了 `description`），且必须同 diff 解绑 `presets.spec.ts` / `quality-loop.spec.ts` 中对应的 20+ 条脆弱措辞锁；
   - `verdict-r<N>.md` 存在三份受 parity 单测强守的解析孪生，新增可选 `artifact-sha256` 必须三方同改且兼容旧盘缺失；
   - `runtime/goals/` 会直接触发 `RUNTIME_SLOTS` 封闭九槽硬闸，长程执行态 TSV 只能落 `runtime/reports/goals/`；
   - `docs/reference/commands.md` 仅余 **113B** 预算余量，新增脚本双向登记前必须同步压表；
   - 瘦身 `.agents/skills/` 必须守住 `vendor-pin.ts`（`close-out-definition` 须保留 `vendor/dsh` + `policy.md#p0-`）、`nav-count-claims.ts`（`capability-addition-definition`）与 `window-contract.spec.ts`（`web-window-ops` 12 项硬断言）。
3. **Owner 自我质询后的推荐推进蓝图**：主动砍掉 6 项高债/误杀伪杠杆，收敛为 **4 张边界正交、自带逐切片红→绿验证与回滚计划的候选 Issue**（按 `W1 确定性止血与左头 Schema → W2 右头 Eval 假证/漏洞与双编辑卫生 → W3 智能体内容哈希与零误杀守卫下沉 → W4 维护脚本杠杆与 Skill 反官僚瘦身` 分批推进，**每张均可独立立卡、独立验收关闭**）。

## 材料

| 文件 | 作用 | 日期 |
|---|---|---|
| [2026-12-26-repo-baseline-and-impact-audit.md](2026-12-26-repo-baseline-and-impact-audit.md) | 四切面全仓实证基线（`src/` 261 文件、`presets/` 11 角色、`tests/` 487 spec、11 个开发 skill）与动筋骨前 9 类兼容/测试/门禁冲突清点 | 2026-12-26 |
| [2026-12-26-pstack-05-digestion-matrix.md](2026-12-26-pstack-05-digestion-matrix.md) | `05-shape-data-and-evals` 全 6 份材料逐条消化矩阵：已有/更优、直接吸收、适配本仓改造与明确否决（附既定 ADR 护栏） | 2026-12-26 |
| [2026-12-26-owner-interrogation-and-verification-plan.md](2026-12-26-owner-interrogation-and-verification-plan.md) | Owner 自我质询（砍掉 6 项伪杠杆/高危设想）+ 4 张正交候选 Issue 蓝图 + 逐切片红→绿测试/门禁/盲审/回滚验证计划 | 2026-12-26 |
