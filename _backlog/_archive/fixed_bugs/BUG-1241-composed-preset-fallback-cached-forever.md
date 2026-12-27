---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1241：agentPresets.composed fallback 首次成功后永久缓存：之后 composition 变了也不重读

> 严重级别：P1（显示错角色：composed 缓存不再刷新，chip 仍显示旧 preset）｜发现：2026-12-27｜状态：已修（0a743349）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 46 张）｜审查：agent（独立盲审 0a743349）— PASS（BLOCKER=0；1241 按证伪+护栏收口，独立复验确认原诊断前提不成立）
>
> 来源：[用户故事第三轮](../../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../../research/user-story-e2e-round3/2026-12-27-defect-tally.md)
>
> **留痕**：commit 0a7433497eecbd0ce82915e99fb54d037ee023d7

## 症状

BUG-1210 的修法在 `load()` 里仅当 `presetOfSession(session) === undefined` 才 `readComposed`。第一次 composed='ceo' 后 `this.composed` 缓存永久命中；之后 remote.composed 变 'cfo' 或会话换了 composition，`load()` 不再调用 composed → chip 仍显示旧值。vendor seat-store 每次 load 都会重读。

## 运行面

client preset-picker：CuratedPresetSeatController.load / readComposed。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/preset-picker/curated-preset-picker.spec.ts -t "BUG-1241" --reporter=verbose
# 复核（2026-12-27）：pre-B4 源码控制实跑 1 passed——load() 的 presetOfSession(...) 是模块级纯函数（不是 this.presetOfSession 缓存方法），
# composed 每次 load 都会重读（current ceo→cfo→''）。原诊断前提被证伪；保留回归测试 + 清除 stale composed 的防御性小改。
```

## 复核（2026-12-27，原诊断被证伪）

- `load()` 条件里的 `presetOfSession(session)` 是模块级纯函数（只读 `session.projectionValues.agentPreset`），不是上面的私有缓存方法 `this.presetOfSession`。
- pre-B4 控制实跑 `npx vitest run tests/client/preset-picker/curated-preset-picker.spec.ts -t "BUG-1241"` → 1 passed：composed 被调用 2 次，current 从 ceo → cfo → ''（不存在永久缓存）。
- 仍保留两行防御性清理（会话有记录 preset / 无会话时清 `this.composed`）与回归测试当护栏；本卡按「证伪 + 护栏」收口。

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

## 修复证据

- 改动面：`packages/company-pack/src/client/preset-picker/picker-store.ts`、`tests/client/preset-picker/curated-preset-picker.spec.ts`
- 红：控制实跑（pre-B4 源码未改、该回归测试已加）运行 `npx vitest run tests/client/preset-picker/curated-preset-picker.spec.ts -t "BUG-1241"` 实测 1 passed | 13 skipped (14)——原诊断被证伪（load() 的条件是模块级纯 presetOfSession，不是 this.presetOfSession 缓存；composed 每次 load 重读、current ceo→cfo→''）；本条按「证伪 + 防御性护栏」收口，无真实红。
- 绿：运行 `npx vitest run tests/client/preset-picker/curated-preset-picker.spec.ts -t "BUG-1241"` 实测 1 passed | 13 skipped (14)；同批受影响 spec 与 typecheck/lint/dup 绿、全量 pnpm test 之后跑。
- 提交：commit 0a7433497eecbd0ce82915e99fb54d037ee023d7
