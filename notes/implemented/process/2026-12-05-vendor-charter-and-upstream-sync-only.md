# Agent Note: vendor/dsh P0 绝对铁律与唯一上游同步通道内化

Status: implemented

> Owns: `docs/policy.md#p0-绝对铁律严禁改动-vendordsh`
> Pin: `checks/gates/vendor-pin.mjs`
> Supersedes: 无

## 问题

此前本仓虽然已在 `vendor-pin`/`vendor-clean` 门禁、[`.githooks/pre-commit`](../../../.githooks/pre-commit) 与 [`docs/contracts/release.md`](../../../docs/contracts/release.md) 中禁止改动 `vendor/dsh/` 并规定升 pin 为用户策动制，但在日常开发入口与机械防线上仍有四处缺口：
1. 「**只能由人类下达确定性、显性化指令触发，且唯一调整手段是经 `tools/repo/sync-dsh.mjs` 与上游 RC/正式版 tag 同步**」这一半铁律只写在 `release.md §升 pin 程序`，未直接钉死在仓根 [`AGENTS.md`](../../../AGENTS.md) 与最高政策 [`docs/policy.md`](../../../docs/policy.md) §P0，部分包级规范与完成定义 skill 也未显式提醒；
2. `.githooks/pre-commit` 在收到 `DSH_ALLOW_VENDOR_PIN_BUMP=1` 时直接放行暂存区 `vendor/dsh` 改动，未校验暂存 `pin.mjs`/`AGENTS.md`/`compat-tags.json` 是否与暂存 gitlink SHA 对齐及是否符合 RC/正式版渠道；
3. [`tools/repo/sync-dsh.mjs`](../../../tools/repo/sync-dsh.mjs) 只校验通用 tag 字符集，未在代码层硬拒绝 `alpha`/`beta` 或非 `dsh-v*` 标签；
4. [`checks/gates/vendor-pin.mjs`](../../../checks/gates/vendor-pin.mjs) 只检查 `vendor/dsh` HEAD 与工作树干净度，不守卫 `.githooks/pre-commit` 存在性/可执行位与各入口的 P0 宪章指针，且 `tests/` 下缺少对 `.githooks/pre-commit` 与 `vendor-charter` 的回归测试。

## 决定

1. **宪章与多入口同源写死**：升级 [`docs/policy.md`](../../../docs/policy.md) §P0 与仓根 [`AGENTS.md`](../../../AGENTS.md)，并在 [`docs/contracts/release.md`](../../../docs/contracts/release.md)、[`docs/guides/dev-loop.md`](../../../docs/guides/dev-loop.md)、[`packages/company-pack/AGENTS.md`](../../../packages/company-pack/AGENTS.md)、[`checks/AGENTS.md`](../../../checks/AGENTS.md) 以及 `.agents/skills/` 相关完成定义中统一声明：`vendor/dsh/` 受控内容绝对零字节只读，任何调整只能经人类确定性显性要求触发且唯一手段为经 `sync-dsh.mjs` 与上游同步。
2. **收紧 `.githooks/pre-commit` 与 `sync-dsh.mjs`**：`.githooks/pre-commit` 新增对 `.gitmodules` 篡改的拦截，修复 `git commit` 注入 `GIT_INDEX_FILE=.git/index` 导致子模块 `git -C vendor/dsh status --porcelain` 静默报错被吞的隐藏盲区（改为清环境 + fail-closed），且在 `DSH_ALLOW_VENDOR_PIN_BUMP=1` 时仍强校验暂存区 `vendor/dsh` gitlink SHA 与 index 内 `tools/lib/core/pin.mjs`、`AGENTS.md`、`tools/lib/core/compat-tags.json` 四处对齐及 RC/正式版渠道格式；`sync-dsh.mjs` 用 `PIN_CHANNEL_PATTERN` 在入口硬拒非 RC/正式版 tag。
3. **并入 `vendor-charter` 守卫进既有 `vendor-pin.mjs`（零新增 gate 文件）**：在 [`checks/gates/vendor-pin.mjs`](../../../checks/gates/vendor-pin.mjs) 新增 `vendorCharterProblems`，守卫 `.githooks/pre-commit` 存在性/可执行权限/核心守卫条款、`docs/policy.md` §P0、`tools/repo/sync-dsh.mjs` 渠道与人审校验，以及各核心入口的 `vendor/dsh` 铁律与 `policy §P0` 链接；并在 [`tests/repo/release/hooks-wiring.spec.ts`](../../../tests/repo/release/hooks-wiring.spec.ts)、[`tests/checks/gates-negative.test.mjs`](../../../tests/checks/gates-negative.test.mjs) 与 [`tests/checks/gate-mutation.test.mjs`](../../../tests/checks/gate-mutation.test.mjs) 补齐正负与变异用例。

## 备选方案

- **只更新文档文案，不改 `pre-commit` 和门禁**：纯散文无法阻止后续维护者意外删掉 P0 入口链，也防不住只传环境变量绕过 `pre-commit` 的误操作，故同 diff 补齐机械守卫。
- **新建独立门禁文件检查 vendor 宪章**：`checks/gates/` 受 `policy §P2` 总量封顶（`MAX_GATES`）约束，且 `vendor-pin.mjs` 已经是 `vendor/dsh` 唯一门禁 owner，并入既有门禁避免规则碎片化。
- **在 `vendor-pin.mjs` 中调用 `git fetch` 联网验证 `expectedSha` 属于上游 tag**：会让离线 `pnpm verify` 与沙箱内门禁产生网络依赖并触碰只读/网络边界，因此只做本地仓库/索引/文本的确定性校验。

## 后果

- **买到的保证**：`vendor/dsh` 零改动与「人类显性指令 + 上游同步唯一手段」进入仓根与多面入口，删掉任一入口链接、`pre-commit` 失去可执行位或仅凭环境变量偷改指针都会在门禁或钩子当场红停。
- **付出与未覆盖缺口**：`DSH_ALLOW_VENDOR_PIN_BUMP=1` 仍属于环境变量开关（无法在无网络/无凭证的本地 hook 中证明操作由人类口头发出），且 `vendor-pin` 不联网核验 `expectedSha` 在远端 `origin` 的 tag 归属或 `pin-review-*.json` 存在性——真实上游 tag 归属与人类授权仍依赖 `sync-dsh.mjs` 与代码审查兜底。

## 验证

- 门禁负例、真 `git` 子模块 `pre-commit` 拦截测试与分支变异断言：由 `pnpm test:checks` 跑 [`tests/checks/gates-negative.test.mjs`](../../../tests/checks/gates-negative.test.mjs) 与 [`tests/checks/gate-mutation.test.mjs`](../../../tests/checks/gate-mutation.test.mjs)，覆盖缺失文件不崩溃、删除 P0 条款/入口链接报红、失去可执行位报红、脏 `vendor/dsh` 阻断、无逃生阀阻断、未对齐 `pin.mjs` 阻断、非法 `alpha` 渠道阻断与完整 RC 同步放行。
- 静态接线与门禁全集：由 [`tests/repo/release/hooks-wiring.spec.ts`](../../../tests/repo/release/hooks-wiring.spec.ts) 验证 `.githooks/pre-commit` 权限与拦截条款，并经 `node checks/run-gates.mjs` 真树红→绿反证 `vendor-charter` 报红点名精确位置后还原全绿。
