# Agent Note: 观察窗缺省端口固定 3089

Status: implemented

> Owns: `tools/lib/core/dev-install.ts#ensureDefaultPort`
> Pin: `tests/repo/release/dev-install.spec.ts`
> Supersedes: 无

## 问题

`pnpm window` / `pnpm company` 缺省把 `--port 0` 交给系统分配，每次重启换一个 origin。浏览器按 origin 隔离的 localStorage（工作区连接、面板布局）因此留不住；想固定端口只能自己记得加 `--port <n>`。端口被别的 DSH 占着时，只能从 boot 输出里的 EADDRINUSE 栈猜，没有一句「换哪个参数」。

## 决定

`ensureDefaultPort` 的缺省端口改为 3089（`DEFAULT_DEV_PORT`），优先级：显式 `--port <n>` / `--port=<n>` > `DSH_WINDOW_PORT`（0..65535，坏值 fail-loud）> 3089；`--port 0` 仍交系统分配。起窗前在目标 host（缺省 127.0.0.1）短命试绑一次；缺省或显式端口被占即 exit 1 并提示换 `--port 0` / `--port <n>` / `DSH_WINDOW_PORT`，不静默漂移。脚本与隔离检查继续显式 `--port 0`。缺省端口也进启动签名（`explicitPort`）：`DSH_WINDOW_PORT` 变了或改 `--port 0` 会拒复旧窗，而不是默默复用旧 origin。

## 备选方案

- 继续缺省 0：每次换 origin，localStorage 留不住；「端口是环境状态」的旧说法混了脚本与给人开的窗。
- 被占自动回退 0：不报错但 origin 静默漂移，用户以为还是同一个工作区。
- 只在文档里说「要固定就加 --port」：触发口令不带端口，等于没改。
- 缺省 3080（DSH Web 自己的缺省）：撞日用 GUI 的概率最高。

## 后果

给人开的观察窗重启后 origin 稳定；代价是缺省端口成了需要避让的约定，被占时启动早退并给可操作提示，不偷偷换端口。脚本 / 隔离检查必须显式 `--port 0` 才保持随机端口（已补）。`vendor/dsh` 零改动。

## 验证

- `tests/repo/release/dev-install.spec.ts`：缺省 3089、`DSH_WINDOW_PORT` 覆盖、显式 `--port` 优先、坏值抛错；改回缺省 0 或吞掉环境变量即红。
- `tests/checks/dev-instance-and-probe.test.ts`：隔离窗口显式 `--port 0` 后仍能独立起停与复用。
- `pnpm window --restart --detach`：无 `--port` 起在 3089；3089 被占时窗口 FAIL 并提示换端口。
