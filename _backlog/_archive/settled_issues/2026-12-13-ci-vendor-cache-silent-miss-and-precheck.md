---
status: 已结
opened: 2026-12-13
---

# 治理：CI vendor 产物缓存因符号链接循环 ENAMETOOLONG 静默零命中，且 --check 漏检 native 与全量导出

> 立卡：2026-12-13 ｜ 结案：2026-12-13 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审 c43579af-44bb-4781-b048-bb253f47cd0a）— blocker=0
>
> **结论/去向**：note — [关闭成本、CI 缓存与并行 Flake 治理 Note](../../../notes/implemented/process/2026-12-13-closing-cost-ci-cache-and-flake-governance.md)

**问题与期望结果：** 排查兄弟仓（`ai_dsh_bsimulation`）关于 CI 前导去重与产物前置自检的问题后，实查本仓近三次 GitHub Actions 日志与远端缓存表发现：S4 上线的 `vendor-full` 与 `vendor-types` 缓存在保存阶段全部因 `ENAMETOOLONG` 静默失败、**命中率实测 0%**；同时 `tools/dev/setup.ts` 的 `--check` 仅抽查 12 条硬编码哨兵，对 native 包及 389+ workspace 包的导出完整度零覆盖，且 `.github/workflows/ci.yml` 的 `docs_only` 路径集过窄导致 17.3% 非代码提交仍触发全量 macOS 构建。期望结果：修通 vendor 产物缓存保存/命中使 `ci.yml` 与 `fresh-clone.yml` 真正复用缓存；让 `--check` 在缓存命中后 fail-closed 覆盖全部 vendored workspace 导出与平台二进制；收窄 CI `docs_only` 漏网并统一覆及 `.github/workflows/drift-eval.yml`。

**当前情况：** 以下全部事实由 2026-12-13 本机命令与 `gh run view` / `gh cache list` 实测取得：

1. **GitHub Actions 缓存表里 `vendor-full` 与 `vendor-types` 数量为 0（静默零命中）**：
   - `gh cache list --limit 20` 仅存 2 条 `actions/setup-node` 的 pnpm cache（`node-cache-macOS...` 685.79 MiB 与 `node-cache-Linux...` 654.15 MiB），**没有任何** `vendor-full-*` 或 `vendor-types-*` 条目。
   - Run `49073010480`（`ci`，commit `fa3f3a52`）冷构建后在 `Post Run actions/cache@v4`（耗时 60s）打印：`[warning]ENAMETOOLONG: name too long, stat '<workspace>/vendor/dsh/apps/cli/node_modules/@deepseek-ai/dsh-acp/node_modules/.../@deepseek-ai/cosmokit'`；步骤仍标 `success`，但缓存未保存。
   - 紧随其后的 Run `49074692187`（`ci`，commit `d1cf12c0`，同 pin `9c2670d3bc` 且未改 `tools/dev/setup.ts`）再次 `Cache not found for input keys: vendor-full-macOS-ARM64-...`，被迫重跑 3m56s 全构建后在 `Post Run actions/cache@v4`（40s）再次 `ENAMETOOLONG` 失败。
   - `fresh-clone.yml` Run `49074160545`（`install-channel` job）的 `vendor-types-*` 同样命中失败并在 `Post Run actions/cache@v4`（69s）报同一 `ENAMETOOLONG` 警告。
   - 根因：`.github/workflows/ci.yml`（L100–110）与 `.github/workflows/fresh-clone.yml`（L106–112）使用了递归通配 `vendor/dsh/packages/**/lib`、`vendor/dsh/apps/**/lib`、`vendor/dsh/**/*.tsbuildinfo`、`vendor/dsh/native/system/packages/**/lib`、`vendor/dsh/native/system/packages/**/bin` 配 `!vendor/dsh/**/node_modules/**`。`@actions/glob` 在应用否定前先沿 pnpm workspace 嵌套符号链接深入递归直至超过路径长度上限。
   - 盘面实测：`vendor/dsh` 全部构建产物均落在固定层级——`vendor/*/lib`、`packages/*/*/lib`（depth 5 共 397 处）、`apps/*/lib`（5 处）、`native/system/packages/*/lib`（depth 6 唯一 1 处：`entry`）、`native/system/packages/*/bin`、`apps/web/dist`、`.dsh-build` 及根级 `tsconfig.host.tsbuildinfo`（各子包 `.tsbuildinfo` 均在各自构建目录内），无需任何 `**`。

