# 测试宪法：什么算证据

> 性质：顶层政策——测试政策**唯一家**。管**政策与证明边界**；行级映射 = [tests/README](../tests/README.md)，脚本索引 = [checks/README](../checks/README.md)，快照 = [snapshots/README](../snapshots/README.md)，思想源自 DSH `docs/testing.md`（[external](./reference/external.md)）。

## 1. 分层与证明边界（每层只证明自己能观察的性质）

| 层 | 证明什么 | **不证明什么** |
|---|---|---|
| 结构门禁 `verify` | 结构、一致性、簿记 | 运行行为 |
| keyless 单测 `test` | 模块正例与错误路径、纯函数视图模型、静态渲染 | 真入口、真渲染交互；whole-client 组合子层 = [tests/README](../tests/README.md)（无浏览器） |
| 装配冒烟（`preset-smoke` / `client-load-smoke`） | 真挂载、零失败 | 内容语义 |
| 机制冒烟（`delegation-smoke`） | 模型可见边界 | 设计取舍、跨面正确 |
| 重放 lane（`replay-smoke`；会话日志 + sidecar 回放，无 key；`--ui` 无可用场景） | 会话级行为复现与回归锚 | 录制之外的行为、设计取舍 |
| CLI 集成（`snapshot-motion-smoke`；真实 CLI + 临时 fixture，不进 `pnpm test`） | 真实 CLI 进程路径 | 语义 |
| 发布与分发（`release-smoke`） | 安装形状、built 入口可达 | 语义 |
| 容器交付（`verify-docker`：`--quick`/全量） | 构建隔离、Linux 原生、编排/反代 | 业务、公网 TLS |
| 认证档（真模型） | 真行为 | 跨面正确 |
| 行为质量档（`candidate-scan-eval` 已耗；角色评估见第 8 级） | 候选扫描内容质量 | 机制回归 |

换档先问能否证明目标性质。

### 1.1 资产命名语法（文件名 = 证据类型；目录 = lane；两者冲突 = 红）

| 名字 | 证据类型 / 命令 |
|---|---|
| `tests/**/*.spec.{ts,tsx}` | keyless（`pnpm test:spec`；`pnpm test` 兼容）；目录 = 被测面 |
| `checks/lanes/*.e2e.ts` | 真进程（`pnpm test:e2e`；含 keyless process/built 与自行 spawn vitest 的 meta-lane） |
| `checks/lanes/*.entry.ts` | 真浏览器 / 真 profile / 真 tarball（`pnpm test:entry`） |
| `checks/lanes/*-lane.ts` | lane runner（只调度） |
| `tests/checks/*.test.ts` | 门禁自身（`pnpm test:checks`） |
| `probes/**/*-probe.ts` | 手动诊断证据，不进 `test:*`（fixture 入口只允许 `<域>/<fixture>/index.ts`） |
| `checks/audit/*-(audit\|check\|eval\|ratchet).ts` | 只读判据/报告 |

**纪律**：`generative.e2e` 这类 meta-lane 仍是 asset；`*-lane.ts` 只调度不自证。**名字不编码失败类或 owner**（[test-asset-naming](../notes/implemented/testing/2026-11-13-test-asset-naming.md)）。
禁词：`golden`/`util`/`misc`/`helper`/`common`/`tmp`/`temp`/`new`/`old`/`copy`/`backup`；机械判据 = `naming-contract`，未登记 lane/失败类 = `asset-lanes.spec` 红。用例名用现在时行为命题、不写 "should"。
## 2. 改动面 → 最小证据（同 diff 交付）

- **行级映射**唯一家 = [tests/README](../tests/README.md)（[归档说明](../notes/archived/process/2026-10-10-minimal-evidence-mapping-home.md)）：最小证据与改动同 diff 同行不欠账；单测、smoke、rationale **不替代组装转录**（会话固化证据仅回放场景）。

## 3. 证据纪律（DSH 教义的本仓投影）

1. **验证世界，不信自报**：断言读日志、盘面与外部观察。
2. **mock 白名单**：只替非确定边界（模型/网络/时钟），下游保真并自述边界。keyless 层零未白名单模块 mock（现两处：`foundation-safety` 的 `node:os`、下条 `node:fs` 例外）；`company-client-composition` 与 `probe-web.spec` 仅作参数注入。
   - **定点读取观察例外**：`tests/host/contract/file-shape-agreement.spec.ts` 可包装 `node:fs.readFileSync`，仅对显式绝对路径计数或注入一次失败/读后变更，其余真实 call-through；禁扩为业务 spec 计数器。
