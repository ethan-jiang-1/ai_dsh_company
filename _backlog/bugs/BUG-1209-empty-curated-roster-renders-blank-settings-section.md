---
status: 修复就绪
severity: P2
opened: 2026-12-27
---

# BUG-1209：空的/不可用的公司角色 roster 让设置「公司角色」渲染成空白段（连 `settingsEmpty` 文案都到不了）

> 严重级别：P2（错误态空白：只有标题+空 ul，用户不知道发生什么）｜发现：2026-12-27｜状态：修复就绪
>
> 来源：[用户故事第二轮](../research/user-story-e2e-round2/README.md) preset 设置分支

## 症状

`presets.length === 0` → store `status:'unavailable'`；`CuratedPresetSettingsSection` 只在 `status==='ready'` 时才渲染 `presetPicker.settingsEmpty`。实际渲染 `<h2>公司角色</h2><p>…intro…</p><ul></ul>`——空 ul，没有「当前部署未加载可用的公司角色。」。gateway 的 `gateway/invocation-unavailable` 也映射成这样（`picker-store.ts:116-118` 到空 roster），会让设置页空白。

## 运行面

client UI：Settings → 公司角色（`CuratedPresetSettingsSection`）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config runtime/tmp/hunt-cultivation-vitest.config.ts runtime/tmp/hunt-cultivation-settings-empty.spec.tsx --reporter=verbose
# SETTINGS STATE {"status":"unavailable","error":null,"saving":false,"options":[],"defaultId":""}
# rendered: <h2>公司角色</h2><p>…intro…</p><ul></ul>
# AssertionError: expected html to contain '当前部署未加载可用的公司角色'
```

## 根因与证据

- `packages/company-pack/src/client/preset-picker/CuratedPresetSettingsSection.tsx:46`：`status==='ready'` 才用 settingsEmpty → 该 key 成死文案。
- `picker-store.ts:311-314`（presets.length===0 → unavailable）与 `:116-118`（invocation-unavailable → 空 roster）。
- settings-controller 测试只断言 store state；section 没有直接 component 测。

## 失败类与同类排查

失败类 9（client UI）/ 错误态。同类：其它把 unavailable 当空列表的 settings/Section。去重：无。

## 最低层下沉

最低层 = component harness（已有 hunt-cultivation-settings-empty.spec.tsx）。可加 tests/client/preset-picker。

## 修复方案与范围

unavailable 分支也要渲染解释（settingsEmpty 或 unavailable 文案）；空 ul 不出现；补 unavailable render 用例。

## 已修判定

空 roster/unavailable → section 有「当前部署未加载可用的公司角色」类文案，不再是空 ul。
