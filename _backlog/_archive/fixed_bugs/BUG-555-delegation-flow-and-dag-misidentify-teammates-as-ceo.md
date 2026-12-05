---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-555：`DelegationFlowPanel` 与 `DagTab.inspectAssignee` 把 `spawn_teammate` 子会话误标为 `CEO` + 原始提示词前缀，并把 CEO 任务下钻错路由至 CMO

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit 6e125dd3
> 审查：agent — 独立只读盲审两轮（policy §P5 四问；阻断全部清零，见 `_backlog/bugs/README.md` 批次核验）

## 症状
1. 在右栏「作战室 → 依赖图」（`委派流程`）中，所有通过 `spawn_teammate` 拉起的成员子会话（`CMO`、`VP-Eng` 等）均显示主会话的 **`CEO · 首席执行官`** 徽标而非各自真实职能（`CMO` / `VP-Eng`），标题也显示为截断后的原始系统提示词碎片（`你是本公司的 **CMO**（市场与`、`你是本公司的 **VP-Eng**（工程`）。
2. 当 DAG 任务归属为 Lead/CEO（`ownerName: 'lead'`，按钮显示「查看 CEO · 首席执行官 实时现场」）时，点击下钻会执行 `inspectAssignee('ceo')` 并**错误打开 CMO 的子代理旁路对话（`dsh-resource://subagentchat/...`）而非 Lead 会话**。

影响面：`preset+client`（`OpsHubTab` → `依赖图`、`DelegationFlowPanel`、`DagTab`、`buildDelegationTree`）。

## 运行面
`client` + `lib`（`packages/company-pack/src/lib/delegation/delegation-tree.ts`、`client/tabs/DelegationFlowPanel.tsx`、`client/tabs/company-tabs.tsx`）。

## 复现
```sh
node --input-type=module -e "
import fs from 'node:fs';
import { buildDelegationTree } from './packages/company-pack/src/lib/delegation/delegation-tree.ts';
const cmo = JSON.parse(fs.readFileSync('runtime/harness-home/storages/session_projcache/sessions/3aa9ea4e-787d-4175-9b46-67d88e41e202.json','utf8')).record.rows;
const tree = buildDelegationTree({
  byId: {
    'lead-1': { id: 'lead-1', displayTitle: '智能电力监控产品立项 MRD PRD', projectionValues: { agentPreset: 'ceo', subagentCatalog: [{ id: 'cmo-1', createdAt: 1, mode: 'continuable', label: 'cmo' }] } },
    'cmo-1': { id: 'cmo-1', parentId: 'lead-1', origin: 'subagent', displayTitle: cmo.title.val, projectionValues: { agentPreset: cmo.agentPreset.val } },
  }
}, 'lead-1');
console.log('REPRO_1_TREE_NODE:', JSON.stringify(tree.nodes[1]));
"
```

关键输出：
```text
REPRO_1_TREE_NODE: {"id":"cmo-1","parentId":"lead-1","depth":1,"label":"你是本公司的 **CMO**（市场与","preset":"ceo","mode":"continuable","status":"inactive","terminal":"unavailable","missing":false,"children":[]}
```
（真浏览器打开 `http://127.0.0.1:61365` 活跃会话 `智能电力监控产品立项 MRD PRD` → `作战室 → 依赖图` 实拍 `.wk-delegation-flow-row` 同样显示 `CMO`/`VP-Eng` 全带 `CEO · 首席执行官` 与 `你是本公司的 **...` 片段；`DagTab` `task-1` 点击「查看 CEO · 首席执行官 实时现场」实测路由至 `cmo-child-1`。）

## 根因与证据
1. DSH `spawn_teammate` 子会话会继承父会话 `agentPreset: 'ceo'`，且 `displayTitle` 取首条用户消息前段（即 `你是本公司的 **CMO**（...`），真实成员身份（`cmo` / `vp-eng`）住在父会话的 `agentTeam.members` 与 `subagentCatalog[].label`。
2. `buildDelegationTree`（`packages/company-pack/src/lib/delegation/delegation-tree.ts:63-69, 110-111`）先取 `summary?.displayTitle` 再取 `entry?.label`，且直接把 `summary?.projectionValues?.agentPreset`（`'ceo'`）当成 `node.preset`。
3. `DagTab` 的 `inspectAssignee`（`packages/company-pack/src/client/tabs/company-tabs.tsx:156-173`）只在 `data.rows` 里匹配 `row.role === 'teammate'`，导致 `'ceo'`/`'lead'` 跳过名册并回落到第 `165-167` 行按 `node.preset === 'ceo'` 匹配任意 `depth > 0` 子节点，于是命中 `cmo-1`。

## 失败类与同类排查
- 失败类：#9 Client UI / #1 委派读模型（`tests/failure-classes.md`）。
- 同类排查：`PresenceTab`（`openMember`）进入 CMO 子会话后窗口标题同样显示 `【CEO】你是本公司的 **CMO**...`；`company-tabs.tsx:162` 经 `data.rows` 调 `openMemberAside(props.sessionId, member.id)` 漏传 `{ parentId, mode }`，导致 `one-shot` 子会话被默认当成 `'continuable'`。

## 修复方案与范围
- 在 `buildDelegationTree` / `DelegationFlowPanel` / `DagTab` 接入 `agentTeam.members` 按子会话 ID 反查真实成员角色名（`cmo`、`vp-eng` 等），覆盖继承的 `'ceo'` 预设用于徽标展示与优先可读标签。
- 在 `DagTab.inspectAssignee` 中把 `'ceo'`/`'lead'` 从 `depth > 0` 子节点回落匹配中排除（或跳转 Lead 自身而非子节点）。
- 补回归单测覆盖 `spawn_teammate` 继承 `agentPreset: 'ceo'` 场景。
- 不改 `vendor/dsh/`。

## 已修判定
「作战室 → 依赖图」中每个 `spawn_teammate` 成员行显示其真实职能徽标与清晰角色标签，点击 Lead/CEO 归属任务不再错开 CMO 子代理会话。

## 修复证据

- 改动面：`packages/company-pack/src/lib/delegation/delegation-tree.ts`、`packages/company-pack/src/client/tabs/company-tabs.tsx`
- 红：`pnpm test tests/lib/delegation/delegation-tree.spec.ts`（回退到修复前源码后实跑：本批失败）
- 绿：`pnpm test tests/lib/delegation/delegation-tree.spec.ts`（修复后同命令实跑通过）
- 提交：commit 6e125dd3
