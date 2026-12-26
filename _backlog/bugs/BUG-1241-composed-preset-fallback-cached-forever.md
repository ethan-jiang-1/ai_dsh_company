---
status: 调查中
severity: P1
opened: 2026-12-27
---

# BUG-1241：agentPresets.composed fallback 首次成功后永久缓存：之后 composition 变了也不重读

> 严重级别：P1（显示错角色：composed 缓存不再刷新，chip 仍显示旧 preset）｜发现：2026-12-27｜状态：调查中
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

BUG-1210 的修法在 `load()` 里仅当 `presetOfSession(session) === undefined` 才 `readComposed`。第一次 composed='ceo' 后 `this.composed` 缓存永久命中；之后 remote.composed 变 'cfo' 或会话换了 composition，`load()` 不再调用 composed → chip 仍显示旧值。vendor seat-store 每次 load 都会重读。

## 运行面

client preset-picker：CuratedPresetSeatController.load / readComposed。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)"
sed -n '158,190p' packages/company-pack/src/client/preset-picker/picker-store.ts
# if (session !== undefined && presetOfSession(session) === undefined) { readComposed... }
# 一旦 this.composed 写入，此后 presetOfSession 非 undefined → 不再重读
```

## 根因与证据

- `packages/company-pack/src/client/preset-picker/picker-store.ts:163-166`（presetOfSession 的 composed 缓存）、`:183-188`（只在 undefined 才 readComposed）。
- vendor `seat-store.ts:129` 每次读 `presetOf(session)`（recorded only）→ 每次 load 会 re-read composed。

## 失败类与同类排查

失败类 9（缓存失效）。同族 BUG-1210。去重：1210 是缺 fallback；本卡是 fallback 不刷新。

## 最低层下沉

client store 单元。载体：`tests/client/preset-picker/*.spec.ts`。

## 修复方案与范围

每次 load 都读 composed（或对 loadGeneration 失效缓存）；写回时以 sessionId 归属。

## 已修判定

remote.composed 变化后再次 load，current/chip 跟到新 preset；不出现旧缓存。
