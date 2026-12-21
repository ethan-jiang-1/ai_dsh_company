---
status: 已修
severity: P2
opened: 2026-12-21
---
# BUG-913：projectContextSessions 只查直接 parentId 是否归档——已归档子代理的孙代仍进培养背景候选

> 严重级别：P2（次要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 072224e6c4b48ea33db0b83ed06687cb52044fd1

## 症状
`projectContextSessions` 的归档过滤只判 `row.origin === 'subagent' && archivedIds.has(row.parentId)`。一个子代理的父会话（子代理）已归档时，它的孙代（`parentId` 指向那个已归档子代理）仍留在候选里：实跑 `rows` 中 gp 已归档（`archivedIds = {gp}`），但 p（parentId gp）与 c（parentId p）都出现，只有 p 被直接过滤掉…… 实测候选 = ['cur', 'c']。

## 运行面
`client`（`packages/company-pack/src/client/contract/cultivation-context-data.ts:231-237`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { projectContextSessions } from './packages/company-pack/src/client/contract/cultivation-context-data.ts'
const rows = [
  { sessionId: 'cur', cwd: '/ws', title: 'cur', updatedAt: 100 },
  { sessionId: 'gp', cwd: '/ws', title: 'gp', origin: 'subagent', parentId: 'cur', updatedAt: 99 },
  { sessionId: 'p', cwd: '/ws', title: 'p', origin: 'subagent', parentId: 'gp', updatedAt: 98 },
  { sessionId: 'c', cwd: '/ws', title: 'c', origin: 'subagent', parentId: 'p', updatedAt: 97 },
]
const res = projectContextSessions(rows, 'cur', undefined, 'zh', new Set(['gp']))
console.log('candidates:', res.items.map(i => i.sessionId))
EOF
```
实跑输出：
```text
candidates: [ 'cur', 'c' ]
```

## 根因与证据
- `packages/company-pack/src/client/contract/cultivation-context-data.ts:231-237`：`if (row.origin === 'subagent' && row.parentId !== undefined && archivedIds?.has(row.parentId) === true) return false` —— 只看直接 parentId。
- 孙代 c 的 parentId=p 不在 archivedIds，而 p 的 parentId=gp 才在。归档过滤不沿 parent 链上溯。
- 同文件 `rowCwdOf` 是沿 parent 链走并带 visited 集合的（`:196-207`），可复用。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#1`（纯逻辑）与 `#9`（client UI）。

- 同类排查：`collectNonCompanySessionIds`（workspace-text）也是直接 parent 判据（archived）。属第二轮 plan §6 末 P2 候选，本轮实跑确认。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：把「parent 链上任一祖先已归档」统一成一个 helper（沿 parent 上溯 + visited 防环），两处候选过滤共用；补「已归档祖先的孙代被过滤」的 spec。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否（边界修复型）**。

## 已修判定
- 上述复现 candidates 只剩 ['cur']；未归档链的孙代仍保留。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/cultivation-context-data.ts`、`tests/client/cultivation/cultivation-context-data.spec.ts`
- 红：修复前 `pnpm test tests/client/cultivation/cultivation-context-data.spec.ts` 的 BUG-913 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/client/cultivation/cultivation-context-data.spec.ts` 通过（绿）。
- 提交：commit 072224e6c4b48ea33db0b83ed06687cb52044fd1
