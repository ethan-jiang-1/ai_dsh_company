# tools/ · Agent 入口（维护工具面）

> 目录规则与新增工具四问 = [README.md](./README.md)。本文件是给 agent 的导航，不复述规则全文。
> 何时读：在 `tools/` 下新增、搬动、删除或运行一个会改环境的入口之前。

## 按任务选目录

| 你要做什么 | 去这里 | 入口 / 例子 |
|---|---|---|
| 把仓库跑起来、建 dev 公司盘、起观察窗、认证值班 | [`dev/`](./dev/) | `env.sh` · `setup.ts` · `team.ts` · `window.ts` · `company-node-certification.ts` |
| 改仓库自身：索引 / census / 清理 / 升 pin 簿记 | [`repo/`](./repo/) | `checks-index.ts` · `test-census.ts` · `e2e-clean.ts` · `sync-dsh.ts` |
| 产出仓库外的发布字节与安装手册 | [`release/`](./release/) | `release.ts` · `export-dist.ts` · `market-index.ts` |
| S4 部署：本地 Docker 栈 / 之后的云端 TLS 模板 | [`deploy/`](./deploy/) | `compose.yaml` · `Dockerfile` · `stack.ts` · `prepare-env.ts` |
| 重型按需模拟专区（与日常 CI/pre-push 解耦；验收必走 P-E-V） | [`sim/`](./sim/) | [`sim/README.md`](./sim/README.md) · [`sim/deploy/`](./sim/deploy/)（`pnpm deploy:sim`） · [P-E-V 纪律](../.agents/skills/pev-verification/SKILL.md) |
| 共享地基，不是入口；只被其他工具 import | [`lib/`](./lib/) | `core/` · `dev/` · `probe/` · `release/` · `repo/` · `session/` · `company/` · `eval/` · `sim/` |
| 真实进程 / 浏览器 / 子进程驱动，只由入口调用 | [`drivers/`](./drivers/) | `playwright.ts` · `cdp-driver.ts` · `dev-process.ts` |
| 已耗的一次性仪器 | [`archive/`](./archive/) | 保留只为可复现 |

- `tools/deploy/` 是 S4-local 的独立子目录；`local` 与 `cloud`（TLS/主机）分开，不揉进 `dev:team`。
  `compose.yaml` 只跑本机 Docker 栈；真实主机/域名 TLS 未认证前不得写成 S4 已通过。
- `tools/dev/` 的 `team.ts` 是本地开发 launcher；S4 容器入口是 `tools/deploy/node-entry.ts` 与 `hub-entry.ts`。

## 硬规则

- **入口头注**：第一屏必须有 `// 状态：` 与 `// 何时跑：`；`script-triggers` 门禁会查。新入口还要在
  [检查索引](../checks/INDEX.generated.md) / `checks/README.md` 登记（生成器命令见 `tools/repo/checks-index.ts`）。
- **默认安全**：会删/会改的工具默认 dry-run，应用变更用显式 `--apply` / `--write` / `--confirm-*`。
- **不往 `tools/` 塞 show/judge**：只读证据去 `probes/`，会拦人的判据去 `checks/`；见
  [surface-contract](../docs/policy.md) 与 [例外登记](../docs/reference/surface-exceptions.md)。
- **测试归位**：纯逻辑单测住 `tests/tools/`；真进程 / 浏览器 / 模型检查走 `checks/lanes/` 或 `probes/`，
  不进 `tests/`。具体最窄检查见 [tests/README.md](../tests/README.md)。
- **`vendor/dsh/` 零改动**；构建与依赖按 [bootstrap](../docs/guides/bootstrap.md)，需要真进程的驱动走
  `tools/drivers/`，共享纯逻辑才进 `tools/lib/`。
- **S4-local**：`tools/deploy/` 的 compose 使用私有 Docker 网络与独立卷；`local` 不写死 TLS；
  `prepare-env.ts` 只把随机 token 写进 gitignored 的 `runtime/deploy/s4-local.env`，不打印密钥。
- **模拟运行与验收（`tools/sim/` / Docker）**：凡跑或验多容器/headless 模拟，严禁单代理自跑自签，必须走 [pev-verification](../.agents/skills/pev-verification/SKILL.md)（Planner 定验收合同与一次性 `--nonce` → Executor 实跑留现场、仅交 `--manifest` 退出并 `kill` → 独立 Validator 只凭容器/SQLite/原始日志反推 + 三份 `transcript.jsonl` 防串通证明）。