3. **真实入口**："能跑"取自真实形态（`pnpm dsh`/真挂载/发布产物）；手搭不算数。
4. **单向归因**：单跑才绿 = spec 自身缺陷；测试自负资源 teardown。
5. **掩盖黑名单**：禁 sleep、盲扩超时、retry、整文件串行、弱化断言；retry 仅真模型档（`retry: 0` 由 `skip-budget.spec` 守卫）。诊断走 `flake-audit.ts`，不建 `.skip` quarantine。
6. **防假绿与反向断言 fail-closed**：命令链 `set -o pipefail`；自跳过不是成本信号（新增 skip 须配「预期 N 个真跑」守卫，全跳 = 假绿）。凡断言某禁用子集为 `0`（反向/缺席守卫），前置必须断言被扫全集 `> 0`，杜绝空列表真空假绿。
7. **prove-it-red、默认根与共享层升格**：守卫须制造回归看红、还原看绿留证。`BUG-nnn` 标题或 graduation 记录须对真事故卡 + 同文件 `// 负例留证 日期：…`（`guard-red-record` 强制）。安全/围栏 spec 禁全量注入替换默认解析器，至少保留一条走真实默认生产路径的集成用例。凡根因在横切共享语义或同模块二次复发，须先收口唯一原语并交付独立真值差分（如 `mdast`）或等价类矩阵。
8. **红/场景先行**：机制面改动 = 实现前那个测试已存在且红（红→绿）；行为/UX 面 = 场景先立（Given/When/Then + 判据点名）；口头担忧第二次提起 → 立卡或明确否决，不留复发性话题。
9. **判据读什么，写死**：探针/审计的判据只读类型化字段（agent 正文只认 `content[].type==='text'`、路径只认 `file_path`、行为只认事件 `type`），不对整段 `data`/`arguments` 做正则；结论必须有收口凭据（`turn/end`），超时 = 无结论、不得判绿；判据要能拿同一份事件流离线复判（`--log`/`--evidence`）。
10. **DSH 底座优先与插件双红线**：按 [failure-classes.md](../tests/failure-classes.md) 武器梯队选最低真底座，不手写假壳或留慢 E2E；组件测可见行为、不锁类名/内部 hook；凡注册必证 `dispose()` 与局部重载零残留（HMR-safety）；执行单 = [test-asset-definition](../.agents/skills/test-asset-definition/SKILL.md)。
11. **探索→下沉与薄浏览器确定性**：端到端探索仅作发现雷达（一次性脚本放 `runtime/tmp/` 用完即删），真问题向下沉淀并同步退役被替代的旧慢探针；真浏览器检查必拦 `pageerror` 与 SSE 断连/重同步告警，禁 `networkidle`/裸 sleep，配宿主磁盘/日志权威态双证（[2026-11-29 Note](../notes/archived/testing/2026-11-29-exploratory-mining-dsh-native-sinking.md)）。
12. **产品 Agent 行为评估铁律**：真模型行为评估 ≠ `n=1` 冒烟——评测器先过空操作自检；每 trial 独立只读快照拆算正向 `Rc` 与旁文件 `Mb = 0`；过程红线走 Minefield 一票清零，禁喂答案与隐藏重试（并报 `first-attempt`/`pass@k`/`pass^k`/条件 NFR）；LLM Judge 惩罚外置代码并拆报 TPR/TNR/Youden J；执行单 = [agent-eval-definition](../.agents/skills/agent-eval-definition/SKILL.md)。

## 4. 资产所有权

- 证据分类与归属唯一家 = [snapshots/README.md](../snapshots/README.md)（[Note](../notes/implemented/testing/2026-11-30-snapshots-annex-renaming.md)）。
- `workspace.expected/` **独立编写**（与录制解耦），防自证一致作弊。
- `candidate-scan-corpus` 恢复语料时以 `labels.md` 为判据家。

## 5. 节奏与授权

