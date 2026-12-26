---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1189：多节点四桶收件箱跨盘不立即清空 → 上一盘的待答项挂在新盘 HQ

> 严重级别：P1（跨盘串数据：切工作区/主会话的待答项在新盘 HQ 继续可见，直到新读 resolve）｜发现：2026-12-27｜状态：已修（8a4e7ea1）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 8a4e7ea1）— PASS（首轮 1 blocker 修复后复验 BLOCKER=0；4 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) C-22
>
> **留痕**：commit 8a4e7ea1c7975c73dac708a05f7e4b836a73ca05

## 症状

多节点（viewerSeats.mode=multi-node）下，主会话从 `/ws/a` 的 s1 切到 `/ws/b` 的 s2（新 collaboration-inbox 读取仍 pending）：HQ 要务的四桶「待你亲自回答」仍显示上一盘条目 `OLD WORKSPACE ITEM`。新盘 resolve 前旧盘内容一直挂着——跨工作区串数据。切完 resolve 后才被替换。

## 运行面

client UI：HQ 要务（multi-node 四桶）→ `collaborationInbox` / `interfaceCards` / `collaborationPulse` 三个 state 的 effect（`company-hq.tsx:607-667`）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config runtime/tmp/hunt-hq-vitest.config.ts runtime/tmp/hunt-hq-candidate2.spec.tsx -t "stale four-bucket"
# 1 failed（断言正确行为）：expected '待你亲自回答ceoOLD WORKSPACE ITEM进入会话' not to contain 'OLD WORKSPACE ITEM'
# stdout: AFTER SWITCH (new inbox read still pending): [... OLD WORKSPACE ITEM ...]
```

## 根因与证据

- `packages/company-pack/src/client/ux/company-hq.tsx:607-667`：effect 只在 early-return 分支（:608）清三个 state；`charterScopeKey` 变化（:667 deps）只是重新发起读取，**没有先 set 空** → 旧盘 state 存活到 promise resolve。
- `charterScopeKey` = `${primaryId}::${primaryCwd}`（:574）。
- 对照同族 BUG-394：`useWorkspaceText` 切换时 loading 先 reset。

## 失败类与同类排查

失败类 9（client UI）/ 跨盘串数据。同类：同 effect 里的三个 state（interfaceCards / collaborationPulse 也同病）；viewerSeats 跨盘。去重：BUG-1147/563 都是 cwd 过滤（别处），这是 scope 切换不清 state。

## 最低层下沉

最低层 = client Slot 级 / whole-client 组件测试（deferred workspaceFiles read + 两次 scope 切换）。载体：`tests/client/ux/company-hq.spec.ts` 同级。

## 修复方案与范围

`charterScopeKey` 变化的 effect 开头先清 `setInterfaceCards({})`、`setCollaborationInbox(EMPTY)`、`setCollaborationPulse(EMPTY)`、`setInboxProblem(null)`（或把这些 state 按 scope 键存），再读新盘；补「切盘 pending 时旧条目不在 DOM」用例。

## 已修判定

同 harness：switch 后新读未 resolve 时，旧盘 `OLD WORKSPACE ITEM` 不在 DOM；resolve 后只出现新盘条目。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`、`tests/client/ux/company-hq.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1189 的回归测试）运行 `npx vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1189|BUG-1198|BUG-1194|BUG-1190|BUG-1195|BUG-1191|BUG-1185"` 实测 7 failed（其中 BUG-1189：切盘后旧盘 OLD WORKSPACE ITEM 仍挂在 DOM）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1189|BUG-1198|BUG-1194|BUG-1190|BUG-1195|BUG-1191|BUG-1185"` 实测 7 passed；同批 3 套 84 用例全绿，typecheck/lint 绿。
- 提交：commit 8a4e7ea1c7975c73dac708a05f7e4b836a73ca05
