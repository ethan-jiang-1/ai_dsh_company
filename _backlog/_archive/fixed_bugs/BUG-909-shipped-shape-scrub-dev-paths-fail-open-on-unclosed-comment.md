---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-909：scrubDevPaths 的「在 CSS 注释内」判据 fail-open——未闭合 /* 与后文 */ 之间会被静默改写

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 055aefea9dfc6d1069694faea126f5b939ad7769

## 症状
`scrubDevPaths` 用 `text.lastIndexOf('/*', index)` + `text.indexOf('*/', open)` 判「dev 路径落在 CSS 注释内」。若之前有一个未闭合的 `/*`（在运行时字符串里，例如 `const a = "/* …"`），而后面另有任意一个 `*/`，`closeAfterOpen > index` 成立 → 判定为注释内 → 静默把运行时字符串里的 dev 路径换成「仓库内路径（不随包）」。函数合同写的是「不在注释内的 dev 路径直接拒绝，不静默改写用户可见字符串/错误文案」。

## 运行面
`tooling`（`tools/lib/release/shipped-shape.ts:149-168`；调用 `:645`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { scrubDevPaths } from './tools/lib/release/shipped-shape.ts'
const text = 'const a = "/* not a comment"; const p = "tools/lib/release/shipped-shape.ts"; const b = "*/";'
try { console.log('returned:', JSON.stringify(scrubDevPaths(text))) }
catch (e) { console.log('threw:', e.message) }
EOF
```
实跑输出：
```text
returned: "const a = \"/* not a comment\"; const p = \"仓库内路径（不随包）\"; const b = \"*/\";"
```

## 根因与证据
- `tools/lib/release/shipped-shape.ts:149-168`：`open = text.lastIndexOf('/*', index)`、`closeAfterOpen = text.indexOf('*/', open)`、`inCssComment = open !== -1 && closeAfterOpen !== -1 && open < index && closeAfterOpen > index` —— 不校验「open 之前没有先闭合的 `*/`」，也不做注释态扫描。
- 该判据的合同：函数注释 `:146-148`「任何不在注释内的 dev 路径直接拒绝，不静默改写用户可见字符串/错误文案」；`throw new Error('shipped-shape: dev 路径出现在非注释运行时字节…')` 在 `:161`。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#12`（文档 / 生成物 / 契约）与 `#1`（纯逻辑）。

- 同类排查：`scrubDevPaths` 只在 `:645` 的 shipped-shape 校验链用；同文件 `devPathInLine` 是行级判据（另有 `DEV_PATH`/`DEV_DIR`）。未闭合 `/*` 与另一个 `*/` 配对的情形也是 `stripComments` 的边界（`:110-135`）。属第二轮 plan §6 末 P2 候选，本轮实跑确认并升 P1。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：按注释状态机（或 `stripComments` 的 range 列表）判 index 是否在真实注释区间内；无法确定时 fail-closed 抛错；补「未闭合 /* + 后文 */ → 仍抛」的负例。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**。

## 已修判定
- 上述复现抛 `shipped-shape: dev 路径出现在非注释运行时字节…`；真正 CSS 注释内的 dev 路径仍被替换。

## 修复证据

- 改动面：`tools/lib/release/shipped-shape.ts`、`tests/repo/release/shipped-shape.spec.ts`
- 红：修复前 `pnpm test tests/repo/release/shipped-shape.spec.ts` 的 BUG-909 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/repo/release/shipped-shape.spec.ts` 通过（绿）。
- 提交：commit 055aefea9dfc6d1069694faea126f5b939ad7769
