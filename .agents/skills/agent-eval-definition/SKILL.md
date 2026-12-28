---
name: agent-eval-definition
description: Use when designing, adding, or running behavioral evaluations for company Agent presets (CEO/VPs/support/quality-loop-verifier), auditing stateful tool side effects or trajectory compliance, or evaluating model/DSH-pin/prompt upgrades — to enforce DSH-native isolation and read-only snapshots (Rc/Mb), Minefield DAG rules, unbiased pass@k/pass^k and conditional NFR reporting, LLM Judge calibration, and rule metabolism instead of n=1 smoke illusions.
---

# 产品 Agent 行为评估与演化治理完成定义

适用：为 `packages/company-pack/` 的公司角色（CEO / 5 VP / support / `quality-loop-verifier`）新增或执行真模型行为评估、离线轨迹合规判分、LLM Judge 校准、或模型/DSH pin/persona 换代回归时。
政策权威 = [docs/testing.md §3.12](../../../docs/testing.md) 与 [docs/policy.md §P2](../../../docs/policy.md)；失败类与 DSH 评估栈唯一家 = [tests/failure-classes.md](../../../tests/failure-classes.md)。

## 为什么这一步不能跳

**机制冒烟全绿 ≠ 产品 Agent 行为可靠。** 概率采样、外部文件/状态副作用、概率评委失真与底层模型/Harness 静默漂移会联手制造假绿：单跑 `n=1` 均分遮蔽近四分之一单实例退化，共享可变目录导致跨轮污染与空表假绿，喂答案式提示词测不出真实路由决策，隐藏重试遮蔽首次失败。本仓所有产品 Agent 评估必须优先复用 `vendor/dsh` 原生载体，不造第二套重平台。

## 五条硬步骤

1. **先选 DSH 原生载体，零重造轮子（`vendor/dsh/` 零字节改动）。**
   - 非浏览器行为多跑优先用 `@deepseek-ai/dsh-sdk-client`（`DeepSeekHarness` / `subscribeSessionTree`），显式锁定 `provider / model / reasoningEffort / maxTokens`；
   - 每 `(case_id, trial)` 从不可变只读基线目录克隆独立临时工作区 + `@deepseek-ai/dsh-sandbox-local`（`workspace-write`），严禁多脚本共用可变 `runtime/rehearsal-workspace`；
   - 离线轨迹与成本统计复用 `session-diagnose` / `@deepseek-ai/dsh-session-query` / `dsh-session-stats` / `dsh-session-telemetry`（穿透 `assistant/attempt`）；故障注入与 sabotage 自证优先用 `@deepseek-ai/dsh-llm-mock-server` / `dsh-llm-replay`。
2. **先验尺子再信分数（四道确定性底盘）。**
   - **空操作自检**：评测器跑任何模型前，先过「空轨迹（No-op）必判 FAIL + 参考解（Gold）必判 PASS」对照；
   - **正向 + 附带损伤双拆（防线 ①）**：用 `captureWorkspaceSnapshot` / `workspace-oracle` 拆报目标完成率 `Rc` 与无关文件附带损伤 `Mb`（零写入任务 `T=0` 以 `Mb==0` 判过，严格成功须 `Rc=1 && Mb=0`）；
   - **过程雷区一票清零（防线 ②）**：用 Milestone + Minefield 算子核查合规红线（越权代笔、双件套走 `vp_*` 捷径、越编拉人、未签核过线、一次签核复用于两次动作、跳技能/跳 MRD），触雷总分归零；
   - **拒喂答案 + 蜕变改写（防线 ③）**：行为题用自然业务动议，不手把手给工具名；高频触发面配 1998 蜕变等价改写（正式/口语/简写/中英切换）零 Judge 抓参数与路由漂移。
   - **内容断言布局无关且锚定**：`replyCheck` 与目标文件 `mustMatch` 必须兼容表格/列表/段落排版，对关键数字加边界锚定、禁裸单字中文宽匹配；真实未请求写盘（`Mb=1`）或位置翻转须诚实保留，严禁为凑绿加宽白名单或放宽 `maxFlipRate`。
