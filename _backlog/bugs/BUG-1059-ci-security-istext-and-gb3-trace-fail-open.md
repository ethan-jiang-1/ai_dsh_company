---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1059：isText 遇 UTF-16/首字节 NUL 整文件跳过；g-b3-trace 放行非对象 JSONL 行

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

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
门禁 fail-open / 编码盲区。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
`isText` 识别 UTF-16 BOM 且不对仅含少量 NUL 的文件直接免检；`g-b3-trace` 强制校验解析结果为非数组纯对象否则计 `malformed`。

## 已修判定
UTF-16/`\x00` 前缀文件仍受扫描，非对象 JSONL 行判 `UNDECIDABLE`。
