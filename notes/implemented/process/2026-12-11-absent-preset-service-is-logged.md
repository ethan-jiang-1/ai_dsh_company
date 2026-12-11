# Agent Note: agentPresets 缺席必须写进启动日志

Status: implemented

> Owns: `packages/company-pack/src/host/startup/preset-health.ts`
> Pin: `tests/host/startup/preset-health.spec.ts`
> Supersedes: 无

## 问题

宽限期后 `agentPresets` 仍未到达时，告警只走 `logger.warn`。logger 没有 `warn`，或宿主只收 stderr 时，缺席仍然没有日志。坏挂载同时写了 stderr，两条路径不一致。宿主根本没有 `inject` 时，连宽限期都不进，直接返回。

## 决定

缺席与坏挂载共用同一条告警：有 `logger.warn` 就写，然后一律 `process.stderr.write`。没有 `inject` 时立刻点名 `agentPresets`，不等宽限期。有 `inject` 时仍等宽限期，期间服务到场就不报。

## 备选方案

- **只写 logger。** 否。缺 `warn` 时静默，这正是缺口。
- **缺席就拒绝启动。** 否。headless 组合可以没有这个服务，启动不该被挡住。

## 后果

付出：没有 logger 的进程也会在 stderr 看到一行。买到：宽限期后缺席，或宿主不能 inject 时，一定有人可读的日志。

## 验证

`tests/host/startup/preset-health.spec.ts`。拿掉 stderr 写入 → 缺席用例红；写回 → 绿。logger 去掉 `warn` 时 stderr 仍含服务名。
