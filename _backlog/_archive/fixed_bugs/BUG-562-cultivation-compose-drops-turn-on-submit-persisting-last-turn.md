---
status: 已修
severity: P1
opened: 2026-12-05
---

# BUG-562：`CultivationCompose` 提交时丢失 `context.ref.turn`，消息级培养预览第 N 轮却把最后一轮落盘

> 严重级别：P1（重要）｜发现：2026-12-05｜状态：已修
>
> **留痕**：commit d5df99ea
> 审查：agent — 独立只读盲审两轮（policy §P5 四问；阻断全部清零，见 `_backlog/bugs/README.md` 批次核验）

## 症状
在多轮会话的早期助手消息下点击「纠正 / 沉淀方法」（`AssistantCultivateAction`），`CultivationCompose` 界面准确预览第 1 轮对话内容（显示「第 1 轮」与 Turn 1 摘要）。然而点击「记下来」提交后，Host 实际写入 `.dsh-company/cultivation/records/<id>.md` 的背景摘要却是该会话的**最后一轮**（如第 2 轮），静默张冠李戴。

影响面：`host+client`（`AssistantCultivateAction` → `CultivationCompose` → Host `readSessionContext`）。

## 运行面
`client` + `host`（`packages/company-pack/src/client/cultivation/CultivationCompose.tsx`、`host/cultivation/cultivation-context-read.ts`）。

## 复现
```sh
node --import tsx/esm -e "
import { Context } from '@deepseek-ai/cordis';
import { readContext } from './packages/company-pack/src/host/cultivation/cultivation-context-read.ts';
const events = [
  { type: 'turn/start', time: '2026-12-01T01:00:00Z', data: { turn: 1 } },
  { type: 'user/message', time: '2026-12-01T01:00:01Z', data: { turn: 1, source: { kind: 'user' }, content: [{ type: 'text', text: 'Q1' }] } },
  { type: 'assistant/message', time: '2026-12-01T01:00:02Z', data: { turn: 1, message: { id: 'm1', content: [{ type: 'text', text: 'EARLIER TURN 1 ANSWER' }] } } },
  { type: 'turn/start', time: '2026-12-01T02:00:00Z', data: { turn: 2 } },
  { type: 'user/message', time: '2026-12-01T02:00:01Z', data: { turn: 2, source: { kind: 'user' }, content: [{ type: 'text', text: 'Q2' }] } },
  { type: 'assistant/message', time: '2026-12-01T02:00:02Z', data: { turn: 2, message: { id: 'm2', content: [{ type: 'text', text: 'LATER TURN 2 ANSWER' }] } } },
];
const ctx = new Context();
ctx.provide('sessionQuery', { observeSession: async () => ({ header: { id: 's1', agentPreset: 'ceo' }, events }) });
// CultivationCompose.cardFromSession strips turn from ref before submit, sending { kind: 'session', id: 's1', label: 'CEO' } without turn:
const hostRead = await readContext(ctx, '/ws', { kind: 'session', id: 's1', label: 'CEO' });
console.log(JSON.stringify(hostRead.context));
if (hostRead.context.turn !== 1) process.exit(1);
"
```

关键输出（exit 1；且经 `CultivationCompose` 真实 React 渲染 + 点击「记下来」实测提交 `--context` 解码后 `items[0].turn === undefined`，预览为 `EARLIER TURN 1 ANSWER`、Host 读取 `turn: 2` / `LATER TURN 2 ANSWER`）：
```json
{"kind":"session","id":"s1","label":"CEO","turn":2,"excerpt":"...\nLATER TURN 2 ANSWER"}
```

## 根因与证据
1. `packages/company-pack/src/client/cultivation/CultivationCompose.tsx:73-83` 的 `cardFromSession` 仅把 `turn` 存在 `ComposeContextCard.turn` 上，未写入 `ref`（仍保留 `ref: row.ref`）。
2. `CultivationCompose.tsx:341-346` 提交时仅编码 `items: [context.ref]`，导致 `ref.turn === undefined`。
3. `packages/company-pack/src/host/cultivation/cultivation-context-read.ts:85`（`readSessionContext`）调用 `pickSessionTurn(observation.events, ref.turn, lang)`，在 `ref.turn === undefined` 时回退取最后一轮（Turn 2）。

## 失败类与同类排查
- 失败类：#9 Client UI / Host-Client 数据契约（`tests/failure-classes.md`）。
- 同类排查：通过 `CultivationContextPicker` 手动选中特定会话背景并在提交前产生新轮次时，同样因 `cardFromSession` 丢 `turn` 而读到后续最新轮（注：`lib/cultivation/cultivation-context.ts:157-160` 早已支持校验非负整数 `ref.turn`）。

## 修复方案与范围
- 在 `CultivationCompose.tsx:73-83` 的 `cardFromSession` 中把 `turn` 写入 `ref`（`ref: turn === undefined ? row.ref : { ...row.ref, turn }`），确保 Host 落盘与前端预览严格同轮。
- 在 `tests/client/cultivation/` 新增多轮消息触发培养提交 `--context` 含 `turn` 的端到端断言。
- 不改 `vendor/dsh/`。

## 已修判定
从多轮会话的第 1 轮消息点击「纠正 / 沉淀方法」并提交后，解码 `--context` 携带 `turn: 1`，Host `readContext` 读取并落盘的内容与前端预览完全一致。

## 修复证据

- 改动面：`packages/company-pack/src/client/cultivation/CultivationCompose.tsx`
- 红：`pnpm test tests/client/cultivation/cultivation-compose-context.spec.ts`（回退到修复前源码后实跑：本批失败）
- 绿：`pnpm test tests/client/cultivation/cultivation-compose-context.spec.ts`（修复后同命令实跑通过）
- 提交：commit d5df99ea
