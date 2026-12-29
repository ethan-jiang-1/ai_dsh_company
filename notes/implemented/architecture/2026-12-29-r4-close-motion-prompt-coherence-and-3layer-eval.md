# Agent Note: 宿主 `close_motion`、技能根隔离与三层 Eval 校准边界

Status: implemented

> Owns: packages/company-pack/src/host/commands/close-motion-tool.ts
> Pin: tests/host/commands/close-motion-tool.spec.ts
> Supersedes: 无

## 问题

此前动议收口依赖 CEO 手工依次改写 `meta.md`、追加 `kb/motion-ledger.md` 并移动归档目录，既缺乏预提交校验又容易出现顺序矛盾（`chairing-staff-meeting` 与 `content/templates/meta.md` 对终态写入时机各执一词）。与此同时，`quality-loop` 流程技能与面向市场/产品定义的 `product-definition` 共处 `presets/_shared/skills/`，使 `quality-loop-{producer,verifier}` 两个 support preset 被动暴露无关技能，且仓库残留已不再被无 shell 运行面调用的 `verdict-hash.mjs`。在评估侧，`verifier-calibration-audit.ts` 未接入确定性 Layer-1 预检，使机械缺陷混入 LLM 分母虚抬 TPR；校准集的四份非机械坏稿含有自曝式措辞；`cases.json` 存在路径错位（`coo`）与空断言；缺少确定性 Layer-2 人工抽验工具。

## 决定

1. **宿主原子收口工具 `close_motion`**：新增归属 `ceo-only`、`mutating: true` 的全局宿主工具 `close_motion`，经强执 `defineCompanyHostTool` 注册，并在执行前二次核验调用者角色、`final.md` 非空、目标归档无冲突及 `kb/motion-ledger.md` 安全读态。写入前在内存中合成待落盘的终态 `meta.md` 并调用真实 `gateToolCall`（`prd-gate`），校验未过则零落盘拒绝；通过后原子更新 `meta.md`、可选调用 `archiveDeliverableDir`（禁止软链与覆盖）并按 `slug` 幂等替换或追加 canonical 七列 `kb/motion-ledger.md` 行。纯逻辑沉淀在 `packages/company-pack/src/lib/deliverables/motion-closeout.ts`，终态词表直接复用 `META_RESULTS`，禁止影子枚举。
2. **`host/commands` 分层收敛**：在 `prd-gate.ts` 导出 `buildRealPrdGateDeps`、在 `localized-command.ts` 导出 `HostLanguageLike`，消除 `validate-deliverable-tool.ts` 与 `init-motion-tool.ts` 的重复跨子域引用，保证新增 `close_motion` 不突破 `src-layering` 既有边数与双向偶对棘轮且维持零环。
3. **共享流程技能物理隔离与死脚本退役**：将 `quality-loop` 技能迁移至 `packages/company-pack/presets/_shared/quality-loop/skills/quality-loop/`，仅由 `quality-loop-producer`、`quality-loop-verifier` 与 `vp-eng` 挂载，support preset 彻底断开 `presets/_shared/skills/`；删除已无运行消费者的 `verdict-hash.mjs`，收紧 `js-mjs-allowlist.json` 与 `JS_MJS_PERMANENT_CEILING`，统一由无 shell 工具 `quality_loop_verdict_hash` 承担裁决哈希回填。同步清理角色与 support 预设里的评测内部指标泄漏、相互冲突的预读/收口顺序、缺失的 `productized` 交付路由及冗余禁词句，并刷新全部回放夹具与封印。
4. **三层 Eval 与校准解耦**：在 `verifier-calibration-audit.ts` 中将生产同源 `runVerifierLayer1Precheck` 接作 Stage-1（零 token 拦截机械缺陷，且将其排除出 Stage-2 LLM TPR/TNR/Youden J 分母）；将 `cal-bad-{02,03,05,09}.md` 改写为不含自曝措辞的隐蔽 Layer-3 对抗样本并保留各自方法包 `check-id` 依据；修正 `cases.json` 的 `coo` 目标路径、补齐缺失断言与双语 `replyCheck` 对称性、增补独立 CMO MRD 用例；扩充 `tier-a-cases.ts` 覆盖独立 CMO 与 `close_motion` 原子收口；新增纯确定性 `tools/lib/eval/human-spot-check.ts` 提供分层盲抽样、去标签清单与安全 Cohen's Kappa 计算。

## 备选方案

- **仅靠提示词规定 CEO 收口顺序**：保留手工编辑多文件并继续加强 persona 要求。放弃原因：模型仍会因漏步或读取旧模板导致终态与台账失步，且无法在写入前拦截未过 `prd-gate` 的终态。
- **保留 `verdict-hash.mjs` 与同目录共享技能**：仅在测试里忽略无关技能与旧脚本。放弃原因：support preset 真实挂载面会持续泄漏无关指令，而无 shell 宿主已由 `quality_loop_verdict_hash` 覆盖全部能力。
- **将 Layer-1 拦截计入 LLM 校准总分**：把零 token 预检挡下的机械坏稿与 LLM 裁决合并算单个 TPR。放弃原因：会用确定性正则能力掩盖 LLM 对隐蔽 Layer-3 缺陷的真实漏检率。

## 后果

- **买到**：动议收口从多步手改收敛为单次预校验原子写入；support preset 不再看到无关的 `product-definition` 技能；死 `.mjs` 脚本永久退场并收紧白名单；校准报告拆开确定性拦截与 LLM 真实分辨力，评测语料消除已知路径错位与空断言。
- **付出**：`close_motion` 成为受控注册面成员，需与回放场景、工具表及角色说明同步维护；更隐蔽的 Layer-3 对抗校准样本与更严格的 `cases.json` 断言会更真实地暴露模型耗时与发现步骤开销，要求如实记录超时与预算超出而不允许放宽阈值粉饰结果。

## 验证

- `tests/lib/deliverables/motion-closeout.spec.ts`：覆盖终态词表派生、日期/占位符校验、`meta.md` 保头更新及台账幂等 upsert；红形态为允许 `in-progress` 终态、吞掉占位符或重复插入同 slug 行。
- `tests/host/commands/close-motion-tool.spec.ts` 与 `tests/host/index/host-composition.spec.ts`：覆盖非 CEO 越权、只读沙箱与 `dataBlocked` 零落盘、`prd-gate` 拒绝零落盘、归档撞名预检、软链拒移及注册表闭合；红形态为越权/未过校验仍改盘或工具未进 `HOST_TOOL_TIERS`。
- `tests/presets/quality-loop.spec.ts`、`checks/lanes/preset.entry.ts` 与 `checks/lanes/replay.e2e.ts`：验证 support preset 未挂载 `presets/_shared/skills/`、全量角色真挂载、无死脚本残留与回放封印一致；红形态为技能泄漏、回放 diff 或封印失配。
- `checks/audit/verifier-calibration-audit.ts --self-test`、`tests/tools/behavior-eval-corpus.spec.ts`、`tests/tools/tier-a-cases.spec.ts` 与 `tests/tools/human-spot-check.spec.ts`：验证 Stage-1 零误杀正例且精准拦截机械坏稿、Layer-3 坏稿进入 Stage-2、语料 No-op/Gold 预检与盲抽样去标签；红形态为机械缺陷混入 LLM 分母、语料断言空转或盲单泄漏标签。
- `pnpm verify`（含 `src-layering`、`replay-scene-liveness`、`doc-budget`、`notes-format`）与受控墙钟/并发上限下的真模型 Tier-A / Tier-B 实跑报告（如实留存超时与失败 trace）。
