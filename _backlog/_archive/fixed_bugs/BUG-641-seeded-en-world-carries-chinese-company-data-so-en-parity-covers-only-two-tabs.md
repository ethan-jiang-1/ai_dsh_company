---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-641：`--lang en` 种盘世界仍写中文公司底牌，且 EN 清洁度只抓 2 个页签 —— 同一实例的 HQ「底牌与规矩」实测 440 个汉字却全绿

> 严重级别：P2（门禁假绿：EN parity 声称覆盖不全 + 种子数据语言失真）｜发现：2026-12-09｜状态：已修｜审查：agent — 三档车道 + 单测守卫
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `317e9536`（EN 种盘底牌与清洁度覆盖）

## 症状

1. `ui-scene --isolated --seeded --lang en` 打印「en 页面无中文残留（**2 个页签/HQ 视图**）」并 ALL PASS；
2. 但同一隔离实例里，HQ「底牌与规矩」实测 **440 个中文字符**（`红线 01…28` 与公司名「梦之队（样例）」）——因为种子文件 `company.md` / `policy-lines.md` 无论 `--lang` 都写中文；
3. 默认 EN 档不跑 `--audit-layout`，`hqTabTexts` 为空 ⇒ EN 检查实际只覆盖 `tabTexts`（作战室/档案室两页内容），HQ 四个空间一个都没进判据。括号里的「HQ 视图」是空的。

## 运行面

`checks/lanes/ui-scene.entry.ts`（种盘产物写入 + EN 清洁度判据 + seeded 子检查）、`tools/drivers/seed-session.ts`（新增语言感知的底牌构建）。

## 复现

```sh
pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --lang en --keep
# 用 cdp-probe 在同一个 URL 上再跑一次审计，读 hqTabTexts：
pnpm exec tsx probes/browser-visual/cdp-probe.ts "<keep URL>" --evidence --lang en --audit-layout
```

修复前：`hqTabTexts["Charter & Rules"]` 含 440 个 CJK 字符、`layoutAudit.failures` 为空、车道在另一处打印「2 个页签」全绿。

## 根因与证据

- 种子侧：`SEEDED` 分支硬编码中文 `company.md`（旧版中文键，BUG-592 兼容用）与 28 条中文红线（BUG-628 压测用），与 `LANG` 无关；
- 判据侧：EN 检查的 `texts` = `verdict.tabTexts`（`--texts` 才有）+ `verdict.hqTabTexts`（**只有 `--audit-layout` 才抓**）。默认 EN 档不传 `--audit-layout` ⇒ HQ 文本恒空。
- 两条叠加 = 「EN 清洁度」只对两个页签成立，却被读成整页断言。

## 失败类与同类排查

- 失败类：#11 探索→下沉（门禁绿在未覆盖的世界上）、#6 工具链（种子保真）。
- 同类排查：`--seeded --lang en`（本卡）、`--isolated --lang en`（空壳盘，无底牌文件，不受影响）、`--seeded`（zh，底牌语言一致，不受影响）。

## 修复方案与范围

1. `seed-session` 新增 `buildSeededCompanyKb(lang)`：EN 给英文键 `company: Dream Team (sample)` + `sample: true` + 28 条 `Red line NN`；zh 保留原中文键（BUG-592 覆盖仍在 zh 档）。车道按 `LANG` 选；
2. 车道 EN 档在 seeded 子检查里**实测抓 HQ 四空间文本**（Briefing / Outcomes / Charter & Rules / Executive Bench），并入 EN 清洁度判据（`HQ:*`）；
3. 底牌断言语义随语言走（`Dream Team (sample)` / `Red line 24`）。

零 `vendor/dsh/` 改动。

## 已修判定

- `--isolated --seeded --lang en` 输出「en 页面无中文残留（**6 个页签/HQ 视图**）」且 ALL PASS（HQ 四空间进入判据）；
- 同一实例用 `cdp-probe --audit-layout --lang en` 复核：`hqTabTexts` 四个空间 CJK 字符数 **0**；
- `--isolated --seeded`（zh）与 `--audit-layout --slash-check` 仍 ALL PASS（zh 底牌断言未被削弱）。

## 修复证据

- 改动面：`tools/lib/session/seeded-company-kb.ts`、`checks/lanes/ui-scene.entry.ts`、`tests/tools/seed-session.spec.ts`
- 红：`pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --lang en`
- 绿：`pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --lang en`
- 提交：commit 317e9536

红 = 修复前车道打印「en 页面无中文残留（**2 个页签/HQ 视图**）」且全绿，而同一实例用
`cdp-probe --audit-layout --lang en` 读到的 `hqTabTexts["Charter & Rules"]` 有 **440** 个 CJK 字符
（中文底牌数据）；修复后同档打印「**6 个页签/HQ 视图**」且 ALL PASS，HQ 四空间 CJK = 0。
配套：`--isolated --seeded`（zh）与 `--audit-layout --slash-check` 仍 ALL PASS；`pnpm test` 340 文件 3556 用例、
typecheck/lint/dup、`verify` 全绿。
