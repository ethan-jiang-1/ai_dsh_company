---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-500：`collectSessionTurns` 仅认 `typeof event.time === 'string'`，丢弃真实 DSH v4 数值时间戳 `at`

> 严重级别：P2（中等）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit 08ca1ed5

## 症状

尽管 [cultivation-context.ts:406-409](../../../packages/company-pack/src/lib/cultivation/cultivation-context.ts#L406-L409) 定义的 `SessionEventLike` 类型接口明确声明 `readonly time?: string | number`，`collectSessionTurns`（第 448 与 460 行）在抽取会话轮次时间 `entry.at` 时只判断 `if (typeof event.time === 'string')`。在真实 DSH v4 会话事件流中 `event.time` 均为数值毫秒时间戳（number），导致从真实会话产生的培养上下文 `at` 全部丢失为 `undefined`（UI 背景卡片无法展示该轮时间）。

## 运行面

`lib`（`packages/company-pack/src/lib/cultivation/cultivation-context.ts`）。

## 复现

```sh
pnpm exec tsx -e "
import { pickSessionTurn } from './packages/company-pack/src/lib/cultivation/cultivation-context.ts';
console.log(pickSessionTurn([
  { type: 'turn/start', data: { turn: 1 } },
  { type: 'user/message', time: 1787472000196, data: { turn: 1, source: { kind: 'user' }, content: [{ type: 'text', text: 'hi' }] } },
], 1, 'zh'));
"
```

输出对象缺失 `at`（而只有测试造假数据传入 ISO 字符串 `time` 时才有 `at`）。

## 根因与证据

[cultivation-context.ts:448, 460](../../../packages/company-pack/src/lib/cultivation/cultivation-context.ts#L448) 只检查 `typeof event.time === 'string'`，漏掉了 `typeof event.time === 'number' && Number.isFinite(event.time)` 转为 `new Date(event.time).toISOString()` 的分支。

## 失败类与同类排查

- 失败类：**测试替身喂字符串时间戳掩盖真实 DSH v4 事件流数值时间戳**。
- 同类排查：客户端 `snapshot` 与 host `observeSession` 共用 `collectSessionTurns`，修此处即两处受益。

## 修复方案与范围

- 抽出 `eventTimeIso(time: unknown): string | undefined` helper 统一兼容 ISO 字符串与有限毫秒数值时间戳，补全真实数字 `event.time` 单测。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/cultivation/cultivation-context.ts`
- 红：`collectSessionTurns` 仅接受字符串时间戳而静默丢弃真实 v4 数值时间戳 `at`；运行 `npx vitest run tests/client/cultivation/cultivation-context.spec.ts` 中 `BUG-500` 相关断言红
- 绿：补充 `eventTimeIso` 将毫秒数值时间戳规范化为 ISO 字符串并按此排序取轮；同一命令 `npx vitest run tests/client/cultivation/cultivation-context.spec.ts` 全绿
- 提交：commit 08ca1ed5
