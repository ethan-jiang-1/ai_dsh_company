---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1104：CuratedPresetSeatController.load 未捕获 remote.list() 拒绝（与同文件 settings controller 不一致）

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（da1d3d5f）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 7d695e73）— 修复全部 6 处 blocker（CompanyData/StreamWindow 类型补 historyTruncated 并接通 PresencePanel/company-tabs/live-matter-desk、useCultivationBoard 渲染期同步自增 scopeGenRef 并迁移 openContextOf、BUG-1105 补测 viewerSeatsStore 切盘立即重置）并完成真浏览器 client-load + ui-scene --isolated --expected 验收通过
>
> **留痕**：commit da1d3d5f
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
`readRoster()` 与 `CuratedPresetSeatController.load()` 均无 `try/catch`，而同文件 `CuratedPresetSettingsController.readRosterState()` 已捕获；每次挂载/重连时 `remote.agentPresets.list()` reject 都会产生未捕获拒绝并无错误态。

## 运行面
client（preset-picker）

## 复现
```sh
sed -n '106,118p;145,168p;285,316p' packages/company-pack/src/client/preset-picker/picker-store.ts
# 定位：:106-114, :145-165 漏 try/catch；对比 :285-315 已捕获
```

## 根因与证据
`packages/company-pack/src/client/preset-picker/picker-store.ts`（行 106-114,145-165）。

## 失败类与同类排查
未捕获拒绝 / 同文件错误处理漂移。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
在 `load()` 中捕获异常写入 snapshot `error` 状态（对齐 `readRosterState`）。

## 已修判定
`remote.agentPresets.list()` reject 时无未捕获拒绝且 snapshot 记录错误。

## 修复证据

- 改动面：`packages/company-pack/src/client/preset-picker/picker-store.ts`
- 红：修复前 `pnpm exec vitest run tests/client/preset-picker/picker-store-edge-paths.spec.ts` BUG-1104 CuratedPresetSeatController.load 未捕获 remote.list() reject
- 绿：修复后 `pnpm exec vitest run tests/client/preset-picker/picker-store-edge-paths.spec.ts` readRoster 包裹 try/catch 将拒绝折成 error 快照
- 提交：commit da1d3d5f
