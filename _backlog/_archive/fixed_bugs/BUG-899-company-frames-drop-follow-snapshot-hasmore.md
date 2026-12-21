---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-899：companyFrames 丢掉 follow 快照的 hasMore——窗口外审批/问询静默消失，AttentionTab 空态仍称「暂无待你拍板」

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit bbf71c985c270b767b4ce065f91aa995897b9cab

## 症状
vendor `session/follow` 的 snapshot 带 `hasMore: boolean`（`vendor/dsh/packages/api/session-controller/src/types.ts:489` 起；默认开窗只取 50 条消息，`history.ts:26`）。`createCompanySessionAdapters` 的 `companyFrames` 把 snapshot 帧折成 `{kind:'history', events}`，**丢掉 hasMore**。AttentionTab 只用 `eventsSeen > 1000` 判截断 → hasMore=true 但 eventsSeen ≤1000 时既无截断提示，窗口外的审批/问询也静默消失；空态仍显示「暂无待你拍板的事项」。

## 运行面
`client`（`packages/company-pack/src/client/contract/company-session-adapters.ts:14-18`；消费 `client/tabs/AttentionTab.tsx:169-170,260,308`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { createCompanySessionAdapters } from './packages/company-pack/src/client/contract/company-session-adapters.ts'
const snapshot = {
  type: 'snapshot', cursor: 1, hasMore: true,
  records: [{ event: { type: 'turn/start', time: 1, seq: 1, data: {} } }],
  projections: { asOfSeq: 1, values: {} }, header: { id: 'lead-a' },
}
const remote = { follow: async function* () { yield snapshot } }
const sessions = { subagentAddress: () => undefined }
const { follow } = createCompanySessionAdapters(sessions, remote)
const frames = []
for await (const frame of follow('lead-a', new AbortController().signal)) frames.push(frame)
console.log(JSON.stringify(frames))
console.log('snapshot hasMore present in adapter output:', Object.prototype.hasOwnProperty.call(frames[0], 'hasMore'))
EOF
```
实跑输出：
```text
[{"kind":"history","events":[{"type":"turn/start","time":1,"seq":1,"data":{}}]}]
snapshot hasMore present in adapter output: false
```

## 根因与证据
- `client/contract/company-session-adapters.ts:14-18`：`companyFrames` 对 `snapshot` 帧只 yield `{ kind: 'history', events: ... }`，没有把 vendor 的 `hasMore` 透传。
- `client/tabs/AttentionTab.tsx:169-170,260,308`：截断判据只有 `eventsSeen > 1000`（以及 MAX_EVENTS），不认 snapshot 的 hasMore；空态也没有截断提示。
- vendor 类型与默认窗口：`vendor/dsh/packages/api/session-controller/src/types.ts:489` 起、`history.ts:26`（默认 50 条）。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#9`（client UI）与 `#1`（数据变换）。

- 同类排查：`companyFrames` 的 history 帧是 AttentionTab / 其它 follow 消费方共同入口；`applyStreamFrame` 的 history 分支只把 `takeBounded(events, window, 'tail').capped` 记为 dropped，同样不知道 vendor 的 hasMore。`_backlog/_archive/fixed_bugs/` 无同根因卡。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：`companyFrames` 的 history 帧保留 `hasMore`（并在 type 里声明）；AttentionTab 把 hasMore 当截断信号，在列表/空态给明确提示；补「snapshot.hasMore=true → 有截断提示」的静态渲染负例。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**。

## 已修判定
- 上述复现的 adapter 输出含 `hasMore: true`；AttentionTab 在 hasMore=true 时不再显示「暂无待你拍板」的空态。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/company-session-adapters.ts`、`packages/company-pack/src/client/tabs/AttentionTab.tsx`、`packages/company-pack/src/lib/presence/presence.ts`、`tests/client/wiring/company-session-adapters.spec.ts`
- 红：修复前 `pnpm test tests/client/wiring/company-session-adapters.spec.ts` 的 BUG-899 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/client/wiring/company-session-adapters.spec.ts` 通过（绿）。
- 提交：commit bbf71c985c270b767b4ce065f91aa995897b9cab
