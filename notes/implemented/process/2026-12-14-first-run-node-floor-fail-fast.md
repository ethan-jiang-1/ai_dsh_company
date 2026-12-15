# Agent Note: 首跑 Node 下限由 env.sh/setup fail-fast 守

Status: implemented

> Owns: `tools/dev/setup.ts#nodeSupported`
> Pin: `tests/checks/gates-negative.test.ts`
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

`tests/checks/gates-negative.test.ts`：临时根放 `engines.node >=99.0.0` → `source tools/dev/env.sh` 返回 1 并点名；`DSH_DEV_HOME=<copy>` 覆盖生效，继承 `DSH_HOME=~/.dsh` 不泄漏到 dev。`setup.ts` 的夹具（无根 package.json）跳过版本判定。红 = 临时根的 Node 版本分支与 `DSH_DEV_HOME` 覆盖被删；绿 = 两条用例通过。
