---
status: 修复就绪
severity: P2
opened: 2026-12-27
---

# BUG-1193：signoff displayReason 的 zh 为空串时遮住 en fallback，理由显示空白

> 严重级别：P2（边界：本地化为空串仍被当有效候选）｜发现：2026-12-27｜状态：修复就绪
>
> 来源：[用户故事第二轮](../research/user-story-e2e-round2/README.md) C-26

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
