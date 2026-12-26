---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1191：多节点「待你亲自回答」的 fromSeat 渲染裸 role id（`ceo`），不是本地化角色标签

> 严重级别：P2（文案/本地化不一致：其它桶/席位都走 roleText）｜发现：2026-12-27｜状态：已修（8a4e7ea1）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 8a4e7ea1）— PASS（首轮 1 blocker 修复后复验 BLOCKER=0；4 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) C-25
>
> **留痕**：commit 8a4e7ea1c7975c73dac708a05f7e4b836a73ca05

## 症状

multi-node 的 HQ 要务 → `[data-hq-bucket="pending-questions"]` 第一桶的 Tag 拿 `item.fromSeat ?? t('hq.fourBuckets.bucket1')` 直接显示：`待你亲自回答ceoNeed owner pricing approval进入会话`。en 界面同样显示裸 `ceo`。bucket 3 的 fromLabel 已用 `isRoleId(...) ? roleText(...)`。

## 运行面

client UI：HQ 要务 → 四桶 → 第 1 桶（pending-questions）的 fromSeat Tag（`company-hq.tsx:1349`）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config runtime/tmp/hunt-hq-vitest.config.ts runtime/tmp/hunt-hq-candidate2.spec.tsx -t "bucket 1 fromSeat"
# 1 failed（断言正确行为）：expected '待你亲自回答ceoNeed owner pricing approval进入会话' to contain 'CEO'
```

## 根因与证据

`packages/company-pack/src/client/ux/company-hq.tsx:1349`：`<Tag tone="warning">{item.fromSeat ?? t('hq.fourBuckets.bucket1')}</Tag>` — 未做 `isRoleId`/`roleText` 转换（同文件 bucket 3 已处理）。

## 失败类与同类排查

失败类 9（client UI / i18n）。同类：`fromSeat` 在四桶里的每一处消费；纯措辞不影响功能。去重：无。

## 最低层下沉

最低层 = client Slot 级组件测试（现有 `hunt-hq-candidate2.spec.tsx` 的 bucket1 harness）。载体同 `company-hq.spec.ts`。

## 修复方案与范围

`isRoleId(item.fromSeat) ? roleText(item.fromSeat, 'label', t) : (item.fromSeat ?? t(...))`；en/zh 各测一遍。

## 已修判定

同一 DOM 文本包含 `CEO`（不再含小写 `ceo` 作 fromSeat 标签）。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`、`tests/client/ux/company-hq.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1191 的回归测试）运行 `npx vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1189|BUG-1198|BUG-1194|BUG-1190|BUG-1195|BUG-1191|BUG-1185"` 实测 7 failed（其中 BUG-1191：bucket1 fromSeat 显示裸 ceo）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/company-hub-tabs.spec.ts -t "BUG-1189|BUG-1198|BUG-1194|BUG-1190|BUG-1195|BUG-1191|BUG-1185"` 实测 7 passed；同批 3 套 84 用例全绿，typecheck/lint 绿。
- 提交：commit 8a4e7ea1c7975c73dac708a05f7e4b836a73ca05
