# Agent Note: 生产 profile 默认提供只读运行态自检与客户端错误落盘

Status: implemented

> Owns: `packages/company-pack/src/host/commands/client-diagnostics.ts#registerClientDiagnostics`
> Pin: `checks/lanes/ui-scene.entry.ts`
> Supersedes: 部分 notes/implemented/feature/2026-12-06-v65-slice1-layer0-purification-and-role-grouping.md

## 问题

2026-12-06 的 `/company-diagnostics` dev-only 决定把生产 profile 的命令面净化为零工程指令，代价是运行态自检与客户端错误落盘只能在开发环境使用。普通 profile 出问题时，用户/维护者看不到 workspace、数据闸门、writer lease、preset 挂载、缓存体积与最近宿主/客户端错误；客户端错误只留在浏览器内存，`company-client-errors.log` 默认不会生成。启动期 `presetHealth` 虽会点名 broken preset，但这不是完整的自检入口。

## 决定

`/company-diagnostics` 在所有 profile 默认注册；只读 `status`/无参输出与原有 `client-error` 写入共同可用。移除 `devOnly` 选项及其 `DSH_COMPANY_DEV` / `DSH_COMPANY_DIAGNOSTICS` 环境分支，不再以环境变量隐藏自检。

- `status` 仍只读：workspace 只显示目录 basename，数据闸门、writer lease、preset 挂载健康、客户端模块图依赖健康（缺失 `dsh.client.inject` 包会点名，见 [client-module-readiness](./2026-12-16-client-module-readiness-diagnostics.md)）、派生索引体积、最近客户端错误与宿主事件；错误文本里的主机绝对路径经 `sanitizeHostPath` 归一为相对锚点/`<host-path>`，凭据类 token 经 `redactLogText` 脱敏。
- `client-error` 仍是受限写入：URI-encoded JSON 有界输入、字段白名单、单文件 256 KiB 轮转、落 `<DSH_HOME>/logs/`（不写公司盘，也不进会话事件）；脱敏只覆盖 `token=`/Bearer/`sk-` 模式，不承诺抹掉其他业务上下文或未匹配凭据。
- 浏览器错误环经同一个命令持续落盘（其良性通知边界仍按 [benign-notices](../bug-fix/2026-11-13-client-error-ring-benign-notices.md) 执行）；命令缺席时的客户端短路只保留为 host 半场缺失的防御路径。
- 把 `/company-diagnostics` 放回生产斜杠走查单；用户文档（根 README、pack README、安装手册）说明它是默认自检入口，并说明日志可能含错误上下文。

## 备选方案

- **维持 dev-only，只在文档里写 `DSH_COMPANY_DEV=1`**：否。普通用户遇到问题仍要猜一个未在安装路径出现的环境变量；客户端错误默认只存在内存，排障依赖开发通道。
- **只把 `status` 默认开放，`client-error` 仍 dev-only**：否。浏览器错误环会在首次缺命令后短路，生产仍没有持久化客户端错误，正是这次要补的缺口。
- **删掉命令，只保留启动日志**：否。会失去 lease/缓存/日志摘要与用户主动触发只读自检的低摩擦入口；启动日志无法覆盖会话级浏览器错误。

## 后果

- **买到**：普通 profile 默认有 `/company-diagnostics status` 自检；浏览器错误持续进入脱敏、有界的 home 日志，排障不必先猜 dev flag；生产斜杠走查单覆盖真实命令面。
- **付出**：生产 `/` 菜单多一条诊断命令；默认会在 `<DSH_HOME>/logs/company-client-errors.log` 留下错误 `message`/`stack`/`href`（按 256 KiB 轮转）。文件只做 token 模式脱敏，仍可能含业务上下文或未匹配凭据；它是用户 home 下的本地有界日志、可由用户删除，应按敏感文件处理。`status` 不回显主机绝对路径，公司盘仍不在诊断写入面内。这明确接受了“可观测性优先于零诊断噪声”的隐私取舍。

## 验证

- [`tests/host/commands/client-diagnostics.spec.ts`](../../../tests/host/commands/client-diagnostics.spec.ts)：无 dev 环境也默认注册；`status` 只显 workspace basename，含 `/Users/...` 的 host/client 错误经 `sanitizeHostPath` 变为相对锚点/`<host-path>`（不再回显主机路径）。
- [`tests/host/startup/client-readiness.spec.ts`](../../../tests/host/startup/client-readiness.spec.ts)：主机侧点名 client 模块图的缺失依赖/本包行，`/company-diagnostics` 的客户端模块行由其 `report()` 提供。
- [`tests/host/index/host-composition.spec.ts`](../../../tests/host/index/host-composition.spec.ts)：生产命令面含 `company-diagnostics`；停写/轮转/脱敏回归继续通过。
- [`tests/session/probe-steps.spec.ts`](../../../tests/session/probe-steps.spec.ts)：5 条生产斜杠走查单包含 `/company-diagnostics`。
- [`checks/lanes/ui-scene.entry.ts`](../../../checks/lanes/ui-scene.entry.ts)：真页面 client-error-chain 无 dev 开关也断言早于首消息与会话内错误均落盘；恢复 dev-only 或去掉默认注册即红。
- [`tests/host/logging/host-observability.spec.ts`](../../../tests/host/logging/host-observability.spec.ts)：`status` 的 lease/宿主事件输出与双语清洁度。
