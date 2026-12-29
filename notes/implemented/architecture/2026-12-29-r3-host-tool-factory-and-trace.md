# Agent Note: R3 统一宿主工具工厂、单源可见性分档与评测超时留证

Status: implemented

> Owns: `packages/company-pack/src/host/shared/company-host-tool.ts`
> Pin: `tests/host/index/host-composition.spec.ts`
> Supersedes: 无
>
> 注：部分被 [2026-12-29-r4-enforcing-host-tools-layer1-and-eval-isolation.md](./2026-12-29-r4-enforcing-host-tools-layer1-and-eval-isolation.md) 取代（工厂运行期强执 `execute()`、`validate_deliverable` 全公司角色、全 `outcome === 0` 留证）。

## 问题

二轮新增的 `init_motion` 与 `validate_deliverable` 未登记进 `tool-diet.ts`，且 `init_motion` 漏查 `sandboxPolicy`（read-only）、`dataBlocked` / `targetWorkspaceWriteBlockReason`、安全工作区根解析、`workingDirectory.get` 与 `validateProductTypeLayers`，致使只读能力预设（`quality-loop-verifier`、`worker-researcher`）可直接调用 `init_motion` 创建目录并落盘。同时，`tools/drivers/sdk-eval-driver.ts` 在超时抛错后立即删除 `trialRoot`，只留下单行快照计数，无法定位真实工具调用序列。

## 决定

1. **单源可见性分档与工厂封装**：在 `packages/company-pack/src/host/shared/company-host-tool.ts` 建立 `HOST_TOOL_TIERS`（`ceo-only` / `eng-and-ceo` / `all-company-roles` / `support-allowed`），作为 `tool-diet.ts` 与 `host-composition.spec.ts` 的唯一公司工具分档来源；`defineCompanyHostTool` 包裹 `defineTool` 强核 `HOST_TOOL_TIERS` 登记与默认 `sanitizeToolContentFinalizer`（零类型转换保留原生字面量推导），并提供 `resolveHostToolWorkspace` 与 `hostToolWriteBlockReason`。
2. **封堵 `init_motion` 与 `validate_deliverable`**：`init_motion` 归 `ceo-only` + `mutating: true`，接入 `resolveProductTypeFromTexts` / `validateProductTypeLayers`（写入前拦截非法层）、read-only 沙箱、写闸与安全工作区根，并增加可选 `brief` 参数原子写入 `drafts/ceo.md`；`validate_deliverable` 归 `eng-and-ceo` + `mutating: false`，改走实时 `workingDirectory.get`。`host-composition.spec.ts` 断言全部注册工具必入 `HOST_TOOL_TIERS` 且被只读预设隔离。
3. **评测失败/超时脱敏留证**：将纯逻辑 `extractFailureTraceEvents` / `writeFailureTraceArtifact` 落入 `tools/lib/eval/failure-trace.ts`（符合 `layering.spec.ts`），由 `sdk-eval-driver.ts` 在 `finally` 清理 `trialRoot` 前保存脱敏时间线 JSON（擦除 API key / Bearer / token query），并将 `initializeTimeoutMs` 放宽至 `60000ms` 降低冷启动抖动。

## 备选方案

- **仅在 `tool-diet.ts` 手补两行工具名**：否决。下一件新宿主工具仍会重蹈漏登记与漏五道防线的覆辙。
- **在 `defineCompanyHostTool` 内用 `as unknown as` 转发泛型 `defineTool`**：否决。触碰静态审计禁止逃逸转换；改由 `defineCompanyHostTool(meta, defineTool(...))` 包裹，零转换保留原生推导。
- **把失败 trace helper 留在 `tools/drivers/sdk-eval-driver.ts`**：否决。`layering.spec.ts` 禁止 keyless spec 直接 import `tools/drivers/`；下沉 `tools/lib/eval/` 保持无副作用可单测。

## 后果

- **买到的**：新宿主工具漏入 `HOST_TOOL_TIERS` 立即在注册与组合测试变红；只读沙箱、停写、危险根与非法层均零落盘拦截；CEO 超时直接产出可诊断的脱敏时间线。
- **付出的代价**：既有 `tests/host/commands/init-motion-tool.spec.ts` 中非法测试入参同步改为合法层级；`init_motion` 新增 `dataBlocked` 与语言参数接线。

## 验证

- `tests/host/commands/init-motion-tool.spec.ts`：read-only 沙箱、损坏 `bundle.json`、非法层、危险根均返回对应 `errorCode` 且零目录创建，`brief` 原子写入。
- `tests/host/index/host-composition.spec.ts`：新增未登记工具或漏出 `tool-diet` 即红。
- `tests/tools/sdk-eval-driver-trace.spec.ts` 与 `tests/repo/structure/layering.spec.ts`：验证超时 trace 脱敏写入且无驱动层越界依赖。
