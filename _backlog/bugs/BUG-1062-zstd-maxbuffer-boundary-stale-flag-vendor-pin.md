---
status: 调查中
severity: P1
opened: 2026-12-23
---

# BUG-1062：zstd-frames 恰好 maxBuffer 抛 ERR_OUT_OF_RANGE；staleFlagProblem 空 known 放行；vendor-pin 仅查首段

> 严重级别：P1（重要）｜发现：2026-12-23｜状态：调查中
> 来源：第六轮只报不修，详见 [研究题名页](../research/bug-hunt-round6/README.md)

## 症状
① `decodeZstdFramesUtf8` 在 `totalBytes === maxBuffer` 仍有后续帧时传 `maxOutputLength: 0` 抛 `ERR_OUT_OF_RANGE`；② `shipped-shape.ts:578` 在 `known.length === 0` 时放行任意 `--allow-stale=<sha>`；③ `vendor-pin.ts:139` `.find()` 仅验首个 `[submodule]` 段，而 git 认最后一段。

## 运行面
tools/checks（基础）

## 复现
```sh
node --import tsx/esm -e "import { decodeZstdFramesUtf8 } from './tools/lib/session/zstd-frames.ts'; import { zstdCompressSync } from 'node:zlib'; decodeZstdFramesUtf8(Buffer.concat([zstdCompressSync(Buffer.from('a')), zstdCompressSync(Buffer.alloc(0))]), { maxBuffer: 1 })"
# 抛错：ERR_OUT_OF_RANGE ... Received 0
```

## 根因与证据
`tools/lib/session/zstd-frames.ts:125-135`、`tools/lib/release/shipped-shape.ts:578`、`checks/gates/vendor-pin.ts:139`。

## 失败类与同类排查
边界错误 / fail-open / 重复键首段命中。（[failure classes](../../tests/failure-classes.md)）。

## 修复方案与范围
`remaining === 0` 时按域错误或空帧语义处理；`known.length === 0` 时拒绝 `--allow-stale`；`.gitmodules` 校验所有匹配段或取末段。

## 已修判定
上述三边界均返回预期域错误/拒绝而非未处理异常或 fail-open。
