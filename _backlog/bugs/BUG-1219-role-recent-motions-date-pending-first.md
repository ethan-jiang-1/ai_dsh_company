---
status: 调查中
severity: P1
opened: 2026-12-27
---

# BUG-1219：角色档案「近期参与动议」把 date-pending 排到最前，挤掉真正最新的动议

> 严重级别：P1（用户可见事实错：近期列表第一条是 pending 占位、真正最近的被 slice 掉）｜发现：2026-12-27｜状态：调查中
>
> 来源：[用户故事第三轮](../research/user-story-e2e-round3/README.md) · 缺陷总表 [2026-12-27-defect-tally](../research/user-story-e2e-round3/2026-12-27-defect-tally.md)

## 症状

角色档案的「近期参与动议」按 `row.date.localeCompare(...)` 降序取 8 条。台账里合法日期占位 `date-pending`（见 ledger.spec / work-handoff 模板）在 localeCompare 下比 `2026-…` 大，排第一；8 条上限随后把真正最旧的近期行挤出。实测 recent = a-pending@date-pending, a-09…a-03（真正最新的 a-02 被丢）。

## 运行面

client 资源面板：`company-resources.tsx` 角色档案 recentMotions 排序。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run --config _backlog/research/user-story-e2e-round3/probes/hunt-resources/vitest.config.ts _backlog/research/user-story-e2e-round3/probes/hunt-resources/role-date-pending.spec.ts --reporter=verbose
# recent = a-pending@date-pending, a-09…a-03；a-02 被丢
```

## 根因与证据

- `packages/company-pack/src/client/ux/company-resources.tsx:1483`：`.sort((left, right) => right.date.localeCompare(left.date)).slice(0, 8)`。
- `date-pending` 是 `content/generic/work-handoff.md:13` 与 tests/lib/accounting/ledger.spec.ts:69,111 认可的合法占位。

## 失败类与同类排查

失败类 1（排序 / 日期语义）。同族 BUG-1207（文件序→date 序）刚修完；本卡是 date 值里的占位边界。去重：不是 1207。

## 最低层下沉

lib/client 纯排序函数。载体：`tests/client/ux/company-resources.spec.ts`。

## 修复方案与范围

排序时空日期/pending 一律排最后（或不参与“近期”），真实日期降序、同日期原序；补 date-pending 用例。

## 已修判定

含 date-pending + 9 条真实日期：前 8 条全为真实日期的最新 8 条，pending 不出现，最旧真实日期也不挤掉新的。
