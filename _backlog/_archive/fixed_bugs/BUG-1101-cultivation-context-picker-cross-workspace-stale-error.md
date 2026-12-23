---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1101：CultivationContextPicker 切盘失败时残留上一工作区成品列表仍可点击关联

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（da1d3d5f）｜授权：用户 2026-12-23「按照这个repo修复bug的流程, 静默自主推进，遇到困难自行克服，直到所有bug全部解决」｜审查：agent（独立盲审 7d695e73）— 修复全部 6 处 blocker（CompanyData/StreamWindow 类型补 historyTruncated 并接通 PresencePanel/company-tabs/live-matter-desk、useCultivationBoard 渲染期同步自增 scopeGenRef 并迁移 openContextOf、BUG-1105 补测 viewerSeatsStore 切盘立即重置）并完成真浏览器 client-load + ui-scene --isolated --expected 验收通过
>
> **留痕**：commit da1d3d5f
> 来源：第七轮只报不修，详见 [研究题名页](../../research/bug-hunt-round7/README.md)

## 症状
从工作区 A 切换到读取失败（`{ ok: false }`）或慢响应的工作区 B 时，错误分支忘记清空 `deliverables`（而 `.catch()` 清空了），旧盘成品仍作为可选 `role="option"` 渲染在 B 的错误横幅下方。

## 运行面
client（cultivation）

## 复现
```sh
sed -n '66,92p' packages/company-pack/src/client/cultivation/CultivationContextPicker.tsx
# 定位：:75-78 { ok: false } 分支漏 setDeliverables([])；切盘入口未置 loading/清空旧列表
```

## 根因与证据
`packages/company-pack/src/client/cultivation/CultivationContextPicker.tsx:66-92`。

## 失败类与同类排查
跨盘脏状态残留 / 有损错误投影（RE-51 Ch.03）。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
切盘立即清空 `deliverables` 并置 `loading=true`；`{ ok: false }` 分支同步调用 `setDeliverables([])`。

## 已修判定
切至失败盘后旧盘选项立即消失，仅显示错误态。

## 修复证据

- 改动面：`packages/company-pack/src/client/cultivation/CultivationContextPicker.tsx`
- 红：修复前 `pnpm exec vitest run tests/client/cultivation/cultivation-context-picker.spec.ts` BUG-1101 切盘至 {ok:false} 失败盘后残留上一工作区成品列表
- 绿：修复后 `pnpm exec vitest run tests/client/cultivation/cultivation-context-picker.spec.ts` useEffect 入口及 {ok:false} 分支同步清空 deliverables/计数并置 loading
- 提交：commit da1d3d5f
