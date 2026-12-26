---
status: 已修
severity: P1
opened: 2026-12-27
---

# BUG-1200：待拍板行泄漏 request_signoff 的内部结构标记并忽略 displayReason（EN 界面仍中文）

> 严重级别：P1（判据分裂：同一 signoff 在 composer 是干净本地化文案，在待拍板列表是 raw 标记串；EN 界面也泄中文）｜发现：2026-12-27｜状态：已修（ab74f2f8）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 ab74f2f8）— PASS（BLOCKER=0；3 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) signoff 分支
>
> **留痕**：commit ab74f2f8e602eebd9e874494e8dca2ab9e36a493

## 症状

live pending `request_signoff` 的待拍板行（右栏 AttentionTab 的等你处理 + HQ 的待你拍板）文本是 raw 结构化串：
`高管双签：折扣线双签：重点客户年度合同要求 8.8 折，低于红线 [metric] 折扣 | 8.8 折 | 9.0 折 [stance] cfo | oppose | 毛利率 26% 低于 34% 红线`（且 160 字被 attentionSummary 截断）。
EN UI 同一行仍是中文（`Executive signoff: 折扣线双签：… [metric] … [stance] …`）。但 composer 里的 SignoffComposerCard 用的是解析后的 line/summary/detail（干净的本地化 displayReason）。两块两套判据。

## 运行面

client UI：`attention-observers.ts` 生成 attention item（approval 的 reason 源）→ HQ/右栏待拍板行；对照 `SignoffComposerCard` 的 resolveSignoffReason。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx tsx runtime/tmp/hunt-signoff-attention-e2e.ts
# what (raw field): "request_signoff: 折扣线双签：… [metric] 折扣 | 8.8 折 | 9.0 折 [stance] cfo | oppose | …"
# ZH row: 高管双签：折扣线双签：… [metric] … [stance] …
# EN row (should be English via displayReason): Executive signoff: 折扣线双签：… [metric] … [stance] …
# marker leak? true true
```

## 根因与证据

- `packages/company-pack/src/client/wiring/attention-observers.ts:80-84`：`rawReason` 先取 `interaction.reason`（有非空就用），`displayReason` 只是空 reason 时的兜底——priority 反了。:208 的 waterfall 影子观察同一写法。
- `packages/company-pack/src/lib/presence/attention.ts:157-175` 的 `buildApprovalCopy` + `:260 pendingApprovals` 把带 `[metric]…[stance]` 的 approval/asked reason 原样当文本。
- `packages/company-pack/src/client/contract/attention-format.ts:24-27` 只做 {reason} 插值，不解析 request_signoff 专用格式。
- 只有 signoff-card 的 `parseSignoffReason` 会解析；attention 行没接。
- 相关：BUG-389（displayReason precedence 在 signoff card）、BUG-1193（empty zh fallback）；不是重复。

## 失败类与同类排查

失败类 9（client UI）/ 判据分裂 + i18n。同类：所有把 `interaction.reason` 直接当展示文本的消费者（approval/asked 两种 kind）；应统一走 signoff 解析 + displayReason 选择。

## 最低层下沉

最低层 = client 纯函数/组件测试（attention-observers build → item.what；EN 断言）。载体：`tests/client/wiring/attention-observers.spec.ts` 同级。

## 修复方案与范围

对 `request_signoff` 的 approval：优先 displayReason（本地化），否则 parseSignoffReason → line/summary（保留 detail 可折叠），不要 raw `[metric]`/`[stance]` 泄漏；补 EN row 断言。非 signoff 的 approval 保持原路径。

## 已修判定

同一 live-shaped pending：待拍板行显示本地化干净文案；EN 行为英文；不含 `[metric]`/`[stance]`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/presence/attention.ts`、`packages/company-pack/src/client/wiring/attention-observers.ts`、`packages/company-pack/src/client/contract/attention-format.ts`、`tests/client/wiring/attention-observers.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1200 的回归测试）运行 `npx vitest run tests/client/wiring/attention-observers.spec.ts -t "BUG-1200"` 实测 2 failed（raw reason 泄漏 [metric]/[stance]）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/wiring/attention-observers.spec.ts -t "BUG-1200"` 实测 2 passed；同批 8 套 163 用例全绿，typecheck/lint 绿。
- 提交：commit ab74f2f8e602eebd9e874494e8dca2ab9e36a493
