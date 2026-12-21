---
status: 已修
severity: P2
opened: 2026-12-21
---
# BUG-905：pickSelfSeatSession 在 primaryCwd 已知而 self 会话行 cwd 缺失时返回 undefined——BUG-892 的收紧把可用的 self 会话也挡掉

> 严重级别：P2（次要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit bbf71c985c270b767b4ce065f91aa995897b9cab

## 症状
`pickSelfSeatSession(matches, primaryCwd)` 在 `primaryCwd !== undefined` 时只 `matches.find(row => row.cwd === primaryCwd)`，没有回退。若 self 席位的候选行 `cwd` 为 undefined（session summary 的 `cwd?` 是可选字段，旧行/摘要缺 cwd），返回值是 undefined——此前 `matches.find(...) ?? matches[0]` 至少能拿到 `matches[0]`。结果 `selfSessionId` 变 undefined → HQ Bucket 3 的采纳/拒绝按钮失去目标会话。

## 运行面
`client`（`packages/company-pack/src/client/contract/workspace-text.ts:609-615`；消费 `client/ux/company-hq.tsx:1060-1068`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { pickSelfSeatSession } from './packages/company-pack/src/client/contract/workspace-text.ts'
console.log('primaryCwd known, match cwd undefined ->', pickSelfSeatSession([{ id: 's1' }], '/ws/a'))
console.log('primaryCwd unknown ->', pickSelfSeatSession([{ id: 's1' }], undefined)?.id)
EOF
```
实跑输出：
```text
primaryCwd known, match cwd undefined -> undefined
primaryCwd unknown -> s1
```

## 根因与证据
- `packages/company-pack/src/client/contract/workspace-text.ts:609-615`：`if (primaryCwd === undefined) return matches[0]; return matches.find(row => row.cwd === primaryCwd)`。
- `company-hq.tsx:1060-1068` 的 `selfSessionId` 直接用这个返回值；返回 undefined 时 Bucket 3 的采纳/拒绝没有目标。
- `sessionSummaryList` 的行类型 `cwd?: string`（`company-hq.tsx:386-410`）——cwd 可缺。BUG-892 修的是「已知 primaryCwd 时不得跨 cwd 回落」，没有保留「cwd 未知的行」这一支。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#9`（client UI）与 `#1`（纯逻辑）。

- 同类排查：同文件 `pickPrimarySession` 的兜底是 `pool[0]`；`filterLivePendingByWorkspace` 把「cwd 未知」当可接受（`typeof itemCwd !== 'string' || ...`）——口径不一致。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：只在行有 cwd 时按 primaryCwd 过滤（`row.cwd === undefined || row.cwd === primaryCwd`），或回退到 `matches[0]` 且其 cwd 已知且相等；补「cwd 缺失的 self 行仍可选」的 spec。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否（边界修复型）**。

## 已修判定
- 上述复现第一行返回 `s1`（而不是 undefined）；跨 cwd 的匹配仍被挡住。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/workspace-text.ts`、`tests/client/contract/workspace-text.spec.ts`
- 红：修复前 `pnpm test tests/client/contract/workspace-text.spec.ts` 的 BUG-905 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/client/contract/workspace-text.spec.ts` 通过（绿）。
- 提交：commit bbf71c985c270b767b4ce065f91aa995897b9cab
