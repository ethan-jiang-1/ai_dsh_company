---
status: 调查中
severity: P1
opened: 2026-12-24
---

# BUG-1162：`/cultivation reject` 的理由未经 YAML 标量校验写入 frontmatter → `#` 开头整条丢失、块标量指示符让字段消失

> 严重级别：P1（治理记录静默丢数据）｜发现：2026-12-24｜状态：调查中
>
> 来源：第八轮只报不修，详见 [研究题名页](../research/bug-hunt-round8/README.md)

## 症状
`commandReject` 把人 / 模型给的 `reasonLine` 直接写进 frontmatter，只剥 CR、只取首行，不校验 `#` / 块标量 / 引号。读回时按 YAML 标量规则解释：以 `#` 开头的理由 → 值变成空串（整条理由丢失）；含 ` #` 的理由 → 注释部分被吞；理由恰为块标量指示符（`|` / `>` / `|-` / `>-`）→ `reason` 字段从解析结果中整个消失。

## 运行面
host/cultivation（cultivation.ts）＋ lib/docs（yaml-scalar / markdown-shape-core）

## 复现
```sh
node --import tsx/esm -e "
import { parseFrontmatterScalars } from './packages/company-pack/src/lib/docs/markdown-shape-core.ts'
for (const reason of ['成本超预算', '成本超预算 # 详见附件', '# 详见附件', '|', '>-']) {
  const text = '---\nstatus: rejected\nreason: ' + reason + '\ndecidedAt: 2026-12-24\n---\nbody\n'
  const p = parseFrontmatterScalars(text)
  console.log(JSON.stringify({ reason, parsed: p.fields.get('reason'), has: p.fields.has('reason') }))
}"
# 实测输出：
# {"reason":"成本超预算","parsed":"成本超预算","has":true}
# {"reason":"成本超预算 # 详见附件","parsed":"成本超预算","has":true}   ← 注释被吞
# {"reason":"# 详见附件","parsed":"","has":true}                        ← 整条理由丢失
# {"reason":"|","has":false}                                            ← 字段消失
# {"reason":">-","has":false}                                           ← 字段消失
```

## 根因与证据
`packages/company-pack/src/host/cultivation/cultivation.ts:1183-1184`：`const reasonLine = (body.split(/\r?\n/)[0] ?? '').replace(/\r/g, '').trim()` 后直接 `storage.updateRecord(recordsDir, id, { status: 'rejected', reason: reasonLine, ... })`——写入面与解析面对同一字符串的解释不一致。BUG-1074 修的是 `yaml-scalar` 的 unescape，与本条无关。

## 失败类与同类排查
写入面 / 解析面解释分裂（[failure classes](../../tests/failure-classes.md)）。同类排查：其它把用户 / 模型自由文本写进 frontmatter 的路径（`cultivation` 的 `verification` / `verificationHistory`、`company-node` 的值班草稿、`deliverables` 的 `summary` / `note`）。

## 修复方案与范围
写入前对自由文本做 YAML 安全编码（需要时加引号并转义），或改用 `events` / 正文承载理由；读回侧对「值含 `#` / 块标量指示符」的字段报 problem。

## 已修判定
上述 5 类理由在写入后读回的值与原文一致（注释与块标量指示符不被吞、字段不消失）。
