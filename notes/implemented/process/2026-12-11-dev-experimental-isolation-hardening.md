# Agent Note: 开发态实验包四口动态隔离与观察窗启动签名守卫

Status: implemented

> Owns: `checks/gates/lib/experimental-packages.ts`
> Pin: `tests/checks/gates-negative.test.ts`
> Supersedes: 无

> （2026-12-11）
> 上游卡：[2026-12-11-dev-experimental-isolation-hardening](../../../_backlog/_archive/settled_issues/2026-12-11-dev-experimental-isolation-hardening.md)

## 问题

1. **实验包边界靠手写隐含假定**：`vendor/dsh/packages/experimental/` 内 63 个实验包中有 21 个不含 `experimental` 前缀（如 `dsh-cua`、`dsh-tool-ralph`、`dsh-tool-session-query`）。此前缺少以 `vendor/dsh/packages/experimental/*/package.json` 为唯一事实源的守卫，导致 BUG-430 已摘除的 `@deepseek-ai/dsh-tool-session-query` 长期残留在 `packages/company-pack/package.json` 的 `peerDependencies` 与根 `package.json`；同时 [release.md](../../../docs/contracts/release.md) 签约保留了唯一条件可选实验 peer `@deepseek-ai/dsh-experimental-browser-use-playwright-mcp`（须 `peerDependenciesMeta.optional === true`），既不能一刀切零实验包，也不能突破 `MAX_GATES = 72`。
2. **dev 实例账本双向串用**：[dev-instance.ts](../../../tools/lib/core/dev-instance.ts) 与 [window.ts](../../../tools/dev/window.ts) 不记录启动参数，导致 `--debug`（含 `captureFetch: true` 明文抓包）、`--no-diag`、自定义 `--patch`、`--link`、`--workspace`、`--port` 与普通窗口互相静默复用。

## 决定

1. **动态实验包事实源 + 显式条件白名单 + 四口合入既有门禁**：
   - 在 [experimental-packages.ts](../../../checks/gates/lib/experimental-packages.ts) 动态扫描 `vendor/dsh/packages/experimental/*/package.json`（存在本地 `vendor/dsh/` 时空目录或缺失目录 fail-closed；最小合成测试根缺失 `vendor/dsh/` 时回退扫描仓内真实目录），并声明唯一显式白名单 `ALLOWED_PACK_EXPERIMENTAL_PACKAGES`（当前仅 `@deepseek-ai/dsh-experimental-browser-use-playwright-mcp`）。
   - 不新建 gate（守住 `MAX_GATES = 72`），将四口检查分别合入既有 owner 门禁：[preset-row-deps.ts](../../../checks/gates/preset-row-deps.ts)（`presets/*/agent.cordis.yml` 经 `loadCordisYaml` + `flattenCordisRows` + `cordis.patch.yml` 非 `disabled: true` 行）、[pack-shape.ts](../../../checks/gates/pack-shape.ts)（`dependencies` / `optionalDependencies` / `peerDependencies` / `dsh.client.inject` 与白名单项 `optional: true` 约束）与 [src-layering.ts](../../../checks/gates/src-layering.ts)（复用 `importSpecifiers` 覆盖静态/动态/子路径/`require` 并剥除注释）。
   - 移除 `packages/company-pack/package.json`、`package.json` 与 `pnpm-lock.yaml` 中残留的 `@deepseek-ai/dsh-tool-session-query`。
2. **dev 实例账本启动配置签名与 overlay mtime 校验**：
   - 在 [dev-instance.ts](../../../tools/lib/core/dev-instance.ts) 为 `InstanceRecord` / `instanceReusable` 增加可选 `launchConfig`（`mode`、`debug`、`diag`、物理路径归一化排序后的 `overlays`、`workspace`、`explicitPort`）与 overlay mtime 检查；对缺失签名字段的旧账本保留普通默认启动兼容复用、拒绝非默认参数串用。
   - [window.ts](../../../tools/dev/window.ts) 与 [company.ts](../../../tools/dev/company.ts) 统一写入并传参校验 `expectedLaunchConfig`，不匹配时显式说明原因、停旧释放后重起，同参普通热复用保持不变。

## 备选方案

- **按包名含 `experimental` 前缀静态匹配**：会漏掉 21 个无前缀官方实验包（正是 `dsh-tool-session-query` 残留未被发现的根因），故以 `vendor/dsh/packages/experimental/*/package.json` 为唯一动态事实源。
- **新建第 73 个门禁文件或直接照搬零实验包模板**：前者触犯 `policy §P2` `MAX_GATES = 72` 封顶且与既有三门职责重叠；后者破坏 [release.md](../../../docs/contracts/release.md) 已签约的四角色可选 `playwright-mcp` 能力。
- **仅在 `--debug` 时跳过复用**：无法挡住 `debug → normal`、`diag ↔ no-diag`、`--link ↔ tarball`、`--workspace` 与 overlay 文件修改后继续复用旧实例的反向串用。

## 后果

- **买到**：未来随 `sync-dsh` 升 pin 新增的实验包自动受四口守卫约束；合法条件实验能力不破坏；dev 调试窗与常规窗双向彻底隔离，同参热复用零退化；`vendor/dsh/` 保持零改动。
- **付出**：后续若产品侧要新增随包实验 peer，必须在 `ALLOWED_PACK_EXPERIMENTAL_PACKAGES` 显式登记理由并同步在 `peerDependenciesMeta` 标 `optional: true`；`checks/gates/lib/` 受 `face-boundaries.spec.ts` 约束仅由 `checks/gates/**` 消费。

## 验证

- **四口门禁与空语料负控**：`tests/checks/gates-negative.test.ts` 覆盖 `vendor/dsh/packages/experimental/` 缺失/空目录 fail-closed、非前缀实验包注入四口（`dsh-cua`/`dsh-tool-ralph`/`dsh-tool-session-query`）、`playwright-mcp` 白名单放行与 `optional: false` 拦截（改前实跑 `pack-shape` 对残留 `dsh-tool-session-query` 直接报红）。
- **实例签名与互补集成**：`tests/tools/dev-instance.spec.ts` 与 `tests/checks/dev-instance-and-probe.test.ts` 覆盖双向拒绝矩阵、overlay mtime 过期与 `window --detach --debug` → 普通启动拒复重起；移除 `expectedLaunchConfig` 即红。
- **排障手册与发布文档**：`pnpm verify --only doc-budget --only md-links --only bare-path --only notes-format --only notes-tree --only notes-supersession --only dev-product-parity` 守住字节上限与入链闭合。
