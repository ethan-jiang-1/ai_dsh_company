---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-608：出厂样例品牌 `DSH 梦之队` 在英文及 DSH 0.2.2 新增 6 语种（`ja`/`es`/`fr`/`de`/`ru`/`pt`）下泄漏中文词标

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`4b344850` 三轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `01319ad8`（DSH 0.2.2 升级后 UI/UX 探索二轮缺陷修复）

## 症状

在真浏览器将 DSH 0.2.2 界面语言切换为英文（`en`）或 0.2.2 新增的 6 种内置语言（`ja`/`es`/`fr`/`de`/`ru`/`pt`，其回退语言为 `en`）时，只要工作区仍使用出厂样例 `.dsh-company/kb/company.md`（含 `sample: true` 与默认中文 `productName: DSH 梦之队`），左侧栏标题与欢迎屏 Hero 词标仍显示 raw 中文 **`DSH 梦之队`**，与周围已切换为英文的 `Dream Team HQ` / `War Room` / `Archives` 割裂冲突。

## 运行面

`packages/company-pack/src/client/ui/Brand.tsx`。零改动 `vendor/dsh/`。

## 复现

```sh
npx vitest run tests/client/ui/brand.spec.ts
```

向 `identityStore` 写入出厂样例身份 `{ company: '梦之队（样例）', productName: 'DSH 梦之队', productType: 'business-software', timeZone: 'Asia/Shanghai', sample: true }`，再以英文 `t`（`t('brand.name') === 'DSH Dream Team'`）渲染 `DreamTeamBrandName` 与 `DreamTeamHeroMark` → 输出中文 `DSH 梦之队` 而非 `DSH Dream Team`。

## 根因与证据

1. `packages/company-pack/src/client/ui/Brand.tsx:12`：`return identity.productName || (t === undefined ? zh['brand.name'] : t('brand.name'))` 无条件优先输出 `identity.productName`；
2. 出厂样例底牌 `.dsh-company/kb/company.md`（以及 `ui-scene.entry.mjs --seeded` 的旧版样例盘）默认将 `产品名`/`productName` 填为中文 `'DSH 梦之队'` 并标记 `sample: true`；当用户尚未改名、只是切到非中文界面语言时，`Brand.tsx` 未识别出这是未定制的出厂默认词标，导致跨语种泄漏中文。

## 失败类与同类排查

- 失败类：#9 client UI / 国际化与出厂样例词标契约（[failure classes](../../../tests/failure-classes.md)）。
- 同类排查：核查 `Brand.tsx` 的全部词标消费点（`DreamTeamBrandName` 与 `DreamTeamHeroMark` 共用 `useBrandLabel`），并确认真正定制后的品牌名（`sample !== true` 或 `productName` 不是出厂默认词标）必须继续原样展示，不被字典覆盖。

## 修复方案与范围

- 在 `Brand.tsx` 抽出纯函数 `resolveBrandLabel(identity, t)`：当 `identity.sample === true` 且 `identity.productName` 为空或等于未定制的出厂默认词标（`zh['brand.name']` / `en['brand.name']`）时，退回当前语言字典 `t('brand.name')`（`zh` → `DSH 梦之队`，`en`/`ja`/`es`/`fr`/`de`/`ru`/`pt` → `DSH Dream Team`）；其他情况（自定义 `productName` 或非样例盘 `sample !== true`）保持原样输出 `identity.productName`；
- 补充 `BUG-608` 回归用例覆盖出厂样例切英文/日文回退、出厂样例自定义品牌名保留、以及非样例盘保留中文名（先红后绿）。
- 明确不改：`vendor/dsh/` 零字节改动。

## 已修判定

- 新增 `BUG-608` 用例验证：① `sample: true` + `productName: 'DSH 梦之队'` 在非中文 `t` 下显示 `DSH Dream Team`，中文 `t` 下显示 `DSH 梦之队`；② 自定义品牌名或 `sample !== true` 仍原样保留；先红后绿；
- `npx vitest run tests/client/ui/brand.spec.ts` 全绿。

## 修复证据

- 改动面：`packages/company-pack/src/client/ui/Brand.tsx`、`tests/client/ui/brand.spec.ts`
- 红：出厂样例默认中文 `productName: 'DSH 梦之队'` 在非 `zh` 语言泄漏中文（1 failed），实跑 `npx vitest run tests/client/ui/brand.spec.ts` 失败
- 绿：抽出 `resolveBrandLabel` 使未定制样例退回当前语言 `t('brand.name')` 且保留定制名（14/14 PASS），实跑 `npx vitest run tests/client/ui/brand.spec.ts` 全绿
- 提交：commit 01319ad8
