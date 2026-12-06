---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-579：培养页签 CultivationBoard 双语文案 boardHowTeammate 仍宣传已退役 0.2.1「临时成员继承 CEO 组合」限制

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`d4b2966f` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `a425fe02`（本地 UI 文案对齐 0.2.2 命名委派与子会话记账语义）

## 症状

在真浏览器 `ui-scene.entry.mjs` 实测截图与 DOM 文本中，培养页签「怎么养」帮助区仍显示：
- 中文（`packages/company-pack/src/client/cultivation/cultivation-copy.ts:273`）：
  `团队临时成员继承 CEO 组合（职能方法不会进临时成员）；命名委派子会话自带独立角色配置——要用职能方法，改走命名委派（如研发副总裁）或直接开该角色的会话。`
- 英文（`packages/company-pack/src/client/cultivation/cultivation-copy.ts:563`）：
  `A teammate inherits the CEO composition (functional methods do not enter a teammate); a named delegation child has its own preset — to use functional methods, use named delegation (e.g. vp_eng) or open that role's session.`

DSH 0.2.2 已彻底移除 `spawn_teammate` 临时成员概念，CEO 团队中的所有高管成员均为命名委派子会话，自带独立职能 preset 与对应培养方法层；现行界面文案与真实运行态直接矛盾。

## 运行面

`packages/company-pack/src/client/cultivation/cultivation-copy.ts`（`boardHowTeammate` 中英双语）及引用它的 `CultivationBoard.tsx:177`。零改动 `vendor/dsh/`。

## 复现

```sh
git grep -n "boardHowTeammate" packages/company-pack/src/
# cultivation-copy.ts:273 / :563
```

并在真浏览器实跑 `source tools/dev/env.sh && node checks/lanes/ui-scene.entry.mjs --isolated` 打开「培养」页签即可直接看到该条过时文案。

## 根因与证据

Slice 2 退役了 `spawn_teammate` 并统一到命名 VP 委派 + 共享任务板，Slice 3 迁移了 Client 数据面与工具卡，但遗漏了 `cultivation-copy.ts` 中的静态帮助文本 `boardHowTeammate`。

## 失败类与同类排查

- 失败类：#9 client UI / 双语文案契约（`tests/failure-classes.md`）。
- 同类排查：`git grep -n "临时成员\|spawn_teammate" packages/company-pack/src/ packages/company-pack/locale/` 确认仅 `cultivation-copy.ts:273,563` 为面向用户的过时文案（`TeamToolCard.tsx`/`session-events.ts`/`cultivation-context-data.ts` 仅保留对历史 0.2.1 回放日志的只读兼容）。

## 修复方案与范围

- 将 `cultivation-copy.ts` 的 `boardHowTeammate` 中英双语文案更新为 DSH 0.2.2 真实行为：说明经 CEO 命名委派（如研发副总裁、市场副总裁）拉起的高管子会话自动加载各自角色配置与已采纳的方法层，与直接开该角色会话一致。
- 在 `tests/client/cultivation/` 补一条断言，禁止培养帮助文案再出现已退役的「临时成员继承 CEO / inherits the CEO composition」旧限制描述。

## 已修判定

- 新增 `BUG-579` 单测先红后绿；
- `pnpm test`、`pnpm typecheck`、`pnpm verify` 及 `ui-scene.entry.mjs --isolated`（zh/en）全绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/cultivation/cultivation-copy.ts`、`tests/client/cultivation/cultivation-copy.spec.ts`、`tests/client/cultivation/cultivation-board.spec.ts`、`tests/client/cultivation/cultivation-compose-context.spec.ts`
- 红：改前实跑 `pnpm exec vitest run tests/client/cultivation/cultivation-copy.spec.ts tests/client/cultivation/cultivation-board.spec.ts tests/client/cultivation/cultivation-compose-context.spec.ts` → `BUG-579` 失败（含已退役 `临时成员继承 CEO` 与 `teammateBanner` 旧限制）
- 绿：改后复跑 `pnpm exec vitest run tests/client/cultivation/cultivation-copy.spec.ts tests/client/cultivation/cultivation-board.spec.ts tests/client/cultivation/cultivation-compose-context.spec.ts` → 63/63 PASS
- 提交：commit a425fe02
