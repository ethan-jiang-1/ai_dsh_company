# Agent Note: 首跑 Node 下限由 env.sh/setup fail-fast 守

Status: implemented

> Owns: `tools/dev/setup.ts#nodeFloor`
> Pin: 无 — 代价（tests 层禁 child_process，shell 版本分支只能真跑；没有可机械断言的纯函数消费者）
> Supersedes: 无

## 问题

首跑要求在 README 与 `engines.node` 写了 `>=24.9.0`，但实际执行没有前置检查。宿主默认 PATH 上的 Node 可能是别的工具链（本机为 22.23.5），`pnpm run setup` 会在 vendor/native/web 构建中途以不透明错误失败；接手者要猜是环境坏了还是仓库坏了。

## 决定

Node 下限的执行放在两个真实入口：`tools/dev/env.sh`（被 source 的观察窗/车道前置）与 `tools/dev/setup.ts`（bootstrap 的机器入口）。两者都从根 `package.json` 的 `engines.node` 读取下限，低于下限时打印当前版本、下限和 `nvm/fnm use` 提示并退出。版本选择只由 `.nvmrc`（24）承担；`engine` 下限仍是唯一权威。

## 备选方案

- **只写 README，靠人记得先 `node -v`。** 否。本机已经出现默认 Node 22 与仓库要求 24.9 的分歧，靠人记就会在构建中途才炸。
- **在 `.nvmrc` 钉精确补丁版本（如 24.23.0）。** 否。精确补丁会与 CI 的 `node-version: 24` 漂移；下限用 `engines`，版本选择用 major。
- **在 `checks/` 新增一个 Node 版本门禁。** 否。`checks/` 是仓库结构裁决层，不是首跑环境前置；门禁也不会在构建前跑。

## 后果

付出：`env.sh` 在低于下限时提前 `return/exit`，不会再继续接线 hooks；`setup.ts` 在 `--help` 之外都先做版本检查。买到：首跑在第一个命令就点名环境问题，不用在 native 构建失败后二分。

## 验证

无自动化 pin。红形态：`PATH` 指向 Node 22.23.5 时 `source tools/dev/env.sh` 返回 1，`pnpm exec tsx tools/dev/setup.ts --check` 以 `setup: Node 22.23.5 不满足...` 退出 1；绿形态：Node 24.23.0 下两者放行。代价见 `Pin`：shell 分支只能真跑，tests 层不允许 spawn。
