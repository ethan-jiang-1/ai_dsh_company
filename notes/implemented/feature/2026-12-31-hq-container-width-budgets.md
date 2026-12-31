# Agent Note: HQ 搜索提示与 390 单角色专页的宽度预算

Status: implemented

> Owns: `packages/company-pack/src/client/ux/company-hq.module.css#.wk-hq-archive-search`
> Pin: `tests/client/ui/client-css.spec.ts`
> Supersedes: 无

> 2026-12-31；现行合同 = [`docs/contracts/client-ui.md`](../../../docs/contracts/client-ui.md)。

## 问题

1440×900 下 `.wk-hq-archive-search` 被 flex 压到 158px 的 Input，虽然 placeholder 同字体约 304px，只显示「搜索成品、结论或高管（」——`按 / 聚焦，↑/↓ 连翻` 对视觉用户消失（研究 C1）。390×844 的单角色专页，`.wk-hq-top-crumb-left` 被右侧 234px 公司盘挤压到 68px 宽，6 个角色快切竖排成 229px，`返回公司角色` 折两行、`/` 独占一行，页头 285px（C13）。两者 `documentElement.scrollWidth` 仍等于视口，纯横向溢出型门禁抓不到。

## 决定

- `.wk-hq-archive-search` 的最小宽度/ flex-basis 从 `220/160` 提到 `320px`；其直接子元素 `width:100%; box-sizing:border-box`，补上 DSH `Input` 的 wrapper 不跟 flex 列铺满的缝。1280 实测 input 396 / placeholder 304，1200 以下放到第二行而不切字。
- `@media (max-width: 620px)` 下 `.wk-hq-top-crumb` `flex-wrap: wrap; align-items:flex-start`，`.wk-hq-top-crumb-left` `flex-basis: 100%`（390 实测 crumb 342×89、rail 342×55、页头 179，不再是 68×229 / 285）。
- [client-css 守卫](../../../tests/client/ui/client-css.spec.ts) 增加这三处静态约束；真实宽度预算另以本轮 live 量测做证。

## 备选方案

- 只缩短 placeholder：把 `/`、↑↓ 提示删掉或藏 title，用户仍看不到；而且无法解决表达式本身在 158px 容器被截断。
- 只把 min-width 改 280：1280 实测 input 268，仍少于 304，不够；改 320 后换行但不截字。
- 给 role crumb 加 `overflow-x:auto`：会把六个角色变成横向滚动，仍影响到可用性，没有解决 68px 竖列。

## 后果

- 买到：1440/1280 完整 placeholder 可见；390 角色快切变横向多行，返回按钮/公司盘不互压。
- 付出：1024 和 1280 的工具栏会按 `flex-wrap` 换到第二行（比原来的挤压更可读）；未来加更多 filter 时要重新看预算，而不是再抬 `min-width`。

## 验证

- [`tests/client/ui/client-css.spec.ts`](../../../tests/client/ui/client-css.spec.ts) 新增 `2026-12-31：宽度预算守卫`。
- 重建窗口的 live 量测确认 1440 与 1280 的 placeholder 完整、390 单角色专页的 role-crumb 不再竖列；删掉本卡的 CSS 或 620 媒体规则时，该量测回到旧形态（红）。完整数值输出留 `runtime/ui-audit-2026-12-31/` 与最终 commit 收据，不在 Note 里铺。
