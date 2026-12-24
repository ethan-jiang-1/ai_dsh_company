---
status: 已修
severity: P1
opened: 2026-12-24
---

# BUG-1162：`/cultivation reject` 的理由未经 YAML 标量校验写入 frontmatter → `#` 开头整条丢失、块标量指示符让字段消失

> 严重级别：P1（治理记录静默丢数据）｜发现：2026-12-24｜状态：已修（9951207126e8ab3131d462d78e77437674ece696）｜授权：用户 2026-12-24（先提交并授权分批修复全部第八轮缺陷卡，静默自主推进直至全部修复）｜审查：agent（独立盲审 99512071）— PASS（blocker 0；首轮 3 blocker 修复于 99512071 复核清零；主修复 d9b85ac2）
>
> **留痕**：commit 9951207126e8ab3131d462d78e77437674ece696
> 来源：第八轮（先只报不修后授权全修），详见 [研究题名页](../../research/bug-hunt-round8/README.md)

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
写入面 / 解析面解释分裂（[failure classes](../../../tests/failure-classes.md)）。同类排查：其它把用户 / 模型自由文本写进 frontmatter 的路径（`cultivation` 的 `verification` / `verificationHistory`、`company-node` 的值班草稿、`deliverables` 的 `summary` / `note`）。

## 修复方案与范围

实际落地（commit 9951207126e8ab3131d462d78e77437674ece696）：yaml-scalar 增 encodeYamlScalar（简单安全值裸写，含 # / 块标量指示符 / 引号 / C0/C1 控制字符 / U+2028/U+2029 双引号转义）；commandReject 写侧编码 reason、回执保留原文；recordFrontmatter 对带引号值解码还原。复核加固 99512071：快速路径拒收控制字符与行分隔符，引号分支补 \u2028/\u2029 与 \xNN。


## 已修判定
上述 5 类理由在写入后读回的值与原文一致（注释与块标量指示符不被吞、字段不消失）。

## 修复证据

- 改动面：`packages/company-pack/src/lib/docs/yaml-scalar.ts`、`packages/company-pack/src/host/cultivation/cultivation.ts`、`packages/company-pack/src/lib/cultivation/cultivation-record.ts`、`tests/host/cultivation/cultivation-command.spec.ts`、`tests/lib/docs/yaml-scalar.spec.ts`
- 红：修复前（未修改产品代码、仅加入带 BUG-1162 的回归测试）运行 `pnpm exec vitest run tests/host/cultivation/cultivation-command.spec.ts` 实测非零退出（reject 理由含 # 开头 / 行内 # / 块标量指示符时写后读回值丢失或字段消失）
- 绿：修复后运行同一条 `pnpm exec vitest run tests/host/cultivation/cultivation-command.spec.ts` 实测通过（cultivation-command.spec.ts 全绿（五类理由 + U+2028/控制字符写后 parseRecord 与 parseFrontmatterScalars 读回原文））
- 提交：commit 9951207126e8ab3131d462d78e77437674ece696
