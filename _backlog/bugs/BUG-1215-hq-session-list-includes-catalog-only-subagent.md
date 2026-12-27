---
status: 修复就绪
severity: P2
opened: 2026-12-27
---

# BUG-1215：HQ 会话清单只按 origin 过滤 → 只在 subagentCatalog 里的子代理能进正式事项 / 当 primary

> 严重级别：P2（边界判据不一致：同一个 byId 行 isSubagentEntry=true，却进 HQ 会话清单）｜发现：2026-12-27｜状态：修复就绪
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

`sessionSummaryList` 只过滤 `origin === "subagent"`，没有用 `isSubagentEntry`；一条 byId 行只要仅出现在父会话的 `subagentCatalog` 里（origin 不是 subagent）就会留在 HQ 的正式事项列表，并在 updatedAt 更新时被 `pickPrimarySession` 选成 primary。HQ 其他位置（:507）都用 `isSubagentEntry`。

## 运行面

client HQ：`sessionSummaryList` / `pickPrimarySession`（正式事项与 primary 选择）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-hq/vitest.config.ts _backlog/research/user-story-e2e-round3/probes/hunt-hq/stale.spec.tsx -t "sessionSummaryList" --reporter=verbose
# [C] isSubagentEntry(child-worker): true
# sessionSummaryList ids: [ 'child-worker', 'lead-a' ]
```

## 根因与证据

- `packages/company-pack/src/client/ux/hq-state.ts:297-311` 仅判 `origin === 'subagent'`。
- 对照 `company-hq.tsx:507` 与 `workspace-text.ts:279-294` 的 `isSubagentEntry`（含 subagentCatalog 判据；BUG-621 也以它为准）。

## 失败类与同类排查

失败类 9；同族 BUG-1196 的 catalog-only 判据。去重：不同症状（HQ 会话清单 / primary 选择）。

## 最低层下沉

client 纯函数（`sessionSummaryList`）。载体：`tests/client/ux/hq-state*.spec.ts` + 探针。

## 修复方案与范围

`sessionSummaryList` 用 `isSubagentEntry` 过滤（与其它入口同一判据），并补 catalog-only 子代理不得入选 primary 的用例。

## 已修判定

byId 里只有 catalog 宣告的子代理 + 一条正常 lead：清单只含正常 lead；pickPrimarySession 不选子代理。
