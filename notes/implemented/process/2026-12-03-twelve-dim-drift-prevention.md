# Agent Note: 防绿转黄红的劳动纪律与机械护栏

Status: implemented

> Owns: `checks/run-gates.ts#verifyPreflightProblems`
> Pin: `tests/checks/gates-negative.test.ts`
> Supersedes: 无
>
> **部分取代**：本决定第 2 项里「`dist-freshness` 在 PASS 行打印滞后警示」的呈现方式已被
> [verify WARN 通道 Note](./2026-12-09-verify-warn-channel.md) 部分取代（2026-12-09：⚠ 移入 `WARN` 行并在
> `verify` 汇总点名、宿主无 `warn` 接口时 fail-closed；仍不硬红，`release --check` 仍是点态权威）。

## 问题

2026-11-30 D77 收口达到全绿口径仅三天，2026-12-03 在日常增量迭代后重新退化出多处红灯与黄色债务（排查见[问题卡](../../../_backlog/_archive/settled_issues/2026-12-03-twelve-dim-green-recovery-and-drift-guard.md)）：
全量 `pnpm test` 因 `repo-markdown` 重复解析 `mdast` 与客户端重型 spec 测试期内动态 `import` / 多次微任务刷新而并发超时；
`packages/company-pack/src/` 改动后 `_dist` 未同步重打，而 `dist-freshness` 门禁只核 `_dist` 内部 SHA 对齐导致 `pnpm verify` 仍报 PASS、直到 `pnpm release --check` 才红；
`notes:audit` 积累了带 `## 验证` 收据的存量 Note、零入链 Note 与 208KB 的 `_backlog/bugs/README.md` 历史流水；`R4` `silentCatch` 棘轮长期停在较高封顶只堵不降；
冷启动缺 `vendor/dsh` 解析依赖时 `checks/run-gates.ts` 直接抛出裸 `MODULE_NOT_FOUND`。

## 决定

1. **防全量并发退化**：在 [`tools/lib/core/repo-markdown.ts`](../../../tools/lib/core/repo-markdown.ts) 对 `parseStructuralView` 增加有界只读缓存（不保留 AST），避免 `notes:audit` 等批量审计重复解析同一文件；在测试纪律与重型 client spec 消除测试期内动态 `import()` 与冗余多次渲染 `act()`；撤掉 [`tests/README.md`](../../../tests/README.md) 中易腐的手工秒数快照，改为并发稳定性预算口径。
2. **防局部绿灯掩盖过期产物**：[`checks/gates/dist-freshness.ts`](../../../checks/gates/dist-freshness.ts) 在 `_dist/release-manifest.json` 存在且内部 SHA 一致时，对比当前 `sourceFingerprint` 并在落后时直接在 PASS 行打印明确过期警示；[`checks/run-gates.ts`](../../../checks/run-gates.ts) 在动态装配门禁前先执行 `verifyPreflightProblems`，缺失 `vendor/dsh` 或解析器依赖时立即给出可执行引导；[`tools/repo/sync-dsh.ts`](../../../tools/repo/sync-dsh.ts) 同步输出 `tsdown.client.ts` 与 `snapshots/` 对齐复核提示。
3. **清零存量历史免检切片并压降静态债务**：清洗全部 `implemented` Note 的 `## 验证` 节使之仅保留可复核指针，随后在 [`checks/gates/notes-format.ts`](../../../checks/gates/notes-format.ts) 退去 `## 验证` 收据的 `FORMAT_ADOPTED` 日期切片豁免（全量强制）；归档 `_backlog/bugs/README.md` 已结批次历史至 `_backlog/_archive/fixed_bugs/README.md`；逐一审计 `packages/company-pack/src/` 空 catch 并标注 `intentional-fallback:`，将 [`checks/lib/company-static-audit.ts`](../../../checks/lib/company-static-audit.ts) 的 `R4_RATCHET_CAPS.silentCatch` 下压至 `0`；同步精简 `AGENTS.md` 与 `packages/company-pack/AGENTS.md` 重复规则并收紧 [`checks/gates/doc-budget.ts`](../../../checks/gates/doc-budget.ts) 字节上限。

## 备选方案

- **仅修红灯用例不加机械防线（靠口头提醒记住收口命令）**：过往记录已证明纯口头纪律会在数日内因增量 `pre-push` 绕行、存量豁免口子与静态棘轮高上限而重新滑回黄红态，因此必须用退豁免、压零棘轮与明示指纹滞后取代人脑记忆。
- **让 `dist-freshness` 在日常研发期对 `sourceFingerprint` 落后直接判红**：会在每次先提交源码 WIP 时阻断 `pnpm verify` 与 `pre-push`（且 `_dist/` 本身 gitignored、CI 无 `_dist`）；改为 PASS 行显式警告滞后 + 收口强制走 `pnpm release --check`，兼顾日常迭代与发版闸门。
- **在测试文件里靠调大超时时间掩盖并发超时**：违反 [tests/README.md](../../../tests/README.md) 的掩盖黑名单且会持续拖慢本地反馈，故改从 AST 解析缓存、静态导入与单轮微任务汇合根治。

## 后果

- **买到的保证**：`pnpm notes:audit` 全量收据与孤儿清零且 `notes-format` 永久封堵 `## 验证` 收据回流；`R4` 未标注空 catch 基线锁为 `0`；冷启动缺依赖报错可执行；`dist-freshness` 不再静默放行滞后源码指纹而不提示；`AGENTS.md` 入口链与 `_backlog/bugs/README.md` 保持精简可读；后续的债务天花板与配置指纹机械面见 [债务天花板与入口指纹](2026-12-09-quality-gate-debt-ceiling-and-fingerprint.md)。
- **付出与未覆盖缺口**：仍保留 `R4` `failOpenUndefined` 基线棘轮（存量布尔判空保护未逐条重构，但上限锁死只降不升）；`packages/company-pack/src/host/prompt/handbook.ts` 首行绝对路径 `contentDir` 为保护既有回放夹具锚点而保留现状（单次安装内跨轮次仍复用 KV 前缀缓存）；真模型 LLM 端到端链路在本收口不自动触发，依赖部署后人工按需验证。

## 验证

- 冷启动与过期产物负例：`pnpm test:checks` 执行 `tests/checks/gates-negative.test.ts` 与 `tests/checks/notes-format.test.ts`，缺 `vendor/dsh` / 缺解析依赖 / 过期 `sourceFingerprint` 警告 / 旧日期 `implemented` Note 插入 `## 验证` 收据均各自准确判红或标示；`tsx checks/gates/notes-format.ts` 对真树历史 Note 插入收据时明确报 `收据不是指针` 失败。
- 全量门禁与无退化回归：`pnpm verify`（含 `gate-wiring`、`doc-budget`、`notes-format`、`dist-freshness`）与 `pnpm notes:audit --strict`、`pnpm lint`（含 `company-static-audit --strict` 校验 `silentCatch` 上限为 `0`）、`pnpm typecheck`、`pnpm dup`、`pnpm test`、`pnpm coverage:ratchet`、`preset.entry.mjs`、`client-load.entry.mjs`、`ui-scene.entry.mjs --isolated --expected`、`pnpm release --verify`、`pnpm release --check --allow-pre-publish-index` 均作为收口门；任一退化即阻断。
