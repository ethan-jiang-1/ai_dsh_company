---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1151：bootstrap `parseProductTypeFromText` 有 frontmatter 即短路 → `productType` 静默丢失、装配种子被跳过

> 严重级别：P1（静默错误 + 装配件缺失）｜发现：2026-12-24｜状态：已修（d4d53950370681dff8ba7ceaa7c57aa070248c26）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 d4d53950）— PASS（blocker 0；首轮 3 blocker 修复于 d4d53950 复验全部清零）
>
> **留痕**：commit d4d53950370681dff8ba7ceaa7c57aa070248c26
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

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
纯逻辑 / 编解码 + 持久化迁移（[failure classes](../../../tests/failure-classes.md)）。同根：BUG-1152（两个 frontmatter 检测器判据分裂）、`packages/company-pack/src/lib/company/charter-docs.ts:124-155` 的 charter 侧同样缺 legacy 回退。

## 修复方案与范围

实际落地（commit d4d53950370681dff8ba7ceaa7c57aa070248c26）：parseProductTypeFromText 改用 allowLooseKeys 解析并在 frontmatter 缺键/空值/占位时回退 legacy 正文扫描，legacy 值拒块标量 |/> 字面；本卡闭环含提交 fdf44dd1 与 blocker 修复提交 d4d53950（修复前旧版 frontmatter 短路已消除）。


## 已修判定
上述 5 种形状里含 legacy `productType` 行的都能解析出值；`{productType}` 装配条目不再因解析形状被静默跳过。

## 修复证据

- 改动面：`packages/company-pack/src/host/run-bundle/bootstrap.ts`、`tests/host/run-bundle/bootstrap.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1151 的回归测试）运行 `pnpm exec vitest run tests/host/run-bundle/bootstrap.spec.ts` 实测非零退出（frontmatter 缺键/无空格/空块时 productType 返回 null（种子跳过））
- 绿：修复后运行同一条 `pnpm exec vitest run tests/host/run-bundle/bootstrap.spec.ts` 实测通过（bootstrap.spec.ts 全绿（6 形状矩阵 + legacy 冲突优先级 + 块标量拒收））
- 提交：commit d4d53950370681dff8ba7ceaa7c57aa070248c26
