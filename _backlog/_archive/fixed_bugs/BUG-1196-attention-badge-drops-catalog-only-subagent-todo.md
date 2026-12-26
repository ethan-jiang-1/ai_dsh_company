---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1196：只在 subagentCatalog 里登记的 subagent 待办被合并角标源丢掉（角标 0，待办页签却有 1）

> 严重级别：P1（角标漏报：同一个假快照里 AttentionTab「待答问询 1」能列出、顶栏/侧栏共享角标是 0）｜发现：2026-12-27｜状态：已修（5ae9de73）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 5ae9de73）— PASS（BLOCKER=0；首轮 3 blocker 修复后复验通过；2 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) 注意力一致性子分支
>
> **留痕**：commit 5ae9de7368b9c3dda3999efbcbd49f673037b62b

## 症状

`historyObservable.items` 有一条 `question`（jumpTo=`child-catalog-only`，`targetSession.parentSessionId='ceo'`，父 `ceo.cwd='/ws/company'`）→ 同一工作区。**共享 merged attention source（顶部 badge / 侧栏角标）是 `[]`**；同一个假数据的 AttentionTab 却渲染出「待答问询 …Catalog-only subagent question?… 去处理」。一旦 byId 里补上 child 行（control），merged observable 立刻变成 `["q-cat-1"]`。即：**只有 subagentCatalog 的 subagent 子会话没有 byId 行，被 cwd 过滤误杀**。

## 运行面

client UI：共享 attention 源 `createMergedAttentionObservable` → 顶栏/侧栏 badge；对照 `AttentionTab` 列表 / HQ。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && node --import tsx/esm runtime/tmp/hunt-attention-catalog-subagent.ts
# historyObservable.items: [{"id":"q-cat-1",...,"targetSession":{"parentSessionId":"ceo","childSessionId":"child-catalog-only","mode":"continuable"}}]
# merged observable (header badge): []
# after child row present, merged observable: ["q-cat-1"]

npx vitest run --config runtime/tmp/hunt-attention-vitest.config.ts runtime/tmp/hunt-attention-catalog-tab.spec.tsx --reporter=verbose
# 1 passed：AttentionTab shows question: true / shared merged observable ids: [] / shared history items ids: ["q-cat-1"]
```

## 根因与证据

- `packages/company-pack/src/client/contract/attention-source.ts:308-315`：`computeMerged` 用 `sessionCwdOf(snapshot.byId, item.jumpTo)` 取 cwd，`return typeof itemCwd === 'string' && itemCwd === baseCwd`。
- catalog-only 子会话没有 byId 行 → `sessionCwdOf` 返 undefined → 同工作区 item 被丢（但 `item.targetSession.parentSessionId='ceo'` 可以解析到同 cwd 的父会话）。
- AttentionTab 的过滤对未知 cwd fail-open（`AttentionTab.tsx:288-292`）→ 两边不一致。
- catalog-only 子会话本来就是受支持形态：`subagentHistoryTargets`（attention-history.ts:437-459）、`subagentCatalogLabels`（注释「无 byId 行的子会话名称」）。
- 相关旧卡：BUG-450（subagent target 发现）、BUG-1147（live cwd fail-closed，方向相反）、BUG-1184（lead 不扫）、BUG-1186（in-flight 空态）。无同症状归档。

## 失败类与同类排查

失败类 9（client UI）/ 角标与列表判据分裂。同类：`computeMerged` 的 cwd 解析对 `targetSession.parentSessionId` 缺失 fallback；可把所有「无 byId 行的子会话」走父会话 cwd。去重：无。

## 最低层下沉

最低层 = 纯函数 + component harness（`createMergedAttentionObservable` 与 AttentionTab 同快照；无浏览器）。载体：`tests/client/wiring/attention-source.spec.ts` 同级。

## 修复方案与范围

`computeMerged` 的 item cwd 解析改为 `item.targetSession?.parentSessionId ?? item.jumpTo` 再 `sessionCwdOf`（或子会话由 catalog 父链找 cwd）；并加一个「同快照下 badge 数 == tab listing 数」的测试。不要在 AttentionTab 方向改成 fail-closed 来“对齐”。

## 已修判定

同一快照（catalog-only child）：merged observable 含 q-cat-1；badge 与 AttentionTab 列表一致；外盘 child 仍被过滤（负控）。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/attention-source.ts`、`tests/client/wiring/attention-source.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1196 的回归测试）运行 `npx vitest run tests/client/wiring/attention-source.spec.ts tests/client/ux/company-hq.spec.ts -t "BUG-1196|BUG-1197"` 实测 2 failed（BUG-1196：catalog-only 子会话待办被 cwd 过滤丢掉）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/wiring/attention-source.spec.ts tests/client/ux/company-hq.spec.ts -t "BUG-1196|BUG-1197"` 实测 2 passed；盲审后新增嵌套 catalog 父链/父链负控单测，4 套 124 用例全绿，typecheck/lint 绿。
- 提交：commit 5ae9de7368b9c3dda3999efbcbd49f673037b62b
