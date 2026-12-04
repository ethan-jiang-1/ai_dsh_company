---
status: 已修
severity: P2
opened: 2026-12-04
---

# BUG-503：`markdown-shape-core` 在跨行内联 HTML 注释闭合行上吞掉 `-->` 之后的全部结构正文

> 严重级别：P2（中等）｜发现：2026-12-04｜状态：已修｜审查：agent（独立盲审）— 0 阻断
>
> **留痕**：commit fe808030

## 症状

当文档中出现从某行行中开启、并在后续另一行闭合的跨行 HTML 注释，且闭合行在 `-->` 之后紧接真实结构内容时（如 `foo <!-- multi\nline --> ## Slices` 或 `--> - status: ready`），[markdown-shape-core.js:251-258](../../../packages/company-pack/src/lib/docs/markdown-shape-core.js#L251-L258) 虽然计算了 `inlineCommentUntil.endOffset` 与 `endCol`，却把闭合行整行替换为空串 `{ text: '', structural: false }` 跳过，导致 `-->` 之后的标题、字段或表格行在 `/prd check` 与 `/req check` 中凭空消失。

## 运行面

`lib`（`packages/company-pack/src/lib/docs/markdown-shape-core.js`）。

## 复现

```sh
pnpm exec tsx -e "
import { scanDocument } from './packages/company-pack/src/lib/docs/markdown-shape.ts';
console.log(scanDocument('foo <!-- multi\nline --> ## Slices\n'));
"
# 实测输出：[ { text: 'foo ', structural: true }, { text: '', structural: false }, { text: '', structural: true } ]
# 第 2 行 ' --> ## Slices' 被整行丢弃为空串 ''
```

## 根因与证据

[markdown-shape-core.js:251-258](../../../packages/company-pack/src/lib/docs/markdown-shape-core.js#L251-L258) 只判断了 `offset >= inlineCommentUntil.endOffset` 然后清除标记并 `continue`，完全没有取出闭合行 `raw.slice(inlineCommentUntil.endCol)`（以及其后可能同行的又一处注释/围栏）并推进常规状态机。

## 失败类与同类排查

- 失败类：**跨行内联状态机闭合行截断丢尾部文本**。
- 同类排查：单行 `<!-- ... -->` 能保留前后文，仅跨行 `inlineCommentUntil` 分支漏了切出 `endCol` 之后残余文本。

## 修复方案与范围

- 在 `offset === inlineCommentUntil.endOffset` 时截取 `raw.slice(inlineCommentUntil.endCol)` 并剥离同行后续 HTML 注释片段，交回正文行扫描逻辑处理（注意保留列缩进语义）。
- 零改 `vendor/dsh/`。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/markdown-shape-core.js`
- 红：跨行内联 HTML 注释闭合行丢弃 `-->` 之后同行的结构化 markdown 文本；运行 `npx vitest run tests/lib/docs/markdown-shape.property.spec.ts` 中 `BUG-503` 相关断言红
- 绿：闭合后保留同行 `-->` 右侧文本并在缩进允许时计入结构视图；同一命令 `npx vitest run tests/lib/docs/markdown-shape.property.spec.ts` 全绿
- 提交：commit fe808030
