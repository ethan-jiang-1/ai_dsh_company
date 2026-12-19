---
status: 调查中
severity: P2
opened: 2026-12-20
---

# BUG-794：`request-signoff --slug=` 值含空格被静默截成第一段，剩余 token 被吞进 `line`

> 严重级别：P2（次要）｜发现：2026-12-20｜状态：调查中
>
> **留痕**：（待修复归档时填写：`Note <notes/ 下真实路径>` ｜ `commit <sha>` ｜ `none — 理由`）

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
- UI `handleRequestSignoff`（`company-hq.tsx:1460+`）直接模板拼 `--slug=${slug}`，无空格/格式预检。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#1`（解析器）＋ `#9`（表单输入）。
- 同类排查：`parseDeliverablesRequestSignoff` 其余 token 也没做 `--slug` 多值/位置约束；`--slug=` 的值若合法但后面紧跟第二个 `--slug=` 也会被吞进 line。建议一次只接受一个 `--slug=` 且必须以空白结束 + 校验非法就报错。

## 修复方案与范围
- 根因方向（找 bug 阶段暂不动代码）：把 `--slug=` 参数按完整 token 解析（token 内不得有空白/后缀），非法值走 `requestSignoffInvalidSlugPair` 明确报错；UI 侧加同一校验（或把字段拆成不接收空格）。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**否**（解析/表单修复型）。

## 已修判定
- `--slug=alpha deal` 被拒绝为非法 slug 或完整校验报错；不会再生成 `slug=alpha / line=deal ...` 的合法请求。
- 新增带空格 slug 的回归用例。
