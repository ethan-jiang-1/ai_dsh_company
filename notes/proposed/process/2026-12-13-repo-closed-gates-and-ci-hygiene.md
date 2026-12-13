# Agent Note: 门禁 repo-closed 等价化、浅克隆显性告警与 CI 前导缓存治理

Status: proposed

> 批准：2026-12-13 用户授权（全权拍板并按长程交付切片 S0–S5 自主推进至远端 CI 真绿与归档）

## 问题

本仓在作者暖树上 `pnpm verify` 72/72 全绿，但干净工作树与远端 CI 自 2026-11-27 起连续失败（`ci` 20 次连红且跳过 `macos-test-and-mount`，`fresh-clone` 三任务同红），同时还存在两类工程化隐患：

1. **门禁判定依赖本机 gitignored 残留**：`bare-path`（尾斜杠剥离导致运行态裸词 `runtime` 与构建产物裸目录绕过前缀匹配，且 `vendor/dsh` 双树存在性把盘上 12 个已迁移/未跟踪残留目录当权威）、`retired-path`（按 `existsSync` 删自动退役条目并缺配置面 repo-closed 判定）、`md-links`（`gitIgnoredTargets` 跳过 `vendor/`）与 `layout-block`（裸词 `runtime` 与 gitignored 存在性）未统一采用 repo-closed 判据。
2. **浅克隆静默降级假绿**：`fresh-clone.yml` 使用浅克隆，导致 `retired-path` 静默跳过 git 自动推导面却打印 `PASS`，`fix-evidence` 跳过提交解析但未进入 `verify` 汇总警示，且不增 `EXPECTED_SKIPS` 上限（3/3 满额）。
3. **CI 前导冗余与预检缺失**：单 job 前导耗时占 95% 以上（checkout 全历史 submodule 与 `setup.ts --types`），无失败即拒的 `--check-types` 缓存预检，纯文档变更仍无条件触发 macOS 全量构建与测试，`.github/**` 在 `pre-push` 仍触发全量 `typecheck` 与 `tests/repo`。

上游问题卡：
- [门禁判定依赖本机 gitignored 残留](../../../_backlog/issues/2026-12-13-gates-verdict-depends-on-local-gitignored-residue.md)
- [浅克隆下两道门禁静默丢判定面](../../../_backlog/issues/2026-12-13-shallow-clone-silently-drops-gate-faces.md)
- [CI 前导占 95.6%、无路径过滤](../../../_backlog/issues/2026-12-13-ci-preamble-cost-and-path-scope.md)
- [摘除 Ubuntu CI 收敛 macOS-only](../../../_backlog/issues/2026-12-13-retire-ubuntu-ci-macos-only.md)

## 提案

在严格守住 `vendor/dsh/` 零字节只读、`MAX_GATES = 72`、`EXPECTED_SKIPS_CEILING = 3` 与面库依赖方向（`checks/gates/lib/*` 仅由 `checks/gates/*` 消费）的前提下，分 S1–S5 五个切片落地：

1. **S1（repo-closed 统一原语与四门修复）**：
   - 在 gate-local 共享模块 checks/gates/lib/repo-closed.ts（待 S1 新建）抽共享原语：`matchesPathPrefix`、`ACTIVE_RUNTIME_DIR_PREFIXES`（单源复用 `RUNTIME_TOP_DIRS`）、`isActiveRuntimePath`、`vendorTrackedPaths`（单次 `git -C vendor/dsh ls-tree -r --name-only -z HEAD` 构建 tracked 文件与祖先目录集）、`gitIgnoredRelPaths`、`gitIgnoredTargets`（补齐 `vendor/`）、`worktreeDirSet`。
   - 接入 `bare-path`、`md-links`、`retired-path`、`layout-block` 四道门，修复 `bare-path` 扫描按 `root` 参数计算，并清理暴露出的真实过时活指针（`docs/reference/glossary.md`、`notes/implemented/architecture/2026-11-10-ui-demo-rationale.md`、`notes/implemented/process/2026-12-08-ts-align-post-audit-hygiene-sweep.md` 等，保留 37 处合法运行态槽位文档，零改动 `vendor/dsh/`）。
   - 在 `tests/checks/gates-negative.test.ts` 与 `tests/checks/gate-mutation.test.ts` 补真 git + 真子模块双态等价与分支变异守卫。
