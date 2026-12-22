---
status: 已修
severity: P1
opened: 2026-12-23
---

# BUG-1059：isText 遇 UTF-16/首字节 NUL 整文件跳过；g-b3-trace 放行非对象 JSONL 行

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：已修（c7e7a895）｜授权：用户 2026-12-23「一口气全部修完，静默自主推进，遇到困难自行克服」｜审查：research subagent 3c7212ce — 盲审拦截 0.25 NUL 阈值误扫 gzip 后收紧至 0.02 控制/NUL 占比复验
>
> **留痕**：commit c7e7a895
> 来源：第六轮只报不修，详见 [研究题名页](../../research/bug-hunt-round6/README.md)

## 症状
任意明文文件首部加 1 字节 `\x00` 或存成 UTF-16 都被 `isText()` 判二进制跳过 `g-a2`/`g-b1`；`g-b3-trace` 展开 `null`/`42`/`"oops"`/`[]` 不抛错，`malformed=0` 判 `PASS`。

## 运行面
checks（安全门禁）

## 复现
```sh
node --import tsx/esm -e "import { isText } from './checks/lib/ci-security-gates/lib.ts'; const k='a9f8'.repeat(8); console.log({ utf16: isText(Buffer.from('TOKEN='+k, 'utf16le')), nulPrefix: isText(Buffer.from('\x00TOKEN='+k)) })"
# 输出：{ utf16: false, nulPrefix: false }
```

## 根因与证据
`checks/lib/ci-security-gates/lib.ts:150-154` 与 `checks/lib/ci-security-gates/g-b3-trace.ts:67-75`。

## 失败类与同类排查
门禁 fail-open / 编码盲区。（[failure classes](../../../tests/failure-classes.md)）。

## 修复方案与范围
`isText` 识别 UTF-16 BOM 且不对仅含少量 NUL 的文件直接免检；`g-b3-trace` 强制校验解析结果为非数组纯对象否则计 `malformed`。

## 已修判定
UTF-16/`\x00` 前缀文件仍受扫描，非对象 JSONL 行判 `UNDECIDABLE`。

## 修复证据

- 改动面：`checks/lib/ci-security-gates/lib.ts`、`checks/lib/ci-security-gates/g-a2-secret-scan.ts`、`checks/lib/ci-security-gates/g-b3-trace.ts`、`checks/lib/ci-security-gates/MANIFEST.json`
- 红：修复前 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/ci-security-gates-round2.test.ts` BUG-1059 首字节 NUL/UTF-16 跳过扫描且 trace 放行 null/42/[]
- 绿：改用比例判定、`decodeCandidateText()` 与 JSONL 顶层对象校验并刷新指纹后 `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/ci-security-gates-round2.test.ts` 绿
- 提交：commit c7e7a895
