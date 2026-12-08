---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-643：种盘子检查用「按标题找卡片再点」进会话——与 `--audit-layout` 合跑时列表变长/虚拟化，点击只能超时（该组合档永久红）

> 严重级别：P2（车道组合档失效：正确的功能被"点不到"判成失败）｜发现：2026-12-09｜状态：已修｜审查：agent — 四档车道
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `09a5d3cf`（种盘子检查改走搜索定位）

## 症状

`ui-scene --isolated --seeded --audit-layout` 恒红：

```
SEEDED FAIL seeded-escape-world 异常: locator.click: Timeout 5000ms exceeded.
  - waiting for getByText('已中断 MRD 委派现场').first()
```

单独跑 `--seeded` 或单独跑 `--audit-layout` 都绿——只有两档合跑时红。

## 运行面

`checks/lanes/ui-scene.entry.ts`（seeded 子检查的 2c/2d/5 三处"点开会话卡"）。

## 复现

```sh
pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --audit-layout
```

## 根因与证据

`--audit-layout` 会让入口额外写 2 张 demo 会话（`DEMO_SESSIONS` 分支，BUG-634 起与写盘条件同源），侧栏列表因此从 5 行变 7 行；
种盘子检查仍用 `getByText(标题).click()` 直点目标卡——卡片被滚出可视区/虚拟化后**不在 DOM 里**，Playwright 既找不到也滚不到，只能超时。

旁证（同因三处）：2c `interruptedCeo`、2d `deliveredBlocked`、末尾"返回会话"都用了同一句按标题直点；
把超时从 5s 提到 8s 仍红（不是慢，是元素不存在）。

## 失败类与同类排查

- 失败类：#6 工具链（组合档状态假设）、#11 探索→下沉（把"点不到"当成产品失败）。
- 同类排查：BUG-634（截图档 Phase B 前置）、BUG-642（审计会话挑选）都是"页面状态与判据假设不一致"，
  本卡是第三个：列表长度变化导致目标不在渲染窗口。

## 修复方案与范围

新增 `clickSeededSession(page, title)`：先用侧栏**会话搜索框**（`搜索会话名称` / `Search sessions`）把目标筛出来，
再点、再清空搜索；没有搜索框时退回直接点。2c / 2d / 末尾"返回会话"三处统一走它。
零 `vendor/dsh/` 改动。

## 已修判定

- `pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --audit-layout` → ALL PASS（ZH、EN 两档）；
- `--isolated --seeded`、`--seeded --lang en`、`--isolated --audit-layout --slash-check` 三档仍 ALL PASS（无回归）；
- 单测守卫：搜索优先 + 三处调用点（源码形状）。

## 修复证据

- 改动面：`checks/lanes/ui-scene.entry.ts`、`tests/tools/ui-scene-seeded-session-click.spec.ts`
- 红：`pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --audit-layout`
- 绿：`pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --audit-layout`
- 提交：commit 09a5d3cf

红 = 修复前该组合档 `SEEDED FAIL seeded-escape-world 异常: locator.click: Timeout`（等 `getByText('已中断 MRD 委派现场')`），
把超时从 5s 提到 8s 仍红（目标卡不在 DOM，不是慢）；绿 = 同档 **ZH/EN 两语言 ALL PASS**。
无回归：`--isolated --seeded`、`--seeded --lang en`、`--isolated --audit-layout --slash-check` 三档仍 ALL PASS；
`pnpm test` 342 文件 3558 用例、typecheck/lint/dup、`verify` 全绿。
