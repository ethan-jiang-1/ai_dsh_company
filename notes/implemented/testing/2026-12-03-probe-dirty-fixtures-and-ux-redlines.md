# Agent Note: 探针隔离态脏环境夹具、默认 UX 红线、斜杠走查单与 CLI 边界守卫

Status: implemented

> Owns: `tools/lib/session/session-evidence.mjs#DEFAULT_UX_REDLINES`
> Pin: `tests/session/session-evidence.spec.ts`
> Supersedes: 无

## 问题

既有会话与运维探针存在四处可导致假绿或现场事故的缺口：
1. `explore-evidence-probe.mjs --drive` 只在干净空盘运行且不默认启用 UX 红线，真实环境里常见的邻居公司盘越界读（含 `../` 相对路径穿越）、审批弹出、工具超时、连续重试死循环与空记录假绿无法被默认拦住；
2. 高频公司斜杠命令（`/delivery`、`/prd`、`/req`、`/company-settings`、`/company-diagnostics`）缺少可复用的固定走查单与反自回显哨兵；
3. `ask-latency-probe.mjs` 扫描 `<home>/sessions` 无数量上限，在长历史本机 home 上存在无界解压与内存暴涨风险；
4. 部分 `probes/` 与 `tools/dev/` CLI 脚本缺无副作用 `--help`，顶层语法/导入损坏或误触发副作用难在 keyless 阶段发现。

## 决定

不新增探针文件（守住 `policy.md §P2` `MAX_PROBES` 封顶），全部收敛到既有 `tools/lib`、`probes/`、`checks/lanes/` 与 `tests/checks/`：

1. **统一默认 UX 红线包与 fail-closed 判定**：[session-evidence.mjs](../../../tools/lib/session/session-evidence.mjs) 导出 `DEFAULT_UX_REDLINES`（`no-approvals`、`no-tool-timeout`、`no-outside-read-success`、`no-retry-loop`、`turn-end`）；越界读检测同时解析相对 `../` 与绝对路径及 `targetPath`，并在 `records` 为空且存在期望项时 fail-closed 判败；[session-drive.mjs](../../../probes/lib/session-drive.mjs) 完整保留工具参数不截断，隔离态默认注入脏环境夹具（邻居公司盘哨兵文件 + 合成老会话样本，登记在 [carrier-registry.mjs](../../../checks/lib/carrier-registry.mjs)）；[explore-evidence-probe.mjs](../../../probes/analyze/explore-evidence-probe.mjs) `--drive` 默认挂起红线包且支持干净开发 home 直接 `--drive --isolated`。
2. **可复用 5 命令 `/slash` 走查单**：共享步骤住 [probe-kit.mjs](../../../tools/lib/probe/probe-kit.mjs)（`SLASH_COMMAND_CHECKLIST_STEPS`），由 [probe-steps.mjs](../../../probes/lib/probe-steps.mjs) 与 [ui-scene.entry.mjs](../../../checks/lanes/ui-scene.entry.mjs)（`--slash-check`）复用；走查前先选定种子 `REQ-001` 会话、输入后先按 `Escape` 再 `Enter`，且每条 `waitText` 只断言输出独有哨兵，杜绝命令输入框自回显假绿。
3. **有界扫描上限与全量 CLI `--help` 守卫**：[ask-latency-probe.mjs](../../../probes/analyze/ask-latency-probe.mjs) 默认按 `DEFAULT_MAX_LOGS` 有界抽样并支持 `--limit`；全量 `probes/` 与 `tools/dev/` 脚本补齐无副作用 `--help`，由 [cli-entry-smoke.test.mjs](../../../tests/checks/cli-entry-smoke.test.mjs) 动态枚举并实跑子进程校验；`window --help` 必须先于 home 校验返回（ambient `DSH_HOME` 也不得影响），回归理由 = [dev CLI help is observation](../process/2026-12-05-dev-cli-help-is-observation.md)。

## 备选方案

1. **新增独立脏环境探针与斜杠走查探针脚本**：被否。违反 `policy.md §P2` 探针数量封顶，且与 `explore-evidence-probe.mjs` / `ui-scene.entry.mjs` 存在大量会话驱动与浏览器装配重复。
2. **让 `DEFAULT_UX_REDLINES` 仅作为可选 CLI flag 手动传入**：被否。可选红线在日常排障中极易被遗忘，无法挡住越界读、审批弹窗与重试死循环成为默认回归。
3. **在 `/slash` 走查中直接断言中文标题或命令自身文本**：被否。切语后易脆，且输入框回显会让未执行成功的命令误绿。

## 后果

- **买到**：越界读（含 `../`）、审批弹出、工具超时、重试死循环、空记录假绿、斜杠自回显假绿、无界会话解压与 CLI 顶层崩溃全部有默认防线与 keyless 子进程守卫。
- **付出**：后续向 `probes/` 或 `tools/dev/` 新增任何 CLI 入口都必须提供无副作用 `--help` 并在顶层可安全导入，否则 [cli-entry-smoke.test.mjs](../../../tests/checks/cli-entry-smoke.test.mjs) 立即报红。
- **显式未覆盖缺口**：真实 Chromium 驱动的 `--slash-check` / `--audit-layout` 与真实 LLM 在脏环境下的自主决策仍需按需在具备浏览器/API Key 的本机实跑。

## 验证

- 默认红线与越界相对路径/空记录 fail-closed：[session-evidence.spec.ts](../../../tests/session/session-evidence.spec.ts)（放入 `../neighbor` 成功读或空 `records` 触发红灯）。
- 斜杠走查单非自回显与种子会话选中：[probe-steps.spec.ts](../../../tests/session/probe-steps.spec.ts)（任一步骤 `waitText` 命中 `typeText` 或缺 `REQ-001` 选定即红）。
- 全量 CLI `--help` 与 `--limit` 有界截断：[cli-entry-smoke.test.mjs](../../../tests/checks/cli-entry-smoke.test.mjs)（新增脚本忽略 `--help`、顶层语法错或 `ask-latency-probe --limit` 失效即红）。
