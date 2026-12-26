# Agent Note: P-E-V 轨道工具化与默认隔离冷启模拟栈

Status: implemented

> Owns: `tools/sim/pev-audit.ts`
> Pin: `tests/tools/pev-audit.spec.ts`
> Supersedes: 部分 notes/implemented/process/2026-12-26-pev-blind-trace-verification.md（将 P-E-V 运行态模拟升级为默认隔离冷启栈、只读取证快照器与机械三方防串通审计器）

## 问题

[P-E-V 盲验纪律](./2026-12-26-pev-blind-trace-verification.md) 立住了三角色隔离与一次性 Nonce 规矩，但实际落地仍暴露三处结构性脆弱点：

1. **规则靠散文与临场脚本支撑**：Validator 取证（无 `ps`、Docker socket、SQLite 只读语法、`.jsonl.zstd` 顶层 `r.type`）与 Planner 三方 `transcript.jsonl` 防串通审计每次都需要临场手写临时脚本，既易踩机械坑，又让最贵的独立评审精力耗在搬运字段而非语义审查上。
2. **模拟验收与日常持久化栈混用**：`pnpm deploy:sim` 直接打在持久化 `company-s4-local` 栈上，既无法证明「0 卷冷启」成功，又持续累积墓碑、收件箱记录与空残留目录。
3. **缺少基线合同与洁净树锚点**：每次 Planner 临场拟合同导致严格度浮动，Manifest 也未记录 `gitDirty`，无法机械区分「开发未提交树演练」与「最终提交洁净证据」。

## 决定

不新增结构门禁（守住门禁封顶），而是将大面流程固化为三件薄工具与一份基线合同：

1. **默认隔离 0 卷冷启栈与安全拆除**：
   - 新增最小覆盖层 `tools/sim/deploy/compose.isolated.yaml`（仅重写 project 名、容器名、命名卷与网络名），复用 `tools/deploy/compose.yaml` 单一事实源。
   - `tools/sim/deploy/run.ts` 默认以 `--isolated` 启动独立 `company-s4-sim-<slug>`（端口段 `3280..3286`，启动前仅对本隔离 project 执行 `down -v` 确保 0 卷冷启），并同时清理 owner workspace 与 `duty-workspace` 下的临时目录；`--shared-stack` 显式 opt-in 日常栈；`--cleanup <manifest>` 经 `assertSafeCleanupTarget` fail-closed 校验后仅拆除隔离栈。
   - Trace Manifest 升级为 `schemaVersion: 2`（含 `mode`、`composeProject`、`containerPrefix`、`networkName`、`ports`、`gitDirty`、`gitDirtyCount`），并保留对 `v1` 清单的解析兼容；中立性校验收敛到 `findManifestNeutralityViolations` 单一原语。
2. **机械取证快照器 `tools/sim/deploy/inspect.ts`**：
   - 只读收集镜像/进程/卷/`collaboration.json`、HTTP `401` 边界、Hub 只读 SQLite、CFO 收件箱、内存解压 `.jsonl.zstd` 会话与 `semanticExcerpts`；让 Blind Trace Validator 把注意力放到 **独立直查抽检 + 语义挑刺 + 阻塞/非阻塞观察分级**。
3. **机械三方防串通审计器 `tools/sim/pev-audit.ts`**：
   - 纯逻辑模块 `tools/lib/dev/pev-audit.ts` 机械校验三份 `transcript.jsonl` 的独立 ID、完整性与 SHA-256、`kill(E) < invoke(V)` 生命周期零重叠、子代理零改仓、`send_message` 接收方隔离、零互认 ID、Validator 首轮零叙事污染，以及 Manifest 中立性与 `gitDirty` 洁净锚点（仅开发期显式 `--allow-dirty` 放行并出告警）。
4. **基线合同与规则台账补齐**：
   - 在 `tools/sim/deploy/README.md` 固化 `B1`–`B7` 基线验收合同；在 `docs/policy.md` §P7 登记 P-E-V 无口头拦闸条目的复审期。

## 备选方案

- **维持日常持久化栈、仅靠 `finally` 加强清理脚本**：无法证明 0 卷冷启、也无法避免异步同步竞态在非参与席位留下空目录及 SQLite 墓碑累积，故否。
- **在 `tools/sim/deploy/` 复制一份完整的 `compose.isolated.yaml`**：制造两份编排事实源，日后改环境变量或镜像必漂移；最小覆盖层合并 `tools/deploy/compose.yaml` 更干净，故否。
- **继续只靠 Validator 每次手写取证脚本、Planner 手写防串通审计**：重复踩字段与环境坑，且验证质量随当次 Agent 细心度剧烈波动，故否。
- **往 `probes/` 或 `checks/gates/` 新建探针/门禁**：触犯 `policy.md` §P2 的门禁与探针数量棘轮封顶，且模拟工具本身归属 `tools/sim/`，故否。

## 后果

- **买到**：每次默认跑 `pnpm deploy:sim` 都是真 0 卷冷启且零污染日常栈；Validator 与 Planner 从手写一次性脚本解放出来，专注于语义审查与异常分级；Manifest 自带 `gitDirty` 洁净锚点，`pev-audit.ts` 可在秒级内机械复核防串通（隔离栈运维韧性演练已由 [2026-12-26-isolated-ops-drill-and-prefixed-backup.md](./2026-12-26-isolated-ops-drill-and-prefixed-backup.md) 参数化复用生产备份/恢复脚本）。
- **付出**：`tools/sim/` 多了 `compose.isolated.yaml`、`inspect.ts`、`pev-audit.ts` 三个文件，以及 `tools/lib/dev/pev-audit.ts` 一个纯逻辑模块；隔离模拟并发起跑时需用 `--port-base` 避开默认 `3280..3286` 端口段。
- **未覆盖边界**：`403`/`409` 与金丝雀植入动作本身仍是运行期瞬时断言，不入 SQLite；终判仍需配合静态审阅 `run.ts` 与 `inspect.ts` 的独立直查抽检。`policy.md` §P7 已登记：尚无 pre-push 门禁拦截「未跑 P-E-V 却口头宣称模拟通过」。

## 验证

- 命名空间推导、安全拆除 fail-closed、中立性校验、Manifest v1/v2 解析与 `compose.isolated.yaml` 全键覆盖：[deploy-sim.spec.ts](../../../tests/tools/deploy-sim.spec.ts)（放行 `shared` 拆除、漏覆盖任意卷/服务/网络或混入结论/密钥字段即红）。
- 三方 `transcript.jsonl` 防串通八项不变量与篡改负例：[pev-audit.spec.ts](../../../tests/tools/pev-audit.spec.ts)（重复 ID、缺失 kill、时序重叠、子代理改仓、越权发信、互认 ID、首轮污染或脏树未带 `--allow-dirty` 即红）。
- `run.ts --cleanup`、`inspect.ts` 与 `pev-audit.ts` CLI 入口及退出码隔离验证：[deploy-scripts.test.ts](../../../tests/checks/deploy-scripts.test.ts)。
- 分层守卫、文档预算与索引新鲜度：`pnpm verify` 与 [layering.spec.ts](../../../tests/repo/structure/layering.spec.ts)。
