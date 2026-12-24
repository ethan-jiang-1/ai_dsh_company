---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1151：bootstrap `parseProductTypeFromText` 有 frontmatter 即短路 → `productType` 静默丢失、装配种子被跳过

> 严重级别：P1（静默错误 + 装配件缺失）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

## 症状
`company.md` 只要被 `parseFrontmatterScalars` 判成「有 frontmatter」，`parseProductTypeFromText` 就只查 frontmatter 字段、绝不回退 legacy 整篇扫描。实测 5 种盘上形状里 4 种从「读得到」变成 `null`（含「有 frontmatter 但无 productType + 正文有 legacy 行」与「空 frontmatter + 正文 legacy 行」）。`readSeeds` 随即把带 `{productType}` 令牌的装配条目静默跳过（仅 warning），`.dsh-company/kb/playbook.md` 之类永不落盘。

## 运行面
host/run-bundle（bootstrap）

## 复现
```sh
node --import tsx/esm -e "
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveCompanyProductType } from './packages/company-pack/src/host/run-bundle/bootstrap.ts'
const root = mkdtempSync(join(tmpdir(), 'r8-1151-'))
const contentDir = join(root, 'content')
const ws = join(root, 'ws')
mkdirSync(join(contentDir, 'state'), { recursive: true })
mkdirSync(join(ws, '.dsh-company', 'kb'), { recursive: true })
const shapes = {
  'frontmatter plain': '---\ncompany: Acme\nproductType: business-software\n---\n',
  'frontmatter no-space': '---\ncompany: Acme\nproductType:business-software\n---\n',
  'frontmatter space-before-colon': '---\ncompany: Acme\nproductType : business-software\n---\n',
  'frontmatter missing key + legacy body': '---\ncompany: Acme\n---\nproductType: business-software\n',
  'empty frontmatter + legacy': '---\n---\nproductType: business-software\n',
}
for (const [label, text] of Object.entries(shapes)) {
  writeFileSync(join(ws, '.dsh-company', 'kb', 'company.md'), text, 'utf8')
  console.log(label.padEnd(38), '->', JSON.stringify(resolveCompanyProductType(contentDir, ws)))
}"
# 实测输出：
# frontmatter plain                      -> {"type":"business-software","source":"workspace"}
# frontmatter no-space                   -> {"type":null,"source":"workspace"}
# frontmatter space-before-colon         -> {"type":null,"source":"workspace"}
# frontmatter missing key + legacy body  -> {"type":null,"source":"workspace"}
# empty frontmatter + legacy             -> {"type":null,"source":"workspace"}
```

## 根因与证据
`packages/company-pack/src/host/run-bundle/bootstrap.ts:181-195`：`fm.present` 分支里 `fm.fields.get('productType')` 为 `undefined` 时直接 `return null`，没有 legacy 回退；`:340-343` 的 `readSeeds` 在 `productType === null` 时 `warnings.push(...)` + `continue`。重构前（`dff9c88e`）是整篇正则 `^productType\s*[:：]\s*(.+)$/m`，没有 frontmatter 短路。BUG-1073 修的是同文件另一个检测器 `frontmatterEndOffset`，L1 却把 scalar 消费者切到了未修的宽松 `splitFrontmatter`。

## 失败类与同类排查
纯逻辑 / 编解码 + 持久化迁移（[failure classes](../../tests/failure-classes.md)）。同根：BUG-1152（两个 frontmatter 检测器判据分裂）、`packages/company-pack/src/lib/company/charter-docs.ts:124-155` 的 charter 侧同样缺 legacy 回退。

## 修复方案与范围
frontmatter 存在但缺 `productType` 时显式回退 legacy 扫描（或把「是否回退」写成契约）；`parseFrontmatterScalars` 的存在性判据与 `frontmatterEndOffset` 合并为单一实现；`readSeeds` 的跳过从 warning 升级为可见失败。

## 已修判定
上述 5 种形状里含 legacy `productType` 行的都能解析出值；`{productType}` 装配条目不再因解析形状被静默跳过。
