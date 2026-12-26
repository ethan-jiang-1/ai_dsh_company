---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1190：company.md 读至 200 行上限（eof=false）无截断提示 → 半份底牌当完整显示

> 严重级别：P1（静默丢内容：底牌被 200 行截断后仍当完整渲染，用户看不到任何「截断」提示）｜发现：2026-12-27｜状态：已修（8a4e7ea1）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 8a4e7ea1）— PASS（首轮 1 blocker 修复后复验 BLOCKER=0；4 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) C-08
>
> **留痕**：commit 8a4e7ea1c7975c73dac708a05f7e4b836a73ca05

## 症状

`readCompanyDoc` 返回 `{ok:true, eof:false, text:…}`（超过 `CHARTER_READ_LIMIT=200` 行）时，HQ 底牌与规矩页只渲染读到的「公司名称 Acme / 品牌展示名 Widget」，**没有任何截断提示**（/截断|truncat/ 不命中）。同页 policy-lines 有截断提示（BUG-628 修过），company.md 仍静默。

## 运行面

client UI：HQ → 底牌与规矩 → 公司底牌卡（`company-hq.tsx` 的 charter read effect）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config runtime/tmp/hunt-hq-vitest.config.ts runtime/tmp/hunt-hq-candidate2.spec.tsx -t "charter read truncation"
# 1 failed（断言正确行为）：expected '…公司名称Acme品牌展示名Widget…' to match /截断|truncat/i
# stdout: HAS TRUNCATION NOTICE: false
```

## 根因与证据

- `packages/company-pack/src/client/ux/company-hq.tsx:715-733`：只取 `companyRes.ok ? parseCompanyCharter(...) : null`，**完全没读 `companyRes.eof`**。
- `CharterLoadState`（`hq-state.ts:16-25`）没有 charter 截断字段；`read-limits.ts:22` 的 `CHARTER_READ_LIMIT=200` 已截。
- 同结构的 policy 有 `policyFileTruncated` 并在 :1905-1913 渲染。

## 失败类与同类排查

失败类 9（client UI）。同类：所有 `WorkspaceTextRead.eof` 消费者（catalog / ledger / policy / charter）；charter 是最后一个缺的。去重：BUG-628 是 policy 截断，这是 charter 的同一类缺口。

## 最低层下沉

最低层 = client Slot 级组件测试（readCompanyDoc → eof:false）。载体：`tests/client/ux/company-hq.spec.ts` 同级。

## 修复方案与范围

`CharterLoadState` 增 `charterTruncated` 字段（带 scopeKey），读取时把 `companyRes.ok && !companyRes.eof` 带进来，在底牌卡渲染一行）；补 >200 行的组件 spec；不动 read limit 本身。

## 已修判定

eof:false 的 company.md → DOM 出现「截断/超过读取上限」提示，不从半份内容当完整；eof:true 不出现提示（负控）。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/ux/hq-state.ts`、`tests/client/ux/company-hq.spec.ts`、`tests/client/ux/hq-state-machine.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1190 的回归测试）运行 `npx vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1189|BUG-1198|BUG-1194|BUG-1190|BUG-1195|BUG-1191|BUG-1185"` 实测 7 failed（其中 BUG-1190：eof=false 时无 data-hq-charter-truncated）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1189|BUG-1198|BUG-1194|BUG-1190|BUG-1195|BUG-1191|BUG-1185"` 实测 7 passed；同批 3 套 84 用例全绿，typecheck/lint 绿。
- 提交：commit 8a4e7ea1c7975c73dac708a05f7e4b836a73ca05
