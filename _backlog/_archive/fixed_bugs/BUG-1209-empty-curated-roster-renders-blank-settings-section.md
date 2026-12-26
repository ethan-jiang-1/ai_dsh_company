---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1209：空的/不可用的公司角色 roster 让设置「公司角色」渲染成空白段（连 `settingsEmpty` 文案都到不了）

> 严重级别：P2（错误态空白：只有标题+空 ul，用户不知道发生什么）｜发现：2026-12-27｜状态：已修（689ce295）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 689ce295）— PASS（首轮 3 blocker 修复后复验 BLOCKER=0；2 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) preset 设置分支
>
> **留痕**：commit 689ce295fd6a6b15b0e2942aa464168e2867dfc9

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

## 修复证据

- 改动面：`packages/company-pack/src/client/preset-picker/CuratedPresetSettingsSection.tsx`、`packages/company-pack/src/client/locales.ts`、`tests/client/preset-picker/curated-preset-picker.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1209 的回归测试）运行 `npx vitest run tests/client/preset-picker/curated-preset-picker.spec.ts -t "BUG-1208|BUG-1210|BUG-1209"` 实测 3 failed（BUG-1209：unavailable 空 roster 只有空 ul、无 settingsEmpty 文案）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/preset-picker/curated-preset-picker.spec.ts -t "BUG-1208|BUG-1210|BUG-1209"` 实测 3 passed；同批 3 套 55 用例全绿，typecheck/lint 绿。
- 提交：commit 689ce295fd6a6b15b0e2942aa464168e2867dfc9
