---
status: 已修
severity: P1
opened: 2026-12-22
---
# BUG-929：R5 凭据门禁只认 5 个 fs 读函数名——`createReadStream` / `fs.promises.open` 读 `.credentials.yaml` 零违规

> 严重级别：P1（重要）｜发现：2026-12-22｜状态：已修｜授权：用户 2026-12-22「静默自主推进，直到所有bug全部解决」
>
> **留痕**：commit 3afdfbfd47ae78c851a46a99d3c17c8155ba94b8

## 症状
`CREDENTIALS_FS_READ_CALLEES` 只列了 `readFileSync/readFile/readHostLocalText/readFileInsideState/readTextInside` 五个名字。`import { createReadStream } from 'node:fs'; createReadStream('/tmp/.credentials.yaml')`、`(await fsp.open('/tmp/.credentials.yaml','r'))` 都零违规（同树 control 的 `readFileSync` 报 1 条）。规则宣称「只准经 owner 的 canonical helper 读」；只要是未列举的读 API，就直接绕过「凭据单口垄断」。

## 运行面
`tooling`（`checks/lib/company-static-audit.ts:2664-2670` 的 `CREDENTIALS_FS_READ_CALLEES`、`:2723-2732` 的 `isFsReadCall`）。

## 复现
```sh
pnpm exec tsx runtime/tmp/round4/lead-probe-r5-callees.ts
```
实跑输出：
```text
[ { "rule": "R5:no-raw-credentials-parse", "file": "tools/dev/control.ts", "line": 2 } ]
```

## 根因与证据
- 探针 `runtime/tmp/round4/lead-probe-r5-callees.ts` 在临时树里放三文件：`stream.ts`（`createReadStream('/tmp/.credentials.yaml')`）、`open.ts`（`fsp.open('/tmp/.credentials.yaml', 'r')`）、`control.ts`（`readFileSync(..., 'utf8')`）。`runStaticAudit(root, { programs: [], checkRawCredentialsParse: true, r4Caps: {} })` 只报 control 一条。
- 根因：`isFsReadCall` 只做一个 5 元素 Set 的成员判定（`:2664-2670`）——名字集合不完备就是绕过。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#12` 与 `#2`（门禁自身）。
- 同类排查：`createReadStream`、`fs.promises.open`、`fs.openSync`、`fs.readSync`（用 fd）、`readFile` 的 `fs/promises` 名（`readFile` 虽在名单，但 `const { readFile } = await import(...)` 无别名时能拦）、`execFileSync('cat', [cred])` 等未列举面。同根因 = callee 名单不完备。

## 修复方案与范围
- 根因方向（未修）：别用不完备的读 API 名单（改由「路径/污点 → 任何 fs 读 API」或符号解析）；把 `createReadStream` / `fs.promises.open` 等至少补进名单并加负例。
- 材料和授权：本轮只报不修，未动生产代码；材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）**是**。

## 已修判定
- 上述 `createReadStream` 与 `fsp.open` 两个负例也被报 R5；control 仍 1 条。

## 修复证据

- 改动面：`checks/lib/company-static-audit.ts`、`tests/tools/company-static-audit.spec.ts`
- 红：修复前 `pnpm exec vitest run tests/tools/company-static-audit.spec.ts` → 4 failed / 30 passed——BUG-929 的 createReadStream / fsp.open fixture 0 违规
- 绿：修后同一命令 `pnpm exec vitest run tests/tools/company-static-audit.spec.ts` → 34 passed（含 BUG-926..929 四组守卫）
- 提交：commit 3afdfbfd47ae78c851a46a99d3c17c8155ba94b8
