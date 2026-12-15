# Agent Note: 上游客户端接缝只在 dom-anchors.ts 一处声明

Status: implemented

> Owns: `packages/company-pack/src/client/contract/dom-anchors.ts`
> Pin: `tests/repo/structure/dom-seam.spec.ts`
> Supersedes: 无

## 问题

公司面板要读上游会话 DOM（输入卡片、会话内容、会话 id），上游没有对应 slot。属性名、ARIA role、CSS Modules 类后缀、字典键与官方 slot id 若散落在各组件，上游改名时会静默失效；全局选择器还会误伤分屏里的非公司会话。仅仅集中写死 token 也不够——pin 变更时需要一个检查能直接指出哪个上游接缝消失了。

## 决定

全局查询与上游属性名字面量只允许出现在 `dom-anchors.ts`。`document.querySelector` 和 `doc.querySelector` 都算。调用方只拿从自身元素出发的结果，或按会话 id 对上面板后再写 `data-company-role`。查询函数不泛型化：`elementInDocument` 返回 `Element | null`，调用方用 `closest<HTMLElement>` 按需收窄。拒选 toast 锚在座位自己的按钮上：座位不在 `data-composer-card` 里，向上找会得到 null。新增全局查询或散落属性名，结构守卫点名文件和行。

上游客户端接缝的非属性 token（locale key / class suffix / slot id）也登记在同一个文件的 `UPSTREAM_CLIENT_SEAMS`，按 vendor 精确文件锚分组；`cordis-health` 对 pinned `vendor/dsh` 逐文件/逐 token 检查，文件或 token 消失即红；产品源码里读取的未登记 vendor data token / data-slot 也由该门禁报红。该清单是接缝 token 的唯一机器声明，`client-ui.md` 的接缝表与退役条件仍由人工维护。

## 备选方案

- **每个组件自己写 querySelector。** 否。改名时要全仓搜，漏一处就是静默坏。
- **继续用 `:root[data-wk-role]`。** 否。分屏里的非公司 `standard` 会话会被公司 CSS 误伤（BUG-587 已经否过）。
- **只集中属性，不检查非属性 token。** 否。2026-12-15 的 dim1 复盘发现 `data-dockkit-strip-tabs`、`_searchResultRow`、`_rowActions`、`_rowResting`、`_triggerEffort`、字典键与 slot id 仍靠形状测试；pin 升级后没有单点报错。现在全部并入 seam 清单并由 `cordis-health` 检查。

## 后果

付出：新的上游锚点必须先登记再使用，不能在组件里抄一个选择器；pin 变更时如果上游 token 消失，必须更新接缝清单并复核对应降级是否需要退役。买到：接缝声明只此一处（TS 消费方走常量，CSS 消费方保留 selector）；`cordis-health` 逐文件/逐 token 点名缺口，不再等上游改名后静默坏。

## 验证

`tests/repo/structure/dom-seam.spec.ts`。在 `dom-anchors.ts` 以外的 client 源加 `document.querySelector` 或 `doc.querySelector`，或散落上游属性名字面量/token → 点名该文件行；删掉 → 绿。被扫的 client 源为空时也红。`checks/gates/cordis-health.ts` 的 `cordis-client-seams` 对 `UPSTREAM_CLIENT_SEAMS` 逐文件/逐 token 校验 pinned vendor，并发现未登记的产品读缝；[cordis-health.test.ts](../../../tests/checks/cordis-health.test.ts) 以 fixture 移除 token/文件锚、注入未登记 data token/data-slot 证明红→绿，[dom-anchors.spec.ts](../../../tests/client/contract/dom-anchors.spec.ts) 守卫清单覆盖所有 anchor/locale/class/slot 且无空项。
