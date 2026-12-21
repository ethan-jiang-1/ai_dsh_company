---
status: 已修
severity: P2
opened: 2026-12-21
---
# BUG-914：validateDeliveryRules 遇到 documents:{sow:null} 抛 TypeError——坏形状规则不是结构化 problem，/delivery check 直接崩

> 严重级别：P2（次要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 20f406800dd73b2e0223e408e4f55ab4493b845e

## 症状
`validateDeliveryRules` 的 `const file = doc.file` 在 `doc` 为 null 时抛 `TypeError: Cannot read properties of null (reading 'file')`。`delivery-rules.json` 形状坏（null 条目）时，`/delivery check` / prd-gate 的调用链抛异常，而不是把 `bad-file` 作为结构化 problem 返回。同函数对 `file` 类型已有 `typeof file !== 'string'` 的校验，但没防 doc 自身。

## 运行面
`lib`（`packages/company-pack/src/lib/docs/delivery-check.ts:89-91`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { validateDeliveryRules } from './packages/company-pack/src/lib/docs/delivery-check.ts'
try {
  console.log(validateDeliveryRules({ documents: { sow: null } }, () => ({ kind: 'missing' })))
} catch (e) {
  console.log('threw:', e.name, e.message)
}
EOF
```
实跑输出：
```text
threw: TypeError Cannot read properties of null (reading 'file')
```

## 根因与证据
- `packages/company-pack/src/lib/docs/delivery-check.ts:89-91`：`for (const [key, doc] of Object.entries(rules.documents ?? {})) { const file = doc.file ... }` —— 没有 `doc` 是否为对象的判据。
- 同文件 `:92-95` 已对 `typeof file !== 'string'` 给 `bad-file` problem，说明坏形状本应走结构化 problem。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#1`（纯逻辑 / 边界）与 `#12`（文档契约）。

- 同类排查：`delivery-check.ts` 其它 `documents` 读取；`delivery-rules.json` 来自 content（模型不可写），只在内容损坏时触发——故 P2。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：`doc` 非对象时 `problems.push({code:'bad-file', key, value:String(doc)})` 并 continue；补 null/字符串条目的 spec。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否（错误处理修复型）**。

## 已修判定
- 上述复现不再抛 TypeError，返回 `ok:false` 与 `bad-file` problem。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/delivery-check.ts`、`tests/lib/docs/delivery-check.spec.ts`
- 红：修复前 `pnpm test tests/lib/docs/delivery-check.spec.ts` 的 BUG-914 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test tests/lib/docs/delivery-check.spec.ts` 通过（绿）。
- 提交：commit 20f406800dd73b2e0223e408e4f55ab4493b845e
