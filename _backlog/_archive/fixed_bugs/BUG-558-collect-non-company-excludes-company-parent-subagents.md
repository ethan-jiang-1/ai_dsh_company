---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-558：`collectNonCompanySessionIds` 误排除公司父会话下的 `origin: 'subagent'` 子代理，导致其待办从全站面板隐身

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit e9b51358
> 审查：agent — 独立只读盲审两轮（policy §P5 四问；阻断全部清零，见 `_backlog/bugs/README.md` 批次核验）

## 症状
1. 当公司会话（`ceo` / 高管）名下存在 `origin: 'subagent'` 且 `agentPreset` 为 `'subagent'` 或 `'standard'` 等非公司角色预设的子代理会话时，`collectNonCompanySessionIds` 将该子代理判为非公司会话并拉入排除集，导致该子代理内产生的全部活体与历史待批审批/待答问询从 `AttentionTab`（「作战室 → 待办」）、HQ 总览「需要你拍板」与 `createMergedAttentionObservable` 顶栏/底栏待办角标中**静默消失**。
2. 当用户在 `standard` 会话里打开全局注册的「作战室 → 待办」（`OpsHubTab`）时，`AttentionTab` 也会把自己当前会话的待办条目一起过滤掉，空报「暂无待你拍板的事项」。

影响面：`client`（`AttentionTab`、`CompanyHqPage` 待办合并、`createMergedAttentionObservable`）。

## 运行面
`client`（`packages/company-pack/src/client/data/workspace-text.ts`、`client/tabs/AttentionTab.tsx`、`client/wiring/attention-source.ts`）。

## 复现
```sh
node --input-type=module -e "
import { collectNonCompanySessionIds } from './packages/company-pack/src/client/data/workspace-text.ts';
const excluded = collectNonCompanySessionIds({
  'lead-1': { id: 'lead-1', projectionValues: { agentPreset: 'ceo' } },
  'sub-1': { id: 'sub-1', parentId: 'lead-1', origin: 'subagent', projectionValues: { agentPreset: 'subagent' } },
  'std-1': { projectionValues: { agentPreset: 'standard' } },
});
console.log('REPRO_4_EXCLUDED:', [...excluded]);
if (excluded.has('sub-1')) process.exit(1);
"
```

关键输出（exit 1）：
```text
REPRO_4_EXCLUDED: [ 'std-1', 'sub-1' ]
```
（在 `AttentionTab` + `createMergedAttentionObservable` 真实渲染下，`sub-1` 携带活体 `attention.begin` 与历史 `approval/asked` 时界面同样显示「暂无待你拍板的事项」，合并角标返回 `[]`。）

## 根因与证据
1. `collectNonCompanySessionIds`（`packages/company-pack/src/client/data/workspace-text.ts:207-216`）定义 `explicitNonCompanyChild = typeof preset === 'string' && preset !== '' && !isRoleId(preset) && !isSupportPreset(preset)`，即便子代理属于公司父会话（`origin === 'subagent'` 且 `!parentExcluded`），只要其自身 `agentPreset` 为 `'subagent'` 就被强行放进 `excluded`。
2. `AttentionTab`（`client/tabs/AttentionTab.tsx:149-159, 276-278`）与 `createMergedAttentionObservable`（`client/wiring/attention-source.ts:76-81`）全盘按 `!excludedSet.has(...)` 过滤（未豁免当前宿主会话自身）。

## 失败类与同类排查
- 失败类：#9 Client UI / 子代理与非公司会话边界（D1/D3 维度）。
- 同类排查：`CompanyHqPage`（`company-hq.tsx:782`）同样直接消费 `collectNonCompanySessionIds` 构造 `excludedSessionIds`。

## 修复方案与范围
- 在 `collectNonCompanySessionIds` 中，对于 `origin === 'subagent'` 且存在公司父会话（`!parentExcluded`）的子会话，不再因 `agentPreset === 'subagent'` 把它排除（仅当父会话是非公司会话或子会话明确声明 `'standard'` 且无公司父会话时才排除）。
- 在 `AttentionTab` 中豁免当前会话/其 `leadId` 被 `excludedSet` 屏蔽自己，使当前会话的待办不会自我抹除。
- 在 `tests/client/` 补齐 `agentPreset: 'subagent'` 子代理在公司父会话下的待办可见性回归测试。
- 不改 `vendor/dsh/`。

## 已修判定
公司父会话名下 `agentPreset: 'subagent'` 子代理产生待批审批或问询时，`AttentionTab`、HQ 总览与顶栏/底栏待办角标均正常显示并支持一键跳转。

## 修复证据

- 改动面：`packages/company-pack/src/client/data/workspace-text.ts`、`packages/company-pack/src/client/tabs/AttentionTab.tsx`
- 红：`pnpm test tests/client/data/workspace-text.spec.ts`（回退到修复前源码后实跑：本批失败）
- 绿：`pnpm test tests/client/data/workspace-text.spec.ts`（修复后同命令实跑通过）
- 提交：commit e9b51358