2. **S2（浅克隆显性 WARN 与通道等价）**：
   - `retired-path` 与 `fix-evidence` 在浅克隆/无 git 跳过历史面时走既有 `warn()` 通道（`retired-path-shallow`、`fix-evidence-shallow`），宿主未提供 `warn` 时 fail-closed 判红；不触碰 `EXPECTED_SKIPS`。
   - `.github/workflows/fresh-clone.yml` 的 `install-verify` 与 `setup-macos` 改为 `fetch-depth: 0`（主仓全历史 + submodule 浅拉），与 `ci.yml` 72 门覆盖等价。
3. **S3（止血拿第一把远端 CI 真绿）**：推送 S1+S2（含 S3b/S3c Vitest `server.deps.inline` 缓解；并在 S4 补齐 `tests/support/single-react.ts` Node `registerHooks` 彻底消除 `vendor install` 后 CJS `require('react-dom')` 双实例）。
4. **S4（摘除 Ubuntu CI、单一 macOS 作业缓存预检与 pre-push 收窄）**：
   - `tools/dev/setup.ts` 新增 `--check-types` 哨兵预检（命中缓存后必检，失败即回退全量 `--types` 重建）。
   - `ci.yml` 正式摘除 `ubuntu-latest` 作业，收敛为单一 `ci-macos`（`runs-on: macos-latest`）作业：单次 `fetch-depth: 0` checkout + 浅拉 `vendor/dsh`、`pnpm install` 后用 `tools/lib/release/docs-only.ts` 对 `git diff --name-status -z -M` 零盲区判定 `docs_only` 与 `run_mount`；`docs_only` 在同作业免 vendor 编译快跑 `verify` + `test:checks` + 文档/制度单测集，其余提交走 `vendor-full` 缓存（排除 `node_modules`）+ `--step pack` + `--check`（失败自动回退 `pnpm run setup`）并跑全量回归与 `run_mount` 真浏览器；`fresh-clone.yml` 全部 3 个 job 统一运行于 `macos-latest`（`setup-macos` 故意不走构建缓存以保留每周纯冷构建证明，`install-channel` 复用 `vendor-types` 缓存 + `--check-types`）。保留 `tracked-portability` 静态跨平台守卫。
   - `tools/lib/core/asset-lanes.ts` 将 `.github/**` 从根配置宽规则拆出，仅触发 `verify` 与 4 个读工作流的 spec。
5. **S5（盲审、毕业与归档）**：独立只读子代理盲审清零后毕业为 `implemented` Note（挂回 `docs/contracts/repo-hygiene.md`），归档全部 4 张问题卡，并在 `.agents/skills/close-out-definition/SKILL.md` 补收口核对远端 CI 状态提示。

### 事实与载体

- 事实：门禁目标存在性与环境等价判据、CI 缓存预检状态、pre-push 工作流面分派。
- 唯一入口：checks/gates/lib/repo-closed.ts（门禁存在性原语，待 S1 新建）、`tools/dev/setup.ts`（`--check-types`/`--check`）、`tools/lib/core/asset-lanes.ts`（`SURFACE_RULES` / `planPrePush`）、`tests/support/single-react.ts`（Node `module.registerHooks` 单一 React 锚）。
- 读/写载体：读 = `git check-ignore`、`git -C vendor/dsh ls-tree`、`git diff --name-status -z -M`、`tools/lib/core/repository-layout.ts`；写 = 各门禁 `fail`/`warn`、CI 工作流缓存与输出。

## 备选方案

