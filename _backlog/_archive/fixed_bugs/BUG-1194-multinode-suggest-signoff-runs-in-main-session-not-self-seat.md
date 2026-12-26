---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1194：多节点「提建议 / 请求签字」走主视图会话而非 self 席位 → proposerRole 记错

> 严重级别：P1（多节点席位归属错：self=ceo 但动作记到主视图的 vp-eng 会话；同族 BUG-864 只修了采纳/拒绝）｜发现：2026-12-27｜状态：已修（8a4e7ea1）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 8a4e7ea1）— PASS（首轮 1 blocker 修复后复验 BLOCKER=0；4 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) 多节点协作分支
>
> **留痕**：commit 8a4e7ea1c7975c73dac708a05f7e4b836a73ca05

## 症状

multi-node 且 `self='ceo'`、主视图会话 preset = `vp-eng`（`s-vp-eng`）时：点某 remote 席位的「提建议」→ `openInlineCoaching({ sessionId: 's-vp-eng', defaultRole: 'cfo' })`；点「请求签字」→ `runBucketAction` 也把 `targetSessionId` 默认成 `primaryId='s-vp-eng'`。host 以该 session 的 preset 当 `proposerRole`（`cultivation.ts:198-215`、记录写到 `:775` 的 `proposerRole: face.role`）→ 建议记成 vp-eng 提的；若建议对象恰好也是主视图 preset，host `:761-762` 会直接拒「用 correct 处理自己的角色」。UI 上的按钮是「我（self）」的席位动作，不该记到别人名下。同族：bucket2 duty-correct、bucket4 request-signoff、pulse toggle 用同一默认；BUG-864 只给 bucket3 的 adopt/reject 加了 `selfSessionId`。

## 运行面

client UI：HQ 高管班子 / 四桶 的 remote 席位动作 → inline coaching overlay / `runBucketAction`（`company-hq.tsx:772-781`、`:984-987`）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run runtime/tmp/hunt-collab-hq.spec.tsx --config runtime/tmp/hunt-collab-vitest.config.ts -t "multi-node actions route" --reporter=verbose
# 1 failed（断言正确行为）：
# H2 signoff run calls: [{"sid":"s-vp-eng","line":"/deliverables request-signoff cfo Margin :: Approve beta"}]
# H2 suggest overlay args: [[{"sessionId":"s-vp-eng","defaultRole":"cfo"}]]
# expected 's-vp-eng' to be 's-ceo'
```

## 根因与证据

- `packages/company-pack/src/client/ux/company-hq.tsx:772-781`（`triggerInlineEnact`）无条件 `openInlineCoaching({ sessionId: primaryId, … })`；`:984-987`（`runBucketAction`）默认 `targetSessionId = primaryId`。
- 只有 :1032/:1049 的 adopt/reject 传了 `selfSessionId`（BUG-864 的修法）。
- host：`packages/company-pack/src/host/cultivation/cultivation.ts:198-215` 取 session preset 当 face，`:775` 写 proposerRole；`:761-762` 拒「用 correct 处理自己的角色」。

## 失败类与同类排查

失败类 9（client UI）/ 多节点归属。同类：所有 viewerSeats.mode='multi-node' 的 self 席位动作（suggest / request-signoff / duty-correct / pulse toggle）都应以 self seat 会话为 target，而不是 primary。去重：BUG-864（同一错座家族，但只修 adopt/reject）、BUG-828；无重复。

## 最低层下沉

最低层 = client Slot 级组件测试（mock `openInlineCoaching` / `cultivationActions`，两会话 `s-ceo`(self) 与 `s-vp-eng`(main)）。载体：`runtime/tmp/hunt-collab-hq.spec.tsx` harness；可并 `tests/client/ux/company-hq.spec.ts`。

## 修复方案与范围

给多节点 self 席位动作统一传 `selfSessionId`（`viewerSeats.self` 对应本地席位根会话；已有 `selfSessionId` useMemo），`triggerInlineEnact` 与 `runBucketAction` 的同族调用点对齐；`runBucketAction` 不允许回退 primary 当 self 存在时。补「main view ≠ self」的用例。

## 已修判定

同一 harness（self=ceo、main=s-vp-eng）：suggest overlay sessionId === 's-ceo'，signoff 命令的 sid === 's-ceo'；自角色建议不再被 host 拒。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`、`tests/client/ux/company-hq.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1194 的回归测试）运行 `npx vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1189|BUG-1198|BUG-1194|BUG-1190|BUG-1195|BUG-1191|BUG-1185"` 实测 7 failed（其中 BUG-1194：signoff/suggest 的 sid 是主视图 s-vp-eng 而非 self 的 s-ceo）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1189|BUG-1198|BUG-1194|BUG-1190|BUG-1195|BUG-1191|BUG-1185"` 实测 7 passed；同批 3 套 84 用例全绿，typecheck/lint 绿。
- 提交：commit 8a4e7ea1c7975c73dac708a05f7e4b836a73ca05
