---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-642：布局审计"进哪个会话"不确定——落到 standard 会话后把 DSH 原生 `/goal` `/compact` 误判成「泄漏」，EN 审计全档不可绿

> 严重级别：P2（门禁判据落到错误会话上：只因语言不同就判红/判绿）｜发现：2026-12-09｜状态：已修｜审查：agent — EN 审计 exit 0 + 三档车道
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `3125f0ad`（审计会话挑选确定性）

## 症状

1. `cdp-probe --lang en --audit-layout` 在隔离种盘实例上稳定报
   `layer0-slash-menu: leaked engineering commands/skills ["Goal","Compact"]`，同档 zh 却通过；
2. 实测发现：**公司会话**的斜杠菜单 9 项（无 Goal/Compact，净化生效），**standard 会话** 11 项（含 `/goal` `/compact`，这是 DSH 原生面、本就该在）；
3. 审计的"点进一个会话"启发式会落到 standard 会话 ⇒ 用公司会话的判据去审 DSH 原生面，判红；zh 因为标签是「目标/压缩」而被 `forbiddenToken` 的正则同时覆盖，才偶然同红同绿难以分辨。

## 运行面

`probes/browser-visual/cdp-probe.ts`（`enterActiveSessionKeyless` 的会话挑选启发式、`layer0-slash-menu` 判据）。

## 复现

```sh
pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --lang en --keep
# 在 keep URL 上：
pnpm exec tsx probes/browser-visual/cdp-probe.ts "<url>" --evidence --lang en --audit-layout
```

修复前：`failures` 含 `layer0-slash-menu: leaked … ["Goal","Compact"]` + `sidebar-role-mark: G0 checked=0` +
`ops-live-desk … missing single-axis [data-company-hub="ops"]`（都是"没进公司会话"的连带）。
另可手工证：点 standard 会话 → 输入 `/` → 菜单 11 项含 Goal/Compact；点公司会话 → 9 项。

## 根因与证据

`enterActiveSessionKeyless` 的选择顺序是「REQ-001 之类的精确标题 → 未命名/带角色徽标的行 → 任意无黑名单行」。
第三档兜底会把 standard 会话（种子世界里排在最前）点进来；而审计的净化判据（`layer0-slash-menu`）**只对公司会话成立**——
本包按设计不接管 standard 会话的斜杠菜单。判据于是锚在"恰好点进来的那个会话"上。

## 失败类与同类排查

- 失败类：#11 探索→下沉（判据与环境状态耦合）、#6 工具链（启发式不确定）。
- 同类排查：`sidebar-role-mark`、`ops-live-desk`、`e2e-selector-heartbeat` 三组失败同因（都不在公司会话里），
  修好会话挑选后一并转绿；`--evidence-shots` 档的同类问题已由 BUG-634 的 Phase B 前置卫生覆盖。

## 修复方案与范围

`enterActiveSessionKeyless` 增加**第一档**：先挑「行内含 `[class*="wk-role-badge"]` 的公司会话」，
再走原来的精确/未命名/兜底链。零 `vendor/dsh/` 改动，不改任何产品行为。

## 已修判定

- `pnpm exec tsx probes/browser-visual/cdp-probe.ts "<seed-en-url>" --evidence --lang en --audit-layout` → exit 0、`failures: []`；
- `ui-scene --isolated --audit-layout --slash-check`（zh）仍 ALL PASS；`ui-scene --isolated --seeded`（zh）与 `--seeded --lang en` 仍 ALL PASS。
- 已知仍不支持：`--seeded` 与 `--audit-layout` 同档合跑（审计把页面留在右栏/HQ 态后 Phase B 找不到 active 会话，
  与 BUG-634 同族但属于另一条路径，见 `## 失败类与同类排查`，另卡跟进）。

## 修复证据

- 改动面：`probes/browser-visual/cdp-probe.ts`、`checks/lanes/ui-scene.entry.ts`、`tests/tools/cdp-probe-company-session-pick.spec.ts`
- 红：`pnpm exec tsx probes/browser-visual/cdp-probe.ts "<seed-en-url>" --evidence --lang en --audit-layout`
- 绿：`pnpm exec tsx probes/browser-visual/cdp-probe.ts "<seed-en-url>" --evidence --lang en --audit-layout`
- 提交：commit 3125f0ad

红 = 修复前同档 exit 1、`failures` 含 `layer0-slash-menu: leaked engineering commands/skills ["Goal","Compact"]`
以及同因的 `sidebar-role-mark: G0 checked=0` / `ops-live-desk … missing single-axis` / `e2e-selector-heartbeat …`；
绿 = 修复后同档 **exit 0、`failures: []`**，`catalog` 与 `hqTabTexts` 四空间齐全。
配套：`ui-scene --isolated --seeded`（zh）、`--seeded --lang en`、`--audit-layout --slash-check`（zh）三档 ALL PASS；
`pnpm test` 341 文件 3557 用例、typecheck/lint、`verify` 全绿。
