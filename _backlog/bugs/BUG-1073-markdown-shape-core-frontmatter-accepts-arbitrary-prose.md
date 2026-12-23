---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1073：markdown-shape-core.ts frontmatterEndOffset 放宽后将 --- 之间任意多段散文判为 frontmatter

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
>
> 来源：第七轮只报不修，详见 [研究题名页](../research/bug-hunt-round7/README.md)

## 症状
B10（`e56d8e91` / `BUG-1042`）在 `frontmatterEndOffset` 允许空行与 `#` 注释，注释声称「拒绝散文与孤立 `---` 分隔线」，但代码对非 YAML 散文行没有拒绝分支，只要首 `---` 后出现一行 `Note: intro`，整段多段正文全被标成 `structural: false`。

## 运行面
lib（docs / markdown-shape）

## 复现
```sh
node --import tsx/esm -e "
import { scanDocumentDetailed } from './packages/company-pack/src/lib/docs/markdown-shape-core.ts';
console.log(scanDocumentDetailed('---\nNote: intro\nThis is a whole paragraph of prose that is NOT YAML at all.\n\nSecond paragraph.\n---\n# Body').frontmatterEndOffset);"
# 实测输出：5（前 6 行全被标为 structural: false）
```

## 根因与证据
`packages/company-pack/src/lib/docs/markdown-shape-core.ts:215-225` 仅对空行/`#` 行 `continue`，缺失非 YAML 行拒绝逻辑。

## 失败类与同类排查
注释↔实现分裂 / 共享解析回归（B10，RE-51 Ch.05）。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
仅允许合法 YAML 键值/缩进续行/空行/注释；遇明显散文或不可解析 YAML 块时拒绝识别为 frontmatter（或复用真实 YAML 解析器判定）。

## 已修判定
上述散文样例返回 `frontmatterEndOffset: undefined`，合法带空行 frontmatter 仍正常识别。