- **保留 `ubuntu-latest` CI 与 `verify-and-typecheck` 双 runner 架构**：`vendor/dsh` 全量构建/原生插件仅认证 macOS，Ubuntu 既无法闭环测试又持续产生非目标平台假设噪声且每轮重复付出 3+ 分钟前导；2026-12-13 用户拍板收敛至单一 `macos-latest` 认证平台，同时保留 `tracked-portability` 静态跨平台守卫（未来若上游支持完整 Linux 闭环再按重启条件恢复）；不继续保留 Ubuntu 作业。
- **在 CI 里预建空 `runtime` 目录并清理 `vendor/dsh/` 磁盘残留**：治标不治本，既掩盖门禁对本地残留的依赖，又把清理动作伸进只读 submodule 树；不采纳。
- **新建第 73 道门禁或扩 `EXPECTED_SKIPS` 接管浅克隆降级**：直接撞破 `MAX_GATES = 72` 与 `EXPECTED_SKIPS_CEILING = 3` 天花板，且浅克隆已有现成 `warn()` 汇总告警通道；不采纳。
- **在 CI 缓存 `vendor/dsh/**/node_modules` 或跨 job 传符号链接产物**：pnpm 符号链接农场跨压缩还原易损坏；改为只缓存构建产物并在还原后强制重跑 `install` + fail-closed 哨兵预检。
- **`ci.yml` 用 `paths` 忽略纯文档提交**：会导致 72 门与文档单测漏跑；改为在单一 `ci-macos` 作业走 `docs_only == 'true'` 快速通道跑完 `verify` / `test:checks` / 文档 spec。

## 验收标准

1. **双态等价与门禁全绿（S1）**：`pnpm verify`、`pnpm test:checks`、`pnpm test`、`pnpm typecheck`、`pnpm lint`、`pnpm dup` 全部通过；在 `git worktree` 拉出的干净工作树与干净 `vendor/dsh` 上实跑 `bare-path`/`retired-path`/`md-links`/`layout-block` 与本地暖树结果逐项一致（0 FAIL）；`tests/checks/gates-negative.test.ts` 与 `tests/checks/gate-mutation.test.ts` 覆盖真 git + 真子模块双态与分支变异；`git -C vendor/dsh status --porcelain` 为空。
2. **浅克隆透明告警与通道等价（S2）**：在 `git clone --depth 1` 浅克隆上 `retired-path` 与 `fix-evidence` 显式发出 `WARN` 并进入 `verify` 汇总行（无 `warn` 通道时 fail-closed 判红）；`fresh-clone.yml` 的 `install-verify` 与 `setup-macos` 均使用 `fetch-depth: 0`。
3. **远端 CI 真绿与冷热缓存实测（S3–S4）**：`ci.yml` 与 `fresh-clone.yml` 无任何 `ubuntu-latest` 作业；`ci.yml` 在 `master` 实跑全绿（含冷缓存首次构建与热缓存命中跳过 `pnpm run setup` 两组对比数据）；`fresh-clone.yml` 手动 dispatch 三 macOS job 全绿且零浅克隆 WARN；`.github/**` 在 `planPrePush` 精准触发 4 条工作流 spec 且不再触发 `typecheck`。
4. **独立盲审与收口（S5）**：独立只读子代理盲审 blocker=0；`pnpm notes:audit --strict` 硬项 0；四张问题卡迁入归档且 `vendor/dsh/` 零改动。

## 风险

- **S3 暴露积压回归**：`macos-test-and-mount` 已自 2026-11-27 起未在 CI 运行，转绿后可能暴露该窗口期攒下的回归；非材料性回归就地修至真绿，材料性回归立即暂停呈报裁决。
- **缓存哨兵校验误放行或过严**：若 `vendor/dsh` 编译产物存在路径硬编码或时间戳失效导致 `--check-types` / `--check` 在缓存命中后失败，回退重跑 `--types` / `pnpm run setup` 兜底（成本仍可接受，不假绿）。
- **`doc-budget` 与 `notes-format` 边界**：更新 `glossary.md`、`repo-hygiene.md` 与毕业 Note 时需守住各自字节预算与 `## 验证` 纯指针无收据约束。
