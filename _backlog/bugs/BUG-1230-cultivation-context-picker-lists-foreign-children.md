---
status: 修复就绪
severity: P1
opened: 2026-12-27
---

# BUG-1230：背景选择器列出 host 必然拒的子会话：不校验 parent===当前会话，HQ 工坊还拿错会话比对

> 严重级别：P1（流程：picker 可选 → 提交必错「背景会话不是这个 parent 的子会话」）｜发现：2026-12-27｜状态：修复就绪
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

`projectContextSessions` 只按 cwd / 归档过滤，没限制 parent 必须等于当前会话；还会把 `row.parentId` 填进 `ref.parentSessionId`。host `cultivation-context-read.ts:87-98` 却要求 `observation.header.parentSession === callerSessionId`。实测 projectContextSessions(rootB) 含 childA(parent=rootA)。此外 HQ 专页 `hq-workshop.tsx:176-184` 的 actions 用 seatSessionId，而 contextSources / currentSessionId 用 mainSessionId（:397）——非 viewer 角色专页上连 main session 自己的子会话也会被拒。

## 运行面

client 培养背景选择器（context picker）+ HQ 工坊 contextSources。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run tests/client/cultivation/cultivation-context-data.spec.ts -t "BUG-1230" --reporter=verbose
# 修复前（红）：非当前会话 parent 的子会话 child-a 出现在 picker；修复后（绿）：只列当前会话的直接子代理。
# HQ 工坊同源修复（P2.1）：npx vitest run tests/client/ux/company-hq.spec.ts -t "P2.1" --reporter=verbose → contextSources 以 seat 会话 cult-cfo-x 调用。
```

## 根因与证据

- `packages/company-pack/src/client/contract/cultivation-context-data.ts:236-243`（只过滤 cwd/归档）、`:257-265`（写 ref.parentSessionId）。
- host `packages/company-pack/src/host/cultivation/cultivation-context-read.ts:87-98`：必须 parent === caller。
- `client/ux/hq-workshop.tsx:176-184`（actions 用 seatSessionId）vs `:397`（contextSources 用 mainSessionId）。

## 失败类与同类排查

失败类 9（选项面与 host 判据分裂）。去重：无。

## 最低层下沉

client 纯函数 + host 校验的配对。载体：`tests/client/contract/cultivation-context-data*.spec.ts`。

## 修复方案与范围

picker 仅列 host 会接受的引用（caller 一致：统一会话 id 来源），或让 host 接受同 workspace caller；补配对用例。

## 已修判定

非当前会话 parent 的子会话不出现在 picker；HQ 任一角色专页选择的 context 提交成功。
