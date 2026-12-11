# Agent Note: _digested 审计基线不随 pin 同步

Status: implemented

> Owns: `docs/reference/external.md`
> Pin: `tests/repo/docs/digested-baseline.spec.ts`
> Supersedes: 无

## 问题

`_digested/` 是仓外审计资料，不在本仓版本控制里。入口曾写「审计基线同 pin」，外部索引又写「基线可能落后当前钉住一代」。升 pin 时两句话会让人把过期笔记当成当前机制。

## 决定

入口与外部索引都写明：基线可能落后于当前 pin，机制以 `vendor/dsh/` 为准。任何一处再写「`_digested` 同 pin」，守卫红。

## 备选方案

- **升 pin 时强制重审 `_digested` 并改口径为同步。** 否。那是仓外树，本仓改不了它的内容，写「同 pin」只会造成假同步。
- **从索引里删掉 `_digested`。** 否。审计笔记仍是吸收来源，删掉会让人重读全文。

## 后果

付出：不能把仓外笔记当成当前代的机制说明。买到：升 pin 后只有一句可信口径，冲突会在入口和索引上同时红。

## 验证

`tests/repo/docs/digested-baseline.spec.ts`。在 AGENTS.md 或 external.md 把 `_digested` 写成「同 pin」 → 红；改回「基线可能落后」并指向 vendor → 绿。
