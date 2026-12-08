---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-655：三档组合档的 EN 清洁度把同一个 HQ 空间算两次——日志声称「10 个页签/HQ 视图」，唯一视图只有 6 个

> 严重级别：P2（门禁输出口径失真：覆盖数字虚高，读日志的人会以为覆盖面更大）｜发现：2026-12-09｜状态：已修｜审查：agent — 三档车道实跑 + 用例
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `b4d59beb`（EN 视图去重）

## 症状

`ui-scene --isolated --seeded --audit-layout --lang en` 的收尾日志：

```
ui-scene-smoke: en 页面无中文残留（10 个页签/HQ 视图）
```

但这一档实际只覆盖 **6** 个唯一视图：2 个页签 + HQ 四空间。

## 运行面

`checks/lanes/ui-scene.entry.ts`（EN 分支的 `texts` 拼装）。

## 复现

```sh
pnpm exec tsx checks/lanes/ui-scene.entry.ts --isolated --seeded --audit-layout --lang en
```

修复前日志打印「10 个页签/HQ 视图」；修复后同一档打印「6 个页签/HQ 视图」，其余断言不变。

## 根因与证据

两路来源都抓 HQ 四空间：`--audit-layout` 的 `verdict.hqTabTexts`（BUG-642 起审计会抓），以及种盘子检查的
`seededEnHqTexts`（BUG-641 起 EN 档实测抓）。EN 分支把两者直接拼进数组：

```ts
...Object.entries(verdict?.hqTabTexts ?? {}).map(([t, x]) => [`HQ:${t}`, x]),
...Object.entries(seededEnHqTexts).map(([t, x]) => [`HQ:${t}`, x]),
```

同名条目各算一次 ⇒ `texts.length` = 2 + 4 + 4 = 10。CJK 判定本身没问题（内容重复检查），错的是**报出来的覆盖口径**。

## 失败类与同类排查

- 失败类：#11 探索→下沉（门禁自报的覆盖数字与实际不符）。
- 同类排查：`--seeded --lang en`（无审计）只有种盘一路，打印 6，不受影响；`--seeded --audit-layout`（zh）不做 EN 清洁度判定，不受影响。

## 修复方案与范围

`tools/lib/probe/browser-audit.ts` 新增纯函数 `mergeEnViews(tabTexts, hqTabTexts, seededHqTexts)`：按 `HQ:<space>` / 页签标题去重
（后到覆盖先到，`(attached)` 忽略）；车道改用它拼 `texts`。零 `vendor/dsh/` 改动。

## 已修判定

- 三档组合档日志由「10 个页签/HQ 视图」变为「6 个页签/HQ 视图」且仍 ALL PASS；
- `tests/tools/browser-audit.spec.ts` 的 BUG-655 用例：两路同名只算一次、后到覆盖先到、`(attached)` 被忽略、只有审计一路时也正确；
- `pnpm typecheck` / `lint` / `dup` / `test` / `verify` 全绿。

## 修复证据

- 改动面：`tools/lib/probe/browser-audit.ts`、`checks/lanes/ui-scene.entry.ts`、`tests/tools/browser-audit.spec.ts`
- 红：`npx vitest run tests/tools/browser-audit.spec.ts`
- 绿：`npx vitest run tests/tools/browser-audit.spec.ts`
- 提交：commit b4d59beb

红 = 去掉 `mergeEnViews` 的去重（直接拼两路数组）⇒ 用例拿到重复的 `HQ:Briefing` 两条、`texts.length` 不等于唯一视图数；
绿 = 去重后标题列表唯一且后到覆盖先到。真浏览器：`--isolated --seeded --audit-layout --lang en` 同档日志由
「10 个页签/HQ 视图」变为「6 个页签/HQ 视图」且 ALL PASS；`pnpm test` 344 文件 3575 用例、typecheck/lint/dup/verify 全绿。
