---
status: 已修
severity: P2
opened: 2026-12-27
---

# BUG-1193：signoff displayReason 的 zh 为空串时遮住 en fallback，理由显示空白

> 严重级别：P2（边界：本地化为空串仍被当有效候选）｜发现：2026-12-27｜状态：已修（ab74f2f8）｜授权：用户 2026-12-27（系统化扫描并分批修复 _backlog/bugs 28 张）｜审查：agent（独立盲审 ab74f2f8）— PASS（BLOCKER=0；3 条非阻断留痕）
>
> 来源：[用户故事第二轮](../../research/user-story-e2e-round2/README.md) C-26
>
> **留痕**：commit ab74f2f8e602eebd9e874494e8dca2ab9e36a493

## 症状

`resolveSignoffReason({ displayReason: { zh: '', en: 'Approve discount' } }, zhT)` 返回 `''`（空），本应回退到 `en` 的 'Approve discount'。空字符串把 fallback 候选链截断了：`.find(x => x !== undefined)` 把 `''` 当命中。

## 运行面

client UI：`signoff-card.tsx` 的 `resolveSignoffReason`（request_signoff 卡片 / composer 的 displayReason）。

## 复现

```sh
cd "$(git rev-parse --show-toplevel)" && npx vitest run runtime/tmp/hunt-ops-more.spec.ts --config runtime/tmp/hunt-ops-vitest.config.ts -t "resolveSignoffReason returns empty" --reporter=verbose
# 1 passed，stdout: resolveSignoffReason({zh:"", en:"Approve discount"}) => ""
```

## 根因与证据

`packages/company-pack/src/client/ux/signoff-card.tsx:227-249` 的 `resolveSignoffReason`: `candidates.find(textValue => textValue !== undefined)`；:239-241 把空串当命中。
`displayReason` 来自 host 的 `signoff-tool`；`{zh:'', en:'...'}` 是 shape 上合法的输入。

## 失败类与同类排查

失败类 1（纯函数）。同类：locale 选择/fallback 的所有 `.find(x => x !== undefined)` 类判据。去重：BUG-389 是 displayReason fallback，不含空串；不是同一症状。

## 最低层下沉

最低层 = 纯函数单测（`resolveSignoffReason`）。无需浏览器。

## 修复方案与范围

候选链过滤改为「非空（trim）才进候选」：`textValue !== undefined && textValue.trim() !== ''`。补 empty zh / empty en / both empty 三例；不改 host。

## 已修判定

`resolveSignoffReason({zh:'', en:'Approve discount'}, zhT) === 'Approve discount'`；zh 非空时仍优先 zh。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/signoff-card.tsx`、`tests/client/ux/signoff-card.spec.ts`
- 红：修复前（未改产品代码、只加入带 BUG-1193 的回归测试）运行 `npx vitest run tests/client/ux/signoff-card.spec.ts tests/lib/accounting/signoff.spec.ts -t "BUG-1193|BUG-1203"` 实测 2 failed（BUG-1193：zh 空串遮住 en fallback 返回空串）；同一条命令修复后绿。
- 绿：运行 `npx vitest run tests/client/ux/signoff-card.spec.ts tests/lib/accounting/signoff.spec.ts -t "BUG-1193|BUG-1203"` 实测 2 passed；同批 8 套 163 用例全绿，typecheck/lint 绿。
- 提交：commit ab74f2f8e602eebd9e874494e8dca2ab9e36a493
