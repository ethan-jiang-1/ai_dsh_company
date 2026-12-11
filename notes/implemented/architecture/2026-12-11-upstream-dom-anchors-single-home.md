# Agent Note: 上游 DOM 锚点只在 dom-anchors.ts 一处声明

Status: implemented

> Owns: `packages/company-pack/src/client/contract/dom-anchors.ts`
> Pin: `tests/repo/structure/dom-seam.spec.ts`
> Supersedes: 无

## 问题

公司面板要读上游会话 DOM（输入卡片、会话内容、会话 id），上游没有对应 slot。属性名和 `document.querySelector` 若散落在各组件，上游改名时会静默失效；全局选择器还会误伤分屏里的非公司会话。

## 决定

全局查询与上游属性名字面量只允许出现在 `dom-anchors.ts`。`document.querySelector` 和 `doc.querySelector` 都算。调用方只拿从自身元素出发的结果，或按会话 id 对上面板后再写 `data-company-role`。查询函数不泛型化：`elementInDocument` 返回 `Element | null`，调用方用 `closest<HTMLElement>` 按需收窄。拒选 toast 锚在座位自己的按钮上：座位不在 `data-composer-card` 里，向上找会得到 null。新增全局查询或散落属性名，结构守卫点名文件和行。

## 备选方案

- **每个组件自己写 querySelector。** 否。改名时要全仓搜，漏一处就是静默坏。
- **继续用 `:root[data-wk-role]`。** 否。分屏里的非公司 `standard` 会话会被公司 CSS 误伤（BUG-587 已经否过）。

## 后果

付出：新的上游锚点必须先登记再使用，不能在组件里抄一个选择器。买到：改名只改一处，守卫能指出违规文件和行。

## 验证

`tests/repo/structure/dom-seam.spec.ts`。在 `dom-anchors.ts` 以外的 client 源加 `document.querySelector` 或 `doc.querySelector`，或散落上游属性名字面量 → 点名该文件行；删掉 → 绿。被扫的 client 源为空时也红。