2. **缓存 key 漏输入且遗漏第二消费者工作流**：
   - `.github/workflows/ci.yml`（L99）`vendor-full` 的 key 未包含 Node 主版本（影响 native `.node` C++ ABI）；
   - `.github/workflows/fresh-clone.yml`（L105）`vendor-types` 的 key 未包含 `tools/dev/setup.ts` 与 Node 主版本；
   - `.github/workflows/drift-eval.yml`（L50–86）仍为全深 `submodules: recursive` 且无任何 vendor 缓存，每次触发均重跑全量 `pnpm run setup`（该文件已被归档卡 [ci-preamble-cost-and-path-scope](./2026-12-13-ci-preamble-cost-and-path-scope.md) 列为第二消费者但 S4 未覆盖）。

3. **`tools/dev/setup.ts --check` 存在盲区，缓存修通后将暴露同类缺件假绿**：
   - `tools/dev/setup.ts`（L48–61）`required` 数组仅手写 12 条哨兵（涉及 `vendor/dsh` 构建产物的仅 4 条：`typert.remote-client.d.ts`、`cli/lib/bin.js`、`plugin-market-index/lib/index.js`、`apps/web/dist/index.html`）。
   - **完全未校验** `native/system`（既无 `native/system/packages/entry/lib/flock.js` 等子路径导出，也无按 `os`/`cpu` 过滤的平台 `.node` 二进制），亦未遍历 `vendor/dsh` 下 389 个 workspace 包 `package.json` 声明的 `main` / `exports` / `bin` 入口。一旦上述缓存保存生效，若 cache glob 漏掉任一子路径或平台包，`--check` 会放行并在后续测试/挂载阶段伪装成覆盖率或运行时报错。

4. **`.github/workflows/ci.yml` `docs_only` 路径集过窄，52/300 非代码提交漏跑全量构建**：
   - 基于最近 300 次提交实测：`pre-push` `docsOnly` 命中 93/300（31.0%），而 `ci.yml`（L48）因直接复用专供 `release --stamp` 的 `tools/lib/release/docs-only.ts`（`DOCS_ONLY_PATTERNS` 仅认 `docs/`、`notes/`、`_backlog/`、`README.md`、`AGENTS.md`、`CLAUDE.md`），命中率仅 41/300（13.7%）。
   - 漏网 52 次提交（17.3%）的典型来源包括 `.agents/skills/**`（16 次）、`CHANGELOG.md`（3 次）、生成索引/非包源说明等。例如 S5 收口提交 `d1cf12c0` 仅改 2 行 `.agents/skills/close-out-definition/SKILL.md` 与文档/归档卡，即因未命中 `docs_only` 而跑完 11 分钟全量冷构建 + 全量 `coverage:ratchet`。
   - 另：`ci.yml`（L84）将 `pnpm -C vendor/dsh install --frozen-lockfile --ignore-scripts` 放在 `docs_only` 快速路径之前（仅用于 `verify` 的 `js-yaml`/`mdast` 锚解析，Run `49074692187` 实测耗时 43s）。

**未决问题：**
1. `tools/dev/setup.ts --check` 的升级口径：改为自动遍历 `vendor/dsh` 全部 workspace 包（含 `packages` / `apps` / `vendor` / `native` 四个根，校验非通配符 `main`/`exports`/`bin` 且按 `os`/`cpu` 过滤平台包）还是仅扩充手写哨兵？
2. `ci.yml` 的 `docs_only` 快速路径：是否与 `release --stamp` 的 `DOCS_ONLY_PATTERNS` 解耦，另建 CI 专用纯非代码集（纳入 `.agents/skills/**`、`CHANGELOG.md`、各子目录说明文档），并评估 `pnpm -C vendor/dsh install` 在 `docs_only` 分支下能否延后或由根目录 `ui-primitives` 解析（需同步验证 `verifyPreflightProblems` 合同）？
3. `.github/workflows/drift-eval.yml` 是否同批迁至浅拉 submodule + `vendor-full` 缓存 + `--check` 预检？
4. 是否在工作流合同测试中增加静态守卫：禁止 `vendor/dsh` 缓存 path 出现 `**` 递归通配并锁死缓存 key 必含项（pin SHA、OS、Arch、Node 主版本、`setup.ts`、lockfile）？

**下一步：** 合入 Slice 1（`vendor-full-v2` / `vendor-types-v2`、`setup.ts --check` 全工作区预检、`CI_DOCS_ONLY_PATTERNS` 与 `drift-eval.yml` 对齐）并推送验证远端 `ci.yml` 成功保存缓存且零 `ENAMETOOLONG`。

