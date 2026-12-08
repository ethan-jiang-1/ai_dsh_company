import { readFileSync } from 'node:fs'
import { decodeZstdFramesUtf8 } from '../lib/session/zstd-frames.ts'

// zstd 解压的统一驱动（Node 24 原生内置多帧解码，零外部 `zstd` CLI 依赖）：
// DSH 会话日志是串联多帧 Zstd 容器；由 `tools/lib/session/zstd-frames.ts` 扫描每帧边界并调用
// Node 24 内置 `node:zlib` `zstdDecompressSync` 逐帧解压拼接，保留 `maxBuffer` 契约且跨平台零依赖。
// 何时跑：被全部审计/探针/驱动入口 import；改动后实跑 `tests/tools/zstd-frames.spec.ts` 与 `pnpm orient` / `pnpm diagnose --tree`。

export interface ZstdReadOptions {
  readonly maxBuffer?: number
  readonly maxFrames?: number
}

/** 解压一个单帧或多帧 zstd 文件为 utf8 文本（支持自定义 `maxBuffer` 与 `maxFrames`）。 */
export const zstdText = (
  file: string,
  { maxBuffer = 512 * 1024 * 1024, maxFrames = Number.POSITIVE_INFINITY }: ZstdReadOptions = {},
): string => decodeZstdFramesUtf8(readFileSync(file), { maxBuffer, maxFrames })
