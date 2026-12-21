---
status: 已修
severity: P1
opened: 2026-12-21
---
# BUG-923：dist-freshness 缺 manualSha256 时整段跳过手册校验并印「manual sha 一致」的假绿——手册不在盘上也 PASS

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修｜授权：用户 2026-12-21「bug都得修啊……静默自主执行」
>
> **留痕**：commit 055aefea9dfc6d1069694faea126f5b939ad7769

## 症状
`checks/gates/dist-freshness.ts:106-114` 只有在 `artifact.manual` 与 `artifact.manualSha256` **同时**是 string 时才校验手册。把 `artifact.manual` 保留、删掉/漏写 `artifact.manualSha256`（手改 manifest、旧记录、部分写入）时，该门禁不报任何 problem，一路走到 PASS，还明确印出「tarball/manual sha 与 manifest 一致」。实测此时 `_dist/安装手册.md` **根本不在盘上**也 PASS。缺输入不是 fail-closed，而是变绿。

对照：`manualSha256` 存在但值错 / 手册不在盘上 → 红（`FAIL dist-freshness: manifest 指的手册不在盘上：安装手册.md`）。

## 运行面
`tooling`（`checks/gates/dist-freshness.ts:106-114`；PASS 文案在 `:133-135`）。

## 复现
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { run } from './checks/gates/dist-freshness.ts'
import { sourceFingerprint, releasePipelineFingerprint } from './tools/lib/core/pack-source.ts'
const repo = process.cwd()
const fixture = mkdtempSync(join(tmpdir(), 'r3c-df-'))
for (const name of readdirSync(repo)) {
  if (name === '_dist' || name === 'runtime') continue
  symlinkSync(join(repo, name), join(fixture, name))
}
const dist = join(fixture, '_dist'); mkdirSync(dist)
const pack = JSON.parse(readFileSync(join(repo, 'packages/company-pack/package.json'), 'utf8'))
const staging = join(fixture, 'staging'); mkdirSync(join(staging, 'package'), { recursive: true })
writeFileSync(join(staging, 'package/package.json'), JSON.stringify(pack))
for (const rel of pack.dsh?.bundle?.patch ?? []) { mkdirSync(join(staging, 'package', rel, '..'), { recursive: true }); writeFileSync(join(staging, 'package', rel), 'x') }
const tgz = join(dist, `dsh-company-pack-${pack.version}.tgz`)
execFileSync('tar', ['-czf', tgz, '-C', staging, 'package'])
const sha = createHash('sha256').update(readFileSync(tgz)).digest('hex')
writeFileSync(join(dist, 'release-manifest.json'), JSON.stringify({ version: pack.version, sourceFingerprint: sourceFingerprint(join(repo, 'packages/company-pack')), pipelineFingerprint: releasePipelineFingerprint(repo), artifact: { file: `dsh-company-pack-${pack.version}.tgz`, sha256: sha, manual: '安装手册.md' } }))
const lines = []
run({ root: fixture, ok: s => lines.push('PASS ' + s), fail: (n, d) => lines.push('FAIL ' + n + ': ' + d), skip: n => lines.push('SKIP ' + n), warn: (n, d) => lines.push('WARN ' + n + ': ' + d) })
console.log(lines.join('\n'))
rmSync(fixture, { recursive: true, force: true })
EOF
```
实跑输出：
```text
PASS dist-freshness（0.14.1；tarball/manual sha 与 manifest 一致；与当前源码+发布管线同代；可发布性看 release --check）
```
（夹具：按当前 pack version 生成只含 package.json + patch 条目的 tgz，manifest 的 version/sourceFingerprint/pipelineFingerprint 均正确，`artifact = { file, sha256, manual: '安装手册.md' }` **故意不带 manualSha256**，`_dist/安装手册.md` 不存在。对照 `manualSha256: '0'.repeat(64)` → `FAIL … 手册不在盘上`。）

## 根因与证据
- `checks/gates/dist-freshness.ts:106-114`：`const manualName = typeof artifact.manual === 'string' ? artifact.manual : ''; if (manualName !== '' && typeof artifact.manualSha256 === 'string') { … }` —— 两个字段用 `&&` 串起来，任一缺失就整段不执行。
- 之后 `problems.length === 0` 走到 `:133-135` 的 `ok(...)`，PASS 文案还声称「tarball/manual sha 与 manifest 一致」。
- 同文件对两个 fingerprint 的缺字段语义是「无法判定 → WARN」（`:122-132`）——这里的手册分支没照此办。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#12`（文档 / 生成物 / 契约）与 `#2`（门禁自身）。
- 同类排查：`checks/gates/dist-manual.ts:100` 的 `if (existsSync(tarball) && manualHash !== undefined)` 把手册 sha 与 tgz 的交叉校验挂在 tarball 存在上（未实跑候选，见 `runtime/tmp/round3c/r3c-gates.md`）；`dist-freshness.ts:71-72` 的 `artifact.file` 缺失会红、`:122-132` 的两 fingerprint 缺失会 WARN——都 fail-closed，无同类漏。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码）：只要 `artifact.manual` 或 `artifact.manualSha256` 任一出现，就要求两者齐备并校验文件存在 + sha；若两者都缺，不得印「manual sha 一致」（按缺字段=无法判定处理，与同文件 fingerprint 的 WARN 语义一致）。补「manual 有、manualSha256 缺 → 不得 PASS」的负例。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（发布门禁假绿）。

## 已修判定
- 上述夹具（manual 有、manualSha256 缺、手册不在盘）不再 PASS（fail 或 warn）；manualSha256 正确时照常 PASS。

## 修复证据

- 改动面：`checks/gates/dist-freshness.ts`、`tests/checks/gates-negative.test.ts`
- 红：修复前 `pnpm test:checks tests/checks/gates-negative.test.ts` 的 BUG-923 回归断言失败（原复现命令实跑红）。
- 绿：接回修复后同一 `pnpm test:checks tests/checks/gates-negative.test.ts` 通过（绿）。
- 提交：commit 055aefea9dfc6d1069694faea126f5b939ad7769
