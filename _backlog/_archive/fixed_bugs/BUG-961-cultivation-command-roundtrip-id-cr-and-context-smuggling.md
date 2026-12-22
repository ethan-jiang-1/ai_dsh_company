---
status: 已修
severity: P2
opened: 2026-12-22
---

# BUG-961：isSafeRecordId 允许空格与 --、rejectLine 保留裸 \r、--context= 可参数走私

> 严重级别：P2（次要）｜发现：2026-12-22｜状态：已修（175ea0ef）｜授权：用户 2026-12-22「set up goal 静默自主推进，直到所有bug全部修复」｜审查：agent — 自查 + 全量 cultivation client 263/30 passed 与 typecheck 绿
>
> **留痕**：commit 175ea0ef

## 症状
1) `isSafeRecordId` 接受 `"my record"` / `"--help"`，但命令解析器按空白拆分且拒 `--`；2) `rejectLine` 仅按 `\n` 拆行保留 `\r`，Host 删 `\r` 把 `line1\rline2` 粘成 `line1line2`；3) `contextToken` 原样拼入 `--context=` 可注入 `--work=injected`；4) `verifyLine`/`dutyCorrectLine` 跳过空值校验。

## 运行面
client / host（``（L）；`client/contract/cultivation-actions.ts:151-188,227-235,262-265`）

## 复现
```sh
pnpm exec tsx runtime/tmp/round5/verify-batch1.ts
# 输出：
# B8 isSafeRecordId: true true
# B10 rejectLine CR: {"ok":true,"line":"/cultivation reject r1 :: line1\rline2"}
# B11 context smuggling: { ok: true, line: '/cultivation correct --context=tok --work=injected real :: body' }
# B11 verifyLine empty / dutyCorrectLine blank: /cultivation verify r1 pass /cultivation duty-correct duty-1 :: 
```

## 根因与证据
Client 命令构造器未按 Host 解析文法转义或拒绝不兼容字符与空参数。

## 失败类与同类排查
ParseGap / 命令参数走私（RE-31 Ch.02 & RE-51 Ch.03）。

## 修复方案与范围
统一规范化 `\r\n`/`\r`；`contextToken` 禁空白与控制字符；对不兼容 ID、`verifyLine` 空证据、`dutyCorrectLine` 空白文本做前置拒绝。

## 已修判定
上述四类输入均在 Client 构造端被正确归一化或拒绝，无法走私额外 flag。

## 修复证据

- 改动面：`packages/company-pack/src/client/contract/cultivation-actions.ts`
- 红：修复前 `pnpm exec vitest run tests/client/cultivation/cultivation-actions.spec.ts` BUG-961 保留裸 CR 与参数走私
- 绿：压平 CR 与拒空白/控制字符 token 后 `pnpm exec vitest run tests/client/cultivation/cultivation-actions.spec.ts` 绿
- 提交：commit 175ea0ef
