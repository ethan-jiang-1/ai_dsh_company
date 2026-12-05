---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-563：已归档父会话下的子代理与异盘工作区实时待办泄漏进 HQ 总览、待办页签与顶栏角标

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit e9b51358
> 审查：agent — 独立只读盲审两轮（policy §P5 四问；阻断全部清零，见 `_backlog/bugs/README.md` 批次核验）

## 症状
1. DSH 归档会话（`archiveSession`）仅把父会话 ID 记入 `archivedSessionIds`，不包含其 `subagent` 子会话 ID。当已归档父会话名下的子代理尚存未决 `user-questions/request` 或 `approval/request` 活体条目前往 `AttentionRegistry` 时，子代理待办不会随父会话归档被过滤，而是继续泄漏在 HQ 总览「需要你拍板」、`AttentionTab` 与顶栏/底栏待办角标中；点击「去处理」还会跳回已归档父会话。
2. 与仅扫描当前工作区的 `historyCandidates`（`BUG-323`）不同，`livePendingItems` 未按 `primaryCwd` / 当前工作区过滤：工作区 B 会话产生的高亮待办会直接泄漏进工作区 A 的 HQ 总览（甚至当当前工作区无公司主会话 `primarySession === undefined` 时仍渲染在 HQ 卡片中）。

影响面：`client`（`CompanyHqPage`、`AttentionTab`、`createMergedAttentionObservable`）。

## 运行面
`client`（`packages/company-pack/src/client/ux/company-hq.tsx`、`client/tabs/AttentionTab.tsx`、`client/wiring/attention-source.ts`、`client/data/workspace-text.ts`）。

## 复现
```sh
node --import tsx/esm -e "
import { createAttentionRegistry } from './packages/company-pack/src/client/wiring/attention-registry.ts';
import { createMergedAttentionObservable } from './packages/company-pack/src/client/wiring/attention-source.ts';
const reg = createAttentionRegistry();
const sessions = {
  getSnapshot: () => ({
    byId: {
      'ceo-a': { id: 'ceo-a', cwd: '/ws-a', projectionValues: { agentPreset: 'ceo' }, retainedBy: { mainView: 1 } },
      'ceo-arch': { id: 'ceo-arch', cwd: '/ws-a', projectionValues: { agentPreset: 'ceo' } },
      'sub-arch': { id: 'sub-arch', parentId: 'ceo-arch', origin: 'subagent', projectionValues: { agentPreset: 'vp-eng' } },
      'ceo-b': { id: 'ceo-b', cwd: '/ws-b', projectionValues: { agentPreset: 'ceo' } },
    },
    projectionsBySession: {},
  }),
  subscribe: () => () => {},
};
const workspaces = { getSnapshot: () => ({ archivedSessionIds: ['ceo-arch'] }), subscribe: () => () => {} };
const merged = createMergedAttentionObservable({ attention: reg, sessionsList: sessions, workspacesList: workspaces, pageHistory: { page: async () => ({ items: [] }) } });
reg.begin({ id: 'q-arch-sub', kind: 'question', sessionId: 'sub-arch', parentSessionId: 'ceo-arch', label: 'Archived parent subagent', detail: '' });
reg.begin({ id: 'apr-ws-b', kind: 'approval', sessionId: 'ceo-b', cwd: '/ws-b', label: 'Workspace B approval', detail: '' });
const leaked = merged.observable.getSnapshot().map(i => i.id);
console.log('MERGED_LEAK:', leaked);
merged.dispose();
if (leaked.length > 0) process.exit(1);
"
```

关键输出（exit 1）：
```text
MERGED_LEAK: [ 'q-arch-sub', 'apr-ws-b' ]
```

## 根因与证据
1. 上游 `vendor/dsh/packages/client/ui-workspace/src/client/navigation.ts:368-371` 的 `archiveSession` 只记录根会话 ID。
2. `packages/company-pack/src/client/data/workspace-text.ts:191-218`（`collectNonCompanySessionIds`）仅沿父链传播非公司排除，未沿父链传播 `archivedSet`。
3. `company-hq.tsx:780-784, 837-842`、`AttentionTab.tsx:150-159, 276-280` 与 `attention-source.ts:74-83, 250-255` 均未沿 `parentId`/`parentSessionId` 扩展 `archivedSet`，也未对 `livePendingItems` 做当前工作区 `cwd` 过滤。

## 失败类与同类排查
- 失败类：#9 Client UI / 多工作区、归档与子代理正交隔离（D2/D3 维度）。
- 同类排查：`CompanyHqPage`、`AttentionTab`、`createMergedAttentionObservable` 三处消费面均复现同一泄漏。

## 修复方案与范围
- 在 `workspace-text.ts` 新增共享辅助函数，沿 `parentId` / `parentSessionId` / `subagentCatalog` 展开 `archivedSet`，使已归档父会话的子代理在三处消费面全数屏蔽。
- 对 `livePendingItems` 按当前宿主/主会话工作区 `cwd`（子代理沿父会话解析 `cwd`）过滤；当 `primarySession === undefined` 或工作区未知时 fail-closed，与 `BUG-323` 一致。
- 补三处消费面的归档子代理与跨工作区负例测试。
- 不改 `vendor/dsh/`。

## 已修判定
已归档父会话名下的子代理及异盘工作区的实时待办均不再出现在 HQ 总览、当前工作区 `AttentionTab` 与合并待办角标中。

## 修复证据

- 改动面：`packages/company-pack/src/client/data/workspace-text.ts`、`packages/company-pack/src/client/tabs/AttentionTab.tsx`、`packages/company-pack/src/client/wiring/attention-source.ts`、`packages/company-pack/src/client/ux/company-hq.tsx`
- 红：`pnpm test tests/client/wiring/attention-source.spec.ts`（回退到修复前源码后实跑：本批失败）
- 绿：`pnpm test tests/client/wiring/attention-source.spec.ts`（修复后同命令实跑通过）
- 提交：commit e9b51358
