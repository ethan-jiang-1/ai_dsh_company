---
status: 已修
severity: P1
opened: 2026-12-07
---

# BUG-594：点击聊天输入框「策略：自动」跳到 HQ「底牌与规矩」顶部，目标「项目策略」区被压在首屏视口之外

> 严重级别：P1（重要）｜发现：2026-12-07｜状态：已修｜审查：agent（`419ea5ef` 两轮独立只读盲审 APPROVE，0 blocker）
>
> **留痕**：commit `b0114c90`（`openHq` 支持 `focus: "strategy-panel"` 并在 HQ 渲染后滚至策略区）

## 症状

在真浏览器 `1440×900` 视口打开活跃推进会话 `委派 CMO 起草 MRD 并评审`，点击输入框左下角的 `策略：自动`（`StrategyButton`）：
- 页面切入 HQ「底牌与规矩」页签顶部（首屏占满「公司底牌」与「签字与预算红线」两张大卡）；
- 真正的目标区「项目策略」（`StrategyPanel`）位于 `y: 749 -> 1104.6px`（超出 `900px` 视口底缘 `204px`，`offscreenBottom: true`），用户以为点错了地方，必须再手动向下滚动才能看到并修改策略。

## 运行面

`packages/company-pack/src/client/ux/company-hq.tsx`（`createHqSectionStore`、`CompanyHqPage` 锚点定位滚动）。零改动 `vendor/dsh/`。

## 复现

```sh
pnpm exec vitest run tests/client/ux/company-hq.spec.ts
```

并在真浏览器 `1440×900` 打开 `委派 CMO` 会话点击输入框 `策略：自动`（Charter 5 截图 `02-composer-strategy-popover.png`），实测 `.wk-strategy-panel` 位于 `y: 749..1104` 掉出 `900px` 视口底部。

## 根因与证据

V6.5 Slice 4 将原独立 `strategy` 策略页合并进「底牌与规矩」（`charter`）页签的下半屏，并让 `openHq('strategy')` 映射到 `strategy` section（别名化展示「底牌与规矩」），但 `CompanyHqPage` 在进入 `strategy` 时未保留滚动聚焦锚点意图，也没有调用 `scrollIntoView` 把「项目策略」卡片滚入可视区。

## 失败类与同类排查

- 失败类：#9 client UI / 跨面直达导航锚点定位（`tests/failure-classes.md`）。
- 同类排查：核查所有 `openHq('strategy')` 调用点——① 聊天框 `StrategyButton`（`index.ts`），② 右栏「今日案头」Day 0 提示按钮（`company-guide.tsx:246`），两处均直指策略/底牌设定；区分 `'strategy'`（滚至 `[data-hq-strategy-section]`）与 `'charter'`（停在顶部「公司底牌与红线」），互不干扰。

## 修复方案与范围

- 在 `createHqSectionStore` 中新增单调递增的锚点请求快照（或 `focusAnchor`：`{ target: 'strategy' | null, seq: number }`），仅在调用 `select('strategy')`（来自 `StrategyButton` / `openHq('strategy')`）时递增 `seq` 指向 `'strategy'`；用户手动点击顶栏「底牌与规矩」页签切到 `'charter'` 时不滚动；
- 在 `CompanyHqPage` 为「项目策略」卡片容器挂 `ref` + `data-hq-strategy-section=""`，当 `focusAnchor.target === 'strategy'` 且 `seq` 变化时在 `requestAnimationFrame`（或微任务兜底）执行 `scrollIntoView({ behavior: 'smooth', block: 'start' })`（遵循 `prefers-reduced-motion` 用 `'auto'`）；
- 补充 `BUG-594` 单测（先红后绿）。

## 已修判定

- 新增 `BUG-594` 回归用例验证通过 `openHq('strategy')` / `select('strategy')` 打开 HQ 时自动触发 `[data-hq-strategy-section]` 的 `scrollIntoView`，而直接点「底牌与规矩」停在顶部不误滚；先红后绿；
- `pnpm exec vitest run tests/client/ux/company-hq.spec.ts` 全绿；真浏览器 `1440×900` 点击输入框 `策略：自动` 后「项目策略」完整落入视口内。

## 修复证据

- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`、`packages/company-pack/src/client/ux/register-s3-ux.ts`、`packages/company-pack/src/client/index.ts`、`tests/client/ux/company-hq.spec.ts`
- 红：改前实跑 `npx vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/company-resources.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts tests/client/ux/company-hub-tabs.spec.ts` → 4 failed（`BUG-594`：点击 `StrategyButton` 打开 HQ「底牌与规矩」未传入聚焦意图且未滚到 `[data-hq-strategy-section]`）
- 绿：新增 `HqFocusIntent` / `hqFocus` / `clearHqFocus` 与 `strategySectionRef.scrollIntoView` 后复跑 `npx vitest run tests/client/ux/company-hq.spec.ts tests/client/ux/company-resources.spec.ts tests/client/company-client-lifecycle-and-surface.spec.ts tests/client/ux/company-hub-tabs.spec.ts` → 53/53 PASS
- 提交：commit b0114c90
