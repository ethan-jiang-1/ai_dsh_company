---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1195：collaboration-inbox.json 坏 JSON 被静默当空 → 四桶全空，无 inboxProblem 警告

> 严重级别：P1（同族 BUG-1106 判据：损坏数据被静默吞错= P1；坏收件箱与真空无法区分）｜发现：2026-12-27｜状态：已修（8a4e7ea1）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 8a4e7ea1）— PASS（首轮 1 blocker 修复后复验 BLOCKER=0；4 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) 多节点协作分支
>
> **留痕**：commit 8a4e7ea1c7975c73dac708a05f7e4b836a73ca05

## 症状

multi-node 下 `readWorkspaceFile(collaboration-inbox)` 返回 `{ok:true, eof:true, text:'{"v":1,"lastNoticeSeq":3,'}`（坏 JSON）时，界面仍渲染四桶的「暂无…」空态，`[data-hq-inbox-problem]` 元素不存在（not null 断言失败）。读取失败/截断有 `inboxProblem`，**parse 失败没有**：坏收件箱被静默当没有。而 `parseCollaborationInboxResult` 本来能区分 malformed-json/bad-shape/unsupported-version/bad-last-notice-seq；`inboxProblem` 文案说「四桶暂不显示」，实际还渲染空桶。

## 运行面

client UI：HQ 要务 → 四桶（`company-hq.tsx:635-637` 的 `parseCollaborationInbox` + `inboxProblem` 渲染 `:1335-1339`）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run runtime/tmp/hunt-collab-hq.spec.tsx --config runtime/tmp/hunt-collab-vitest.config.ts -t "malformed inbox" --reporter=verbose
# 1 failed（断言正确行为）：
# H1 inboxProblem element: NONE
# H1 four buckets still rendered: true
```

## 根因与证据

- `packages/company-pack/src/client/ux/company-hq.tsx:635-637` 用宽松的 `parseCollaborationInbox`（`collaboration-inbox.ts:729-733`，它把 parse 失败折成 `EMPTY_COLLABORATION_INBOX`）。
- `:639-663` 只在 read-denied / !eof 时设 `inboxProblem`；`collaboration-inbox.ts:665-733` 的 `parseCollaborationInboxResult`（malformed-json / bad-shape / unsupported-version / bad-last-notice-seq）未被消费。
- `:1335-1339` 只在 `inboxProblem !== null` 时出 alert。

## 失败类与同类排查

失败类 9（client UI）/ 错误态被静默。同类：其它 `parse*` 折 EMPTY 的路径（collaborationPulse 的 parse 失败也未告警？）；统一把 parse 结果也接进 problem 维度。去重：BUG-828 引入 inboxProblem（read 失败/截断）；无 parse 失败卡。

## 最低层下沉

最低层 = client Slot 级组件测试（inbox read 返回坏 JSON）。载体：hunt-collab-hq.spec.tsx harness / `company-hq.spec.ts`。

## 修复方案与范围

用 `parseCollaborationInboxResult`：失败时设 `inboxProblem = 'malformed'`（或沿用现有文案/新 key），并**不要**渲染「暂无」空桶（文案自己说四桶暂不显示）；补免费负例（valid JSON 不应出 alert）。不动共享 parser。

## 已修判定

坏 JSON inbox → 出现 `[data-hq-inbox-problem]` alert，四桶不呈现全清态；valid inbox 仍正常显示（负控）。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`、`tests/client/ux/company-hq.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1195 的回归测试）运行 `npx vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1189|BUG-1198|BUG-1194|BUG-1190|BUG-1195|BUG-1191|BUG-1185"` 实测 7 failed（其中 BUG-1195：坏 JSON inbox 无 inboxProblem alert）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1189|BUG-1198|BUG-1194|BUG-1190|BUG-1195|BUG-1191|BUG-1185"` 实测 7 passed；同批 3 套 84 用例全绿，typecheck/lint 绿。
- 提交：commit 8a4e7ea1c7975c73dac708a05f7e4b836a73ca05
