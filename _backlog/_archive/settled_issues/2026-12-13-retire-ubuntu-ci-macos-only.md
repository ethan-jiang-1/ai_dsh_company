---
status: 已结
opened: 2026-12-13
---

# 推敲：正式摘除 Ubuntu CI，收敛至 macOS-only 单一认证平台

> 立卡：2026-12-13 ｜ 结案：2026-12-13 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审 `72542051-bb57-44e5-824f-755e677dd261`）— blocker=0
>
> **结论/去向**：note — [repo-closed 门禁与 CI 治理 Note](../../../notes/implemented/process/2026-12-13-repo-closed-gates-and-ci-hygiene.md)

**问题与期望结果：** 当前全量构建与运行认证原本只在 macOS（`vendor/dsh` 原生插件与全量 `setup` 在 Linux 受 `musl-gcc`/vendor 双锁/全 host OOM 限制）。继续保留 Ubuntu CI（`ci.yml` 的 `verify-and-typecheck`、`fresh-clone.yml` 的 `install-verify (ubuntu-latest)` 与 `install-channel`）会在同一轮里付出双重 checkout/install/类型预编译成本，并反复暴露仅在无 `zsh`/无 Seatbelt/`--types` 局部构建产物上的非目标平台故障。2026-12-13 用户明确授权：全线摘除 Ubuntu CI，将 `ci.yml` 与 `fresh-clone.yml` 收敛到 `macos-latest` 单一认证平台，同时保留纯静态 `tracked-portability` 门禁守护文本 LF/相对路径/大小写与 POSIX 脚本习惯。

**拟定方案：**

1. `.github/workflows/ci.yml` 合并为单一 `ci-macos`（`runs-on: macos-latest`）作业：统一做单次 checkout、`--depth 1` 子模块初始化、`pnpm install`、`--name-status -z -M` `docs_only`/`run_mount` 判别、文档快速通道或 `vendor-full` 产物缓存+`--check` 回退全链路与真浏览器挂载。
2. `.github/workflows/fresh-clone.yml` 全线移除 `ubuntu-latest`（`install-verify`、`setup-macos`、`install-channel` 均使用 `macos-latest`；`setup-macos` 保留无构建产物缓存的每周纯冷构建证明）。
3. 同步更新 [`AGENTS.md`](../../../AGENTS.md)、[`docs/contracts/repo-hygiene.md`](../../../docs/contracts/repo-hygiene.md)、[`docs/contracts/release.md`](../../../docs/contracts/release.md) 与 [`docs/guides/bootstrap.md`](../../../docs/guides/bootstrap.md) 为 macOS-only CI 口径；保留 [`checks/gates/tracked-portability.ts`](../../../checks/gates/tracked-portability.ts) 静态防漂移门禁。
4. 在毕业 Note 中登记 Linux CI 重启条件（仅当上游 `vendor/dsh` 官方正式支持无双锁的 Linux 全量构建与原生运行环境，且本仓明确将 Linux 纳入发行运行目标时重启）。

## 落地证据

- S4 提交 `df238fd1`：`.github/` 零 `ubuntu-latest`（`ci.yml` 单作业 `ci-macos`、`fresh-clone.yml` 全线 `macos-latest`），同步更新 `AGENTS.md`/`repo-hygiene.md`/`release.md`/`bootstrap.md` 并保持 `tracked-portability` 绿色。
- 远端 `ci.yml` Run `49073010480` 已 `conclusion: success`，`fresh-clone.yml` Run `49074160545` `install-verify` 已 `success`；毕业 Note `## 后果` 已登记 Linux CI 重启条件；独立只读盲审 `72542051-bb57-44e5-824f-755e677dd261` VERDICT: APPROVE（blocker=0）。

## 验收标准

- `rg -n "ubuntu-latest" .github/` 零命中（`ci.yml` 收敛为单一 `ci-macos` 作业；`fresh-clone.yml` 全部作业运行于 `macos-latest`）。
- `pnpm verify --only tracked-portability` 保持绿色（行尾/本机绝对路径/大小写冲突/macOS 专属命令静态门禁不摘除）。
- `pnpm verify --only doc-budget` 通过（`AGENTS.md`、`docs/contracts/repo-hygiene.md`、`docs/contracts/release.md` 与 `docs/guides/bootstrap.md` 同步改为 macOS-only CI 口径）。
- 远程 `ci.yml`（`ci-macos`）与手动触发 `fresh-clone.yml`（全 `macos-latest`）实际跑绿；毕业 Note 登记 Linux CI 重启条件。