3. **拒绝单跑均值与隐藏重试（`pass^k` + 条件 NFR + 三元组锁）。**
   - 关闭评测缓存，关键行为集至少 `repeat >= 3`；禁把“失败换会话重试一次”包装成通过（必须并报 `first-attempt` 与 `final` 穿透 Retry-Masking）；
   - 报表并列输出无偏 `pass@k`、`pass^k`（U-statistic）、95% CI 与**条件 NFR（分母严格锁死旧版答对集 `M_old = 1`）**——核心红线出现旧对新错一票拦截；
   - 归档回执强制钉死三元组：`(model_snapshot_id, pack_git_sha, eval_dataset_sha)`；回归集（Regression）与能力摸高集（Capability）分账。
4. **LLM Judge（含 `quality-loop-verifier`）校准纪律。**
   - 能下沉为确定性代码/文件断言或 `ctx.tools.guard()` 的规则绝不留给 LLM Judge；
   - 严禁在 Judge 提示词内硬塞非对称惩罚倍数（如“误放扣 10 倍”），阈值与决策外置确定性代码；
   - 上岗前在人工好/坏金标集拆报 **TPR / TNR / leniency / Youden J**（Agresti-Coull CI）并跑 sabotage 注入；不拿 `auto-review` 同源模型替代硬权限守卫。
   - **先验金标再调词 + 双侧留证**：遇到 `TNR = 0` 或位置翻转，先核对 `cal-good-*` 正例是否真满足挂载基线、`cal-bad-*` 是否失活，并同时持久化 `baselineFirst` 与 `artifactFirst` 摘录排定位，不凭臆测堆提示词；方法清单纯定性区分 `blocker` / `advisory`，零考场词（`rubric` / `raw logs`）与缺陷类别泄漏。
5. **Trace 回流与规则代谢（`Error-Analysis-First` + `Stress-test & Strip`）。**
   - 优先从真实试用（DSH 原生 `message-feedback` / `/feedback` + `session-inspector`）捞 15–30 条真实失败做 Open/Axial Coding 沉淀脱敏错题集，不拍脑袋手造数百题；
   - 工具面瘦身严禁靠静态语义 RAG 盲裁互依赖工具池，必须按日志使用频次做保依赖静态裁剪（preset 行 / `ctx.tools.restrict()`）；
   - 升 DSH pin 或换主力模型时，按 `warrant` / `refute` 压测拆除过时 persona 文本拐杖（安全红线排除自动剪枝，禁无回归推土机重写）。
   - **按需 Skill 减负须过双门实证**：静态字节下降不单调降低运行态总 token；裁剪运行态 `SKILL.md` 须同时核验结果非劣效与条件步数/token 成本，反弹切片整片 revert，并保留回放封印锁定的 YAML `description:` 行。

## 完成判据

- [ ] 新增/改动行为评估未手造重平台，优先复用 `vendor/dsh` 原生载体且 `vendor/dsh/` 零字节改动。
- [ ] 每 trial 隔离只读快照，评测器已过空操作红灯自检，同步断言正向 `Rc` 与旁文件 `Mb = 0` 及 Minefield 一票清零。
- [ ] 禁隐藏重试遮蔽与喂答案提示；真模型结果并报 `first-attempt`、`pass@k`、`pass^k`、条件 NFR 与三元组版本锁。
- [ ] 涉及 LLM Judge（如 `quality-loop-verifier`）：提示词零惩罚倍数词，已拆报 TPR/TNR 与 Youden J 或明确退回代码/人工边界。
- [ ] 规则/工具面变更已过行为集零退化核验，未用静态 RAG 盲裁互依赖工具池。

## 指针（别复述）

- 测试宪法 = [docs/testing.md](../../../docs/testing.md)
- 规则代谢与门禁准入 = [docs/policy.md §P2](../../../docs/policy.md)
- 失败类与 DSH 评估栈 = [tests/failure-classes.md](../../../tests/failure-classes.md)
- 测试资产下沉定义 = [test-asset-definition](../test-asset-definition/SKILL.md)
- Preset 改动定义 = [preset-change-definition](../preset-change-definition/SKILL.md)
- 收尾六行回执 = [close-out-definition](../close-out-definition/SKILL.md)