- 不默认全量：按 §2 选最小证据；CI = 门禁 + 干净环境；pre-push = 免浏览器/免 `DSH_HOME` 安全网（`verify` + `tools/lib/core/asset-lanes.ts`）。
- **绿线纪律**：每次 push 都过 CI；CI 红 = 停线先修，不积压未推 commit。
- **硬门禁对齐 + 便宜先行**：`release --verify` 先跑 CI 的无条件硬门禁（verify / typecheck / lint / dup /
  test:checks），再跑 `coverage:ratchet` 与 6 条 release smoke，按耗时升序。pre-push 的 `smoke:fast`、
  CI 按面的 `ui-scene` 等仍各自兜底，不在 READY 内。**READY = 这些门全绿**（不等于一切门都过）。
- **同树同身份**：READY 绑 tree；squash / amend message 不作废，改内容才重跑。门禁红必须点名门禁 + 下一步命令；
  环境依赖（如沙箱禁 `ps`）要带可用回退。依据 = [release gate Note](../notes/implemented/process/2027-01-01-release-gates-aligned-and-tree-ready.md) ·
  [绿线 Note](../notes/implemented/process/2027-01-01-green-line-gate-discipline.md)。
- **真入口面**（`client-load`/`preset`/`ui-scene`/`replay`）：不拦 `push`，归 `pnpm smoke:surface`/CI/`release --verify`。
- **容器**：`verify-docker.ts` 不进 `pre-push`（[分层](../notes/implemented/architecture/2026-12-21-docker-verification-tiering-and-build-caching.md)）。
- **下限** = `vitest*.config.ts` + `pre-push` 增量覆盖 + `coverage-baseline.json`（v2 域加权 + 安全单钉，新 80/70）。
- **前道**：[防逃逸](../notes/implemented/testing/2026-12-03-front-loaded-escape-prevention.md) · [探针](../notes/implemented/testing/2026-12-03-probe-dirty-fixtures-and-ux-redlines.md)。
- **演进**：[W1](../notes/implemented/testing/2026-12-05-defense-wave1-true-renderer-browser-ci-doc-as-test.md) ·
  [W2](../notes/implemented/testing/2026-12-05-defense-wave2-dsh-contract-fidelity-and-static-fitness.md) ·
  [W3](../notes/implemented/architecture/2026-12-05-defense-wave3-world-matrix-client-seams-and-dual-engine.md) ·
  [UI](../notes/implemented/testing/2026-12-05-ui-ux-regression-defense-seams-journeys-and-stress-browser.md) ·
  [0.2.2](../notes/implemented/testing/2026-12-07-dsh-022-native-testing-and-observability-harvest.md) ·
  [探索](../notes/implemented/testing/2026-12-07-dsh-022-testing-and-probe-ergonomics.md) ·
  [二轮](../notes/implemented/testing/2026-12-07-dsh-022-testing-harvest-round2.md) ·
  [TS1](../notes/implemented/process/2026-12-08-ts-align-phase1-toolchain-lint-guards.md) ·
  [首提](../notes/implemented/process/2026-12-21-first-shot-commit-quality-system.md) ·
  [破壁](../notes/implemented/process/2026-12-23-deterministic-bug-escape-and-interrogate-review.md) ·
  [L4](../notes/implemented/testing/2026-12-23-l4-behavior-eval-decontamination-and-baseline.md) ·
  [Flake/CI](../notes/implemented/testing/2026-12-24-flake-observability-wait-and-ci-cost-governance.md) ·
  [盲校](../notes/implemented/testing/2026-12-24-blind-verifier-calibration-and-ratchet-hardening.md) ·
  [右头防漏](../notes/implemented/testing/2026-12-26-eval-integrity-explain-the-number-and-double-edit.md) ·
  [W2减负](../notes/implemented/testing/2026-12-28-wave2-spec-consolidation-and-evidence-gated-skill-diet.md) ·
  [R3反Goodhart](../notes/implemented/process/2026-12-29-r3-anti-goodhart-governance.md) ·
  [CPU让路](../notes/implemented/process/2026-12-24-cpu-budget-and-nice-priority.md) ·
  [否决变异](../notes/rejected/testing/2026-12-21-prepush-diff-mutation-and-archive-revert-gate.md)。
- **矩阵**：`host-world-matrix`/`company-panel-contract-generator`/`company-ui-journeys`、`escape-rate-audit`。
- **覆盖**：`coverage:ratchet`；[failure-classes](../tests/failure-classes.md)；`tsconfig.*`/`lint`/`dup`；[§P3](./policy.md)。
- **未覆盖**：多人 UX（[ev](../notes/archived/testing/2026-10-09-collaboration-probe-evidence.md)，并发 `company-root-process.e2e`）。
