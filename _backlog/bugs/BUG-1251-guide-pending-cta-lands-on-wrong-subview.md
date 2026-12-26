---
status: 调查中
severity: P1
opened: 2026-12-27
---

# BUG-1251：今日案头「立即处理」只 openTab(company-ops) 不选 attention 子视图 → 落在别的子视图上

> 严重级别：P1（入口指错：待办 CTA 打开后看不到待办）｜发现：2026-12-27｜状态：调查中
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

company-guide 的 pending CTA（:292）只调 `openEntry('company-ops')`（openEntry 见 :244-248），没有像其它 attention 入口那样 `hubStore.select('ops','attention')`。hubStore 默认 ops='presence'；LiveMatterDesk 只有 hubSection==='attention' 才滚到 blocker（live-matter-desk.tsx:576-593）。所以先点过 turn-tail「查看作战室」或 Alt+Shift+1（presence）后，再从 guide 点「立即处理」→ 打开的是之前的子视图，看不到待办。

## 运行面

client 今日案头 guide 的 pending CTA → hubStore.select。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)"
sed -n '287,296p' packages/company-pack/src/client/ux/company-guide.tsx
grep -n "hubStore?.select('ops', 'attention')" packages/company-pack/src/client/ux/register-s1-ux.ts
# guide 无 hubStore injection；其它入口都 select('ops','attention')
```

## 根因与证据

- `packages/company-pack/src/client/ux/company-guide.tsx:292`（openEntry('company-ops')）、`:244-248`（openEntry 不 select）。
- 对照 `register-s1-ux.ts:240-242`、`company-triggers-shortcuts.ts:174-176` 的入口均先 select('ops','attention')。
- `hub-subview-store.ts:26-31` 默认 ops='presence'。

## 失败类与同类排查

失败类 9（入口状态不同步）。去重：无。

## 最低层下沉

client guide 交互 + store。载体：`tests/client/ux/company-guide.spec.ts`。

## 修复方案与范围

guide 获得 hubStore（或注入 selectAttention）；CTA 先选 attention 子视图再 openTab。

## 已修判定

在 presence 子视图时点 guide pending CTA → ops 打开在 attention，待办行可见。
