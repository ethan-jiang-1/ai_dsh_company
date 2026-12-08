---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-646：BUG-641 把 EN 清洁度扩到 HQ 四空间后，CI 的 EN 档仍跑不抓 HQ 文本的两视图档——覆盖修复没吃到门禁上

> 严重级别：P2（安全网弱于声称：本地能跑到 10 视图，CI 只跑 2 视图）｜发现：2026-12-09｜状态：已修｜审查：agent — 三档实跑 + 守卫
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `dd47c862`（CI EN 档升级三档组合）

## 症状

CI 与 fresh-clone 的 EN 档都是 `ui-scene.entry.ts --isolated --seeded --lang en`。
该档不传 `--audit-layout`，cdp-probe 的 `hqTabTexts` 因此为空，EN 清洁度只覆盖 `tabTexts`（作战室/档案室两个页签）——
**HQ 四个空间一个都不进判据**。而 BUG-641 已经在「种盘子检查」里补了 HQ 实测抓取，本地跑
`--seeded --audit-layout --lang en` 可得 **10 个页签/HQ 视图**全覆盖。

## 运行面

`.github/workflows/ci.yml`、`.github/workflows/fresh-clone.yml`（`ui-scene` 调用行）。

## 复现

```sh
grep -n "ui-scene.entry.ts --isolated" .github/workflows/*.yml
pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --lang en          # 2 个页签/HQ 视图
pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --audit-layout --lang en  # 10 个
```

## 根因与证据

BUG-641 修的是**判据**（把 HQ 四空间并入 EN 清洁度）与**种子数据语言**，但没同步**调用方**：CI 的两行仍停在旧档。
判据侧能力（`seededEnHqTexts`）与审计侧能力（`hqTabTexts`）都在，只差把组合档写进 CI。

实测：同一天在隔离种盘实例上跑三档组合 → ALL PASS，日志 `en 页面无中文残留（10 个页签/HQ 视图）`；
两视图档 → `（2 个页签/HQ 视图）`。

## 失败类与同类排查

- 失败类：#11 探索→下沉（修了判据却没接到门禁上，能力空转）、#6 工具链。
- 同类排查：`--seeded --audit-layout`（zh）同样不在 CI 里，但它已在本地四档回归清单中（BUG-643 收口时验过）；
  本卡只把 EN 档升级为三档组合，避免 CI 时长无谓翻倍。

## 修复方案与范围

两个 workflow 的 EN 档改为 `--seeded --audit-layout --lang en`；注释同步说明三档；新增具名守卫
`tests/repo/ci-en-lane-coverage.spec.ts`。零 `vendor/dsh/` 改动、零产品行为变化。

## 已修判定

- 守卫断言两个 workflow 都含三档组合；
- 本地实跑同档 ALL PASS（10 视图），zh 两档（`--audit-layout --slash-check`、`--seeded`）不受影响；
- `pnpm typecheck` / `lint` / `dup` / `test` / `verify` 全绿。

## 修复证据

- 改动面：`.github/workflows/ci.yml`、`.github/workflows/fresh-clone.yml`、`tests/repo/ci-en-lane-coverage.spec.ts`
- 红：`npx vitest run tests/repo/ci-en-lane-coverage.spec.ts`
- 绿：`npx vitest run tests/repo/ci-en-lane-coverage.spec.ts`
- 提交：commit dd47c862

红 = 把任一 workflow 的 EN 档改回 `--seeded --lang en` ⇒ 守卫红；绿 = 两档都含三档组合后通过。
真实验证：本地同档 `pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --audit-layout --lang en`
→ ALL PASS + `en 页面无中文残留（10 个页签/HQ 视图）`（两视图档为 2 个）；zh 两档
（`--audit-layout --slash-check`、`--seeded`）仍 ALL PASS；`pnpm test` 344 文件 3562 用例全绿。
