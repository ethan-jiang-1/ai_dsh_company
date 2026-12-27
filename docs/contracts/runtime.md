# runtime/ 合同：运行态槽位、隔离边界与清扫策略

> **定位**：`runtime/` 是**整树 gitignored、零 tracked 文件**的本地运行态根目录；删掉整个 `runtime/` 不会弄脏 git，所有目录按需再生。
> 本文件是 `runtime/` 内部布局与清理策略的唯一合同；git 边界见 [repo-hygiene.md](./repo-hygiene.md)，四条状态轴见 [architecture.md](../architecture.md)，取舍见 [Note](../../notes/implemented/process/2026-12-03-runtime-layout-and-prune-contract.md)。

## 一、封闭九槽

顶层槽位由 [`RUNTIME_SLOTS`](../../tools/lib/core/repository-layout.ts) 单源声明；表外 `runtime/<slot>` 禁止落盘：

| 槽位 | 职责与内容 | 所有者 | 保留与清扫口径 |
|---|---|---|---|
| `harness-home/` | 开发主 `DSH_HOME`（凭据、profiles、storages、company、sessions、logs、diagnosis、replay-*、tmp、cache） | [env.sh](../../tools/dev/env.sh) | 凭据、active profiles 与 `company/` 永不自动删；内部会话与易逝现场按第三节滚动清理 |
| `rehearsal-workspace/` | 受控排练参考盘：仅保留 `.dsh-company/` 状态与排练产物，绝不触碰 `company-workspace/` | [rehearsal-init.ts](../../tools/dev/rehearsal-init.ts) | 随时可幂等刷新或 `--reset-rehearsal` 重建干净参考盘 |
| `e2e/` | E2E 专用 home + workspace（只收测试数据；失败现场保留；`team-sim/` 默认保留） | [e2e-runtime.ts](../../tools/lib/core/e2e-runtime.ts) | 清理 = `pnpm e2e:clean --apply` |
| `pw-browsers/` | Playwright 浏览器与 profile | [env.sh](../../tools/dev/env.sh) 与 CI | 工具二进制缓存；仅显式 `--include-browsers` 时清理 |
| `tmp/` | 唯一临时沙盒、smoke 与一次性探索脚本目录 | `checks/lanes/*`、`probes/*`、`tests/*` | 脚本 `finally` 自清；漏网残留 **>1 天**自动清 |
| `cache/` | 可整删再生的工具缓存（`tsc/`、`coverage-ratchet/`、`pre-push-coverage/`、`node-compile-cache/`；[编译缓存 Note](../../notes/implemented/process/2026-12-27-node-compile-cache-policy.md)） | `tsconfig.test-*.json`、[coverage-ratchet](../../checks/audit/coverage-ratchet.ts)、[env.sh](../../tools/dev/env.sh) | `--include-cache` 全清 |
| `web-logs/` | `pnpm company` 自动 tee 的脱敏启动日志（横幅 token 已替换） | [company.ts](../../tools/dev/company.ts) | **>7 天**自动清 |
| `deploy/` | S4 env/backups（env 0600/gitignored；token/API key） | [prepare-env.ts](../../tools/deploy/prepare-env.ts) | 不自动清；轮换用该脚本 |
| `reports/` | 脱敏报告：`eval/`、`feedback-drafts/`、`test/`（失败 JSON）、可选 `goals/`（临时战役 TSV，永不入 git） | [behavior-eval](../../checks/lanes/behavior-eval.entry.ts)、[verifier-calibration](../../checks/audit/verifier-calibration-audit.ts)、[feedback-trace-export](../../tools/repo/feedback-trace-export.ts)、[flake-audit](../../checks/audit/flake-audit.ts) | **>7 天且无 tracked 引用**自动清 |

## 二、隔离与归档四条不变量

1. **`DSH_HOME` 是数据层，不是代码源**：代码唯一权威 = `vendor/dsh/`（钉 SHA 只读）；会话与凭据按 home 隔离，与日用 `~/.dsh` 互不可见（[run-ops.md §1](../guides/run-ops.md#1-运行环境双-home-与双-dsh-隔离)）。首跑 Node 下限（`^24.22.3 || >=26.13.1`）见 [Note](../../notes/implemented/process/2026-12-14-first-run-node-floor-fail-fast.md)。
2. **session cwd 决定业务盘**：会话读写哪个工作区由 `session/create` 的 `cwd` 与 `DSH_COMPANY_HOME` 决定；`company-workspace/` 只在显式连接时成为业务盘。
3. **排练盘与真盘硬隔离**：`rehearsal-workspace/` 只放参考镜像与排练写入；`company-workspace/.dsh-company/deliverables-archive/` 保存活业务历史；冻结证据副本住产品仓外或 [snapshots/](../../snapshots/README.md) 合成场景。
4. **run bundle 与 run trace 不混淆**：dev run bundle 由 `harness-home/` + `company-workspace/.dsh-company/`（v3）组成；`run trace` 只是 `pnpm orient --scenario` 按四轴算出的只读追溯视图（[orient.md](../guides/orient.md)），禁止复制出第二权威目录。

## 三、四档清扫机制

常规清扫入口 = [prune-runtime.ts](../../tools/repo/prune-runtime.ts)（纯判据在 [tools/lib/core/prune-runtime.ts](../../tools/lib/core/prune-runtime.ts)），默认 dry-run，传入 `--apply` 才执行删除：

- **A 档（永久保留）**：`harness-home/.credentials.yaml`、`harness-home/company/`、`harness-home/profiles/{company,web,headless}`、`harness-home/storages/{workspace,schedule,company_*}.json`。
- **B 档（短 TTL，默认 `--tmp-days 1`）**：`runtime/tmp/*`、`harness-home/{tmp,logs,diagnosis,replay-runs,replay-diagnosis,probe-evidence}/*` 及 `*-evidence-*`。
- **C 档（中 TTL，默认 `--days 7`，有 tracked 引用时保留）**：
  - `harness-home/sessions/<slug>/<session-id>`：按叶子会话 `mtime` 判定，并清空桶与超期孤儿 `storages/session_projcache/sessions/*`；
  - `runtime/web-logs/*` 与 `runtime/reports/{eval,feedback-drafts,test,goals}/*`（不增顶层槽、不改 `RUNTIME_SLOTS`）。
- **D 档（显式开关）**：`--include-cache` 清 `runtime/cache/*` 与 `harness-home/cache/*`；`--include-browsers` 清 `runtime/pw-browsers/*`；`--reset-rehearsal` 重建排练盘；`--prune-unregistered` 清未登记顶层目录。
- **长期证据搬家**：会话日志在 C 档内；长期结论沉淀进 Note，脱敏回放样本放进 `snapshots/`。

## 四、系统 `tmpdir()` 出口

跨进程临时目录（进程退出自清，不进 `runtime/`）：

| 出口 | 写入者 | 策略 |
|---|---|---|
| `tmpdir()/dsh-replay-<场景>-*` | [replay.e2e.ts](../../checks/lanes/replay.e2e.ts) | 进程级 `mkdtemp`，退出自清 |
| `tmpdir()/dsh-export-dist-*` | [export-dist.ts](../../tools/release/export-dist.ts) | 临时解包校验，退出自清 |