## 验收标准

- `.github/workflows/{ci,fresh-clone,drift-eval}.yml` 全部分离固定深度 cache glob（零 `**`）、使用带 OS/Arch/Node24/`vendor-pin`/`tools/dev/setup.ts`/`vendor/dsh/pnpm-lock.yaml` 的 v2 key 且不设模糊 `restore-keys`；`setup-macos` 保持纯冷无缓存基准；
- `pnpm exec tsx tools/dev/setup.ts --check` 遍历 `vendor/dsh/{packages,apps,vendor,native}` 全部 workspace `package.json`（按 `os`/`cpu` 过滤平台包并验 `prebuilds.json` `.node` 二进制），缺任一目标或空扫一律 fail-closed exit 1；
- `CI_DOCS_ONLY_PATTERNS` 与 `release --stamp` `DOCS_ONLY_PATTERNS` 分轨不破坏发布合同，且 `ci.yml` `Fast docs-only lane` 同步运行 `pnpm verify`、`pnpm test:checks` 与 `npx vitest run tests/repo/budget/bug-coverage.spec.ts tests/repo/budget/test-census.spec.ts`；
- 推送后远端 GitHub Actions `ci.yml` 零 `ENAMETOOLONG` 告警并在 `gh cache list` 真实落盘 `vendor-full-v2-*`。

## 落地证据

- Slice 1 已落地：[vendor-artifacts.ts](../../../tools/lib/release/vendor-artifacts.ts)、[setup.ts](../../../tools/dev/setup.ts)、[docs-only.ts](../../../tools/lib/release/docs-only.ts)、[ci.yml](../../../.github/workflows/ci.yml)、[fresh-clone.yml](../../../.github/workflows/fresh-clone.yml)、[drift-eval.yml](../../../.github/workflows/drift-eval.yml)、[asset-lanes.ts](../../../tools/lib/core/asset-lanes.ts)；
- 测试资产：[vendor-artifacts.spec.ts](../../../tests/tools/vendor-artifacts.spec.ts)、[ci-cache-hygiene.spec.ts](../../../tests/repo/release/ci-cache-hygiene.spec.ts)、[docs-only.spec.ts](../../../tests/repo/release/docs-only.spec.ts)、[cli-entry-smoke.test.ts](../../../tests/checks/cli-entry-smoke.test.ts)（真子进程 `--check` 缺导出/缺 `.node` 造红→还原绿）；
- 本机实证：`pnpm exec tsx tools/dev/setup.ts --check`（394 包 / 2,610 项产物全通）、scoped coverage（`vendor-artifacts.ts` 98.16%/93.06%，`docs-only.ts` 97.14%/90.9%）、`pnpm typecheck`、`pnpm lint`、`pnpm dup`、`pnpm verify`（72/72）、`pnpm test:checks`（22/22）与 `Fast docs-only lane` 子集（25/25）全绿；
- 远端 CI 实证（`7f67eec9`）：`ci.yml` Run `49079124508` 全绿，零 `ENAMETOOLONG` 告警，成功保存 `vendor-full-v2-macOS-ARM64-node24-...` 缓存（`42.00 MiB`，ID `12042340864`）；后续 S2 Run `49081018356` 8s 命中还原同一缓存并直接通过 `--check`（18s 完成）。

## 范围与排除项

- **纳入**：`.github/workflows/ci.yml`、`.github/workflows/fresh-clone.yml`、`.github/workflows/drift-eval.yml`、`tools/dev/setup.ts`、`ci.yml` 的 `docs_only` 路径判定逻辑及对应 `tests/` 工作流/precheck 回归测试。
- **排除**：**绝不改动 `vendor/dsh/` 一字节**；`tools/lib/release/docs-only.ts` 对 `release --stamp` 的发布语义保持不变（不把 `.agents/skills/**` 等误标为可免重切发布包的 `release` 文档，避免打破 [release.md](../../../docs/contracts/release.md) 边界）；`fresh-clone.yml` 的 `setup-macos` 保留每周无构建产物缓存的纯冷构建证明。

## 已知与未决

