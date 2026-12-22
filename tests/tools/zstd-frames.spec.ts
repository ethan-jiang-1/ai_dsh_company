/**
 * Keyless unit spec for Node 24 native multi-frame Zstandard decoding (`tools/lib/session/zstd-frames.ts`).
 *
 * Proves:
 * 1. Decodes single-frame and concatenated multi-frame `.zstd` buffers (matching DSH `session.v4.jsonl.zstd`
 *    header-frame + event-batch-frames layout, both with and without ZSTD checksums) without spawning any
 *    external `zstd` CLI binary.
 * 2. Fails loudly on corrupt magic or truncated frames instead of silently returning partial frame 0.
 * 3. Enforces `maxBuffer` guard against oversized decoded output.
 *
 * Does NOT prove: filesystem I/O permissions (handled by callers via `tools/drivers/zstd.ts`).
 */
import { constants, zstdCompressSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { decodeZstdFramesUtf8, scanConcatenatedZstdFrames } from '../../tools/lib/session/zstd-frames.ts'

describe('Node 24 native multi-frame Zstd decoder (tools/lib/session/zstd-frames.ts)', () => {
  it('decodes concatenated multi-frame DSH session logs (header frame + multiple batch frames + checksums)', () => {
    const f0 = zstdCompressSync(Buffer.from('{"type":"session","version":4,"id":"s1"}\n', 'utf8'), {
      params: { [constants.ZSTD_c_checksumFlag]: 1 },
    })
    const f1 = zstdCompressSync(Buffer.from('{"type":"turn/start","seq":0}\n{"type":"user/message","seq":1}\n', 'utf8'), {
      params: { [constants.ZSTD_c_checksumFlag]: 1 },
    })
    const f2 = zstdCompressSync(Buffer.from('{"type":"turn/end","seq":2,"data":{"reason":{"kind":"completed"}}}\n', 'utf8'))
    const combined = Buffer.concat([f0, f1, f2])

    const scanned = scanConcatenatedZstdFrames(combined)
    expect(scanned).toHaveLength(3)
    expect(scanned.every(f => !f.skippable)).toBe(true)

    const text = decodeZstdFramesUtf8(combined)
    const lines = text.trim().split('\n').map(line => JSON.parse(line) as { type: string })
    expect(lines.map(l => l.type)).toEqual(['session', 'turn/start', 'user/message', 'turn/end'])

    // maxFrames: 1 only decodes the leading header frame (avoiding full-file decompression for header scans)
    const firstOnly = decodeZstdFramesUtf8(combined, { maxFrames: 1 })
    expect(firstOnly).toBe('{"type":"session","version":4,"id":"s1"}\n')
  })

  it('returns empty string for empty buffer and rejects corrupt magic or truncated frames', () => {
    expect(decodeZstdFramesUtf8(Buffer.alloc(0))).toBe('')
    expect(() => decodeZstdFramesUtf8(Buffer.from('not-zstd-bytes'))).toThrow(/invalid frame magic/)
    const valid = zstdCompressSync(Buffer.from('hello multi-frame world\n', 'utf8'))
    expect(() => decodeZstdFramesUtf8(valid.subarray(0, valid.length - 2))).toThrow(/truncated Zstandard/)
  })

  it('skips RFC 8878 skippable frames interleaved with Zstd data frames', () => {
    const f0 = zstdCompressSync(Buffer.from('{"type":"session","version":4}\n', 'utf8'))
    const payload = Buffer.from('metadata-skip', 'utf8')
    const skippable = Buffer.alloc(8 + payload.length)
    skippable.writeUInt32LE(0x184D2A53, 0)
    skippable.writeUInt32LE(payload.length, 4)
    payload.copy(skippable, 8)
    const f1 = zstdCompressSync(Buffer.from('{"type":"turn/end"}\n', 'utf8'))
    const combined = Buffer.concat([f0, skippable, f1])

    const scanned = scanConcatenatedZstdFrames(combined)
    expect(scanned.map(f => f.skippable)).toEqual([false, true, false])
    expect(decodeZstdFramesUtf8(combined)).toBe('{"type":"session","version":4}\n{"type":"turn/end"}\n')
  })

  it('enforces maxBuffer guard both within a single oversized frame and across concatenated frames', () => {
    const frame = zstdCompressSync(Buffer.from('a'.repeat(500), 'utf8'))
    // Single frame exceeding maxBuffer must reject via maxOutputLength without allocating full output
    expect(() => decodeZstdFramesUtf8(frame, { maxBuffer: 200 })).toThrow(/exceeds maxBuffer/)
    const combined = Buffer.concat([frame, frame])
    expect(() => decodeZstdFramesUtf8(combined, { maxBuffer: 600 })).toThrow(/exceeds maxBuffer/)
    expect(decodeZstdFramesUtf8(combined, { maxBuffer: 1024 })).toHaveLength(1000)
  })

  // 负例留证 2026-12-23：BUG-1062 —— 恰好命中 maxBuffer 后仍有后续帧时传 maxOutputLength: 0 抛 ERR_OUT_OF_RANGE。
  it('BUG-1062：maxBuffer 边界遇到后续空帧或非空帧时不抛 ERR_OUT_OF_RANGE', () => {
    const one = zstdCompressSync(Buffer.from('a', 'utf8'))
    const empty = zstdCompressSync(Buffer.alloc(0))
    expect(decodeZstdFramesUtf8(Buffer.concat([one, empty]), { maxBuffer: 1 })).toBe('a')
    expect(() => decodeZstdFramesUtf8(Buffer.concat([one, one]), { maxBuffer: 1 })).toThrow(/exceeds maxBuffer/)
    expect(() => decodeZstdFramesUtf8(one, { maxBuffer: 0 })).toThrow(/exceeds maxBuffer/)
  })
})
