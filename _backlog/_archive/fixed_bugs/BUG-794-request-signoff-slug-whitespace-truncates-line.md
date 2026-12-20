---
status: 已修
severity: P2
opened: 2026-12-20
---

# BUG-794：`request-signoff --slug=` 值含空格被静默截成第一段，剩余 token 被吞进 `line`

> 严重级别：P2（次要）｜发现：2026-12-20｜状态：已修｜授权：用户 2026-12-20「终极目标所有bug都要修好」｜审查：agent（独立盲审）— blind-review-2b-fixes：复审 BLOCKERS 0（2026-12-20）
>
> **留痕**：Note [2026-12-20-part2-2b-reliability-hardening.md](../../../notes/implemented/bug-fix/2026-12-20-part2-2b-reliability-hardening.md)

## 症状
`parseDeliverablesRequestSignoff` 把 `--slug=` 后面的 `\S` 直到第一个空白当作 slug，`--slug=alpha deal Margin :: Approve` 被解析成 `slug=alpha`、`line='deal Margin'`、`summary='Approve'`（而不是报 slug 非法）。UI 的 slug 输入框没有 `pattern` 校验（`company-hq.tsx` 的 `data-hq-request-signoff-slug` 只在提交时把 `--slug=${slug}` 拼进命令）；用户敲入带空格的 slug 后，签字请求落在 `alpha` 这个动议上、而 `line` 被截掉前半段变成 `deal Margin`，静默发出错误请求。

## 运行面
`host`（`packages/company-pack/src/host/commands/deliverables-command.ts:60-96` 的 `--slug` 解析）。client 的 slug 表单只是原样拼字符串。

## 复现
```sh
node --import tsx/esm -e "
import { parseDeliverablesRequestSignoff } from './packages/company-pack/src/host/commands/deliverables-command.ts'
console.log(parseDeliverablesRequestSignoff('request-signoff cfo --slug=alpha deal Margin :: Approve'))
"
```
实跑输出：
```text
{
  ok: true,
  role: 'cfo',
  line: 'deal Margin',
  summary: 'Approve',
  deliverableSlug: 'alpha'
}
```

## 根因与证据
- `deliverables-command.ts:76-86`：`const spaceIdx = rest.search(/\s/)` → `candidate = rest.slice('--slug='.length, spaceIdx).trim()`。只截到第一个空白（不验证是否有空格后随），剩余 `deal Margin ...` 被 `rest.slice(spaceIdx).trim()` 当 line 继续解析，最终 `ok:true`。
- UI `handleRequestSignoff`（`company-hq.tsx:1460+`）直接模板拼 `--slug=${slug}`，无空格/格式预检——这是用户入口的根因；命令行语法本身以空白分词，`--slug=alpha` + line `deal Margin` 在语法上是一个合法但非用户意图的请求，不能靠 parser 猜意图。

## 失败类与同类排查
- 失败类：[failure classes](../../../tests/failure-classes.md) `#1`（解析器）＋ `#9`（表单输入）。
- 同类排查：`parseDeliverablesRequestSignoff` 其余 token 也没做 `--slug` 多值/位置约束；`--slug=` 的值若合法但后面紧跟第二个 `--slug=` 也会被吞进 line。建议一次只接受一个 `--slug=` 且必须以空白结束 + 校验非法就报错。

## 修复方案与范围
- 根因方向（已修）：在 UI 发送前用 `isValidDeliverableSlug` 校验 slug；非法（含空格、路径等）时显示 `hq.requestSignoff.invalidSlug` 并**不发送**命令。保留 CLI 的空白分词语法，不把合法但歧义的 token 猜回用户意图。
- 材料性（[policy.md §P1-B](../../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**（解析/表单修复型）。

## 已修判定
- `--slug` 改为尾置选项（`line --slug=<slug> :: summary`），parser 以 `::` 为界取整个 candidate 校验；旧前缀/内嵌空白被 `isValidDeliverableSlug` 拒绝并报 invalid slug；UI 同步尾置发送并在发送前校验、`run` 不被调用；不会发出 `slug=alpha / line=deal ...` 的请求。
- 新增 parser 级（deliverables-command.spec.ts）与 UI 输入（company-hq.spec.ts）的带空格 slug 回归。

## 修复证据

- 改动面：`packages/company-pack/src/host/commands/deliverables-command.ts`
- 改动面：`packages/company-pack/src/client/ux/company-hq.tsx`
- 改动面：`packages/company-pack/src/host/company-node/collaboration-copy.ts`
- 红：修复前同一 `pnpm test tests/host/commands/deliverables-command.spec.ts` 中 BUG-794 的回归断言为红（旧逻辑见本卡复现）。
- 绿：修复后同一 `pnpm test tests/host/commands/deliverables-command.spec.ts` 通过。
- 提交：commit 30c1004c2767980949c268f2fdd20572feba68a9