- 历史 ADR 与否决边界核对（已实跑 `pnpm notes:for` 并核查活跃 `notes/` 与 `notes/rejected/`）：
  - [repo-closed 门禁与 CI 治理 Note](../../../notes/implemented/process/2026-12-13-repo-closed-gates-and-ci-hygiene.md)（S4 刚落地 `vendor-full` / `vendor-types` 缓存与 `--check-types`、macOS-only 单作业收敛；未记录 `ENAMETOOLONG` 失效事实与 `native/` 导出盲区）；
  - [CI 新鲜树前提 Note](../../../notes/implemented/process/2026-11-17-ci-fresh-tree-vendor-install-and-heap.md)（规定 `vendor install` 与 `NODE_OPTIONS` 6GB 堆）；
  - [DSH 0.2.2 Slice 1 Note](../../../notes/implemented/process/2026-12-06-dsh-022-slice1-toolchain-and-baseline.md)（`setup.ts` 构建委托上游）；
  - `notes/rejected/`（5 篇全扫）：无冲突，不违反 `vendor/dsh/` 只读铁律、不新增集中式索引、不放松 `MAX_GATES = 72`。
- `ci.yml`（L84）在 `docs_only` 下若跳过 `pnpm -C vendor/dsh install`，`checks/run-gates.ts` 的 `verifyPreflightProblems` 依赖 `vendor/dsh/package.json` 或 `ui-primitives/package.json` 的 `js-yaml`/`mdast` 解析；需实测干净工作树只跑根 `pnpm install` 时 `js-yaml` 是否也可通过根依赖解析，否则保留该 43s 步骤并在卡片中定案。

## 方案与取舍

- **固定深度白名单 glob 替代 `**`**：用 `vendor/dsh/vendor/*/lib`、`vendor/dsh/packages/*/*/lib`、`vendor/dsh/apps/*/lib`、`vendor/dsh/native/system/packages/*/lib`、`vendor/dsh/native/system/packages/*/bin`、`apps/web/dist`、`.dsh-build`、根 `tsconfig.host.tsbuildinfo` 与顶层 `lib`（若存在）替代 `**`，从根源消除 `@actions/glob` 对符号链接农场的递归遍历。
- **宁可在 `setup.ts --check` 全量扫描 workspace 导出，不继续堆砌手工哨兵**：每次上游加包或改子路径导出，手工列表都会重新漂移；自动化遍历 `packages`/`apps`/`vendor`/`native` 的 `package.json` 并将平台包按 `os`/`cpu` 过滤是一劳永逸的同构防线。
- **工作流 `docs_only` 与 `release --stamp` 分轨判定**：共享 `parseNameStatusZ` 与 `docsOnlyChangeProblem` 纯函数（参数化 `patterns`），CI 使用「不碰源码/构建/工作流/测试配置」的更宽集，`release --stamp` 维持严口径。

## 事实与读者

- 事实（本轮只读实测）：`gh cache list` 输出、`gh run view`（`49073010480` / `49074692187` / `49074160545`）日志、近 300 次提交统计、`vendor/dsh` 构建产物深度分布。
- 唯一入口：本卡（`.github/workflows/ci.yml`、`tools/dev/setup.ts` 的待推敲问题）。
- 读载体 / 写载体：读 = GitHub Actions workflow 与日志、`tools/dev/setup.ts`、`tools/lib/release/docs-only.ts`；写 = 本轮无代码写入。
- 环境坏法：缓存条目在 `Post Run` 阶段静默写盘失败（`ENAMETOOLONG` 但 job 绿），且跨 Node 主版本或缺失 native 子路径时缺显式自检阻断。

## 关闭条件

- 确定未决问题 1–4 的采纳口径（`setup.ts --check` 遍历范围、CI `docs_only` 路径集、是否连带修复 `drift-eval.yml`、是否补充工作流静态守卫）；
- 决定做 → 写明可执行 `## 验收标准` 与 `去向`（`rfc` / `note` / `implementation`）并翻 `待落地`；决定不做/延后 → 写清理由并归档。

## 抽象度

- 换公司要改吗？→ 不会：CI 缓存与产物自检只依赖 `vendor/dsh` 构建布局。
- 换产品类型要改吗？→ 不会：同上。
- 换做法要改吗？→ 会：若上游 `vendor/dsh` 调整包目录深度，固定深度 glob 须同步更新（自动遍历 `--check` 可当场抓出漂移）。
- 只有机制本身变才改吗？→ 是。
- 第二消费者：`.github/workflows/fresh-clone.yml` 与 `.github/workflows/drift-eval.yml` 共用同一套 `vendor/dsh` 安装、缓存与预检机制。
- 搬家成本：低——集中于 `.github/workflows/*.yml` 与 `tools/dev/setup.ts`。
