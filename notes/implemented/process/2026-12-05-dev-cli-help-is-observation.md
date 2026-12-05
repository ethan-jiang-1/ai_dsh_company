# Agent Note: 开发态 CLI 的 --help 是观察面，必须先于 home/env 校验返回

Status: implemented

> Owns: `tools/dev/window.mjs`
> Pin: `tests/checks/cli-entry-smoke.test.mjs`
> Supersedes: 无

> （2026-12-05）
> 触发：12 维体检发现 `window --help` 在未 `source tools/dev/env.sh` 时以 exit 2 拒绝。

## 问题

[window.mjs](../../../tools/dev/window.mjs) 先算 `DSH_HOME` 并执行 `devHomeStatus`，之后才处理 `--help`。
开发机若继承 `DSH_HOME=~/.dsh`（或未 source env），`--help` 会被误报成「与日用 home 重叠」并 exit 2；
[cli-entry-smoke](../../../tests/checks/cli-entry-smoke.test.mjs) 的「全量 dev CLI 入口无副作用通过 `--help`」
契约因此红。新人想看用法时得到的是环境错误，不是用法。

## 决定

**`--help`/`-h` 属于观察面，必须先于任何 `DSH_HOME`/home 校验返回；真正的启动/停止路径仍保留全部隔离校验。**
[window.mjs](../../../tools/dev/window.mjs) 在解析 `--home` 参数后立即输出用法并 `exit 0`；`DSH_HOME`、`devHomeStatus`
与状态文件路径只在其后的真实运行分支计算。`tests/checks/cli-entry-smoke.test.mjs` 继续以开发机真实 env 运行全量入口，
用「ambient `DSH_HOME` 也不得影响 `--help`」钉住回归，而不是在测试里清 env 把 bug 掩盖掉。

## 备选方案

- **只在 `cli-entry-smoke` 里给 `--help` 子进程注入清理后的 env**：测试会变绿，但真实用户在未 source env 时仍得到 exit 2；测试反而失去发现该 bug 的能力，否决。
- **放宽 `cli-entry-smoke`，允许 `window --help` 因 home 校验失败**：等于把「无副作用 help」契约降级成「除 window 外」，无消费者能据此判断，否决。

## 后果

- **买到**：任何 shell（source 过 env、未 source、继承日用 `~/.dsh`）执行 `pnpm window --help` / `node tools/dev/window.mjs --help` 都得到用法并 exit 0；`cli-entry-smoke` 仍能抓住把 help 放回校验之后的回归。
- **付出**：`--help` 不证明真实启动可用；真实启动/停止仍必须 source 隔离 env 并过 `devHomeStatus`，两者边界由本 Note 固定。

## 验证

- 回归守卫 = [cli-entry-smoke.test.mjs](../../../tests/checks/cli-entry-smoke.test.mjs) 的「全量 probe 与 dev CLI 入口无副作用通过 `--help`」；把 help 块移回 `devHomeStatus` 之后，`window --help` 立即红。
- 实跑：`node tools/dev/window.mjs --help` 在未 source env 的 shell 中 exit 0；`DSH_HOME="$PWD/runtime/harness-home" node tools/dev/window.mjs --help` 同样 exit 0。
