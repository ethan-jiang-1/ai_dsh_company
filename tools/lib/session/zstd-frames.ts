// 纯 Node 24 多帧 Zstandard 扫描与解码（tools/lib/session/，零子进程、零外部 zstd CLI 依赖）。
//
// 为什么存在：DSH 会话日志（session.v4.jsonl.zstd）采用串联多帧 Zstd 容器（frame 0 装 header，后续每批事件一帧），
// 而 Node `zlib.zstdDecompressSync` 单次调用只解首帧。此前 `tools/drivers/zstd.ts` 为此强依赖外部 `zstd -d -c` CLI；
// 借鉴 `vendor/dsh/packages/session/session-persistence-jsonl/src/zstd.ts` 的标准 Zstd 帧边界协议，
// 本模块用纯 Node 24 内置 `node:zlib` 实现逐帧扫描与同步解码，免除外部二进制依赖且保持 keyless 可单测。
import { zstdDecompressSync } from 'node:zlib'

const ZSTD_MAGIC = 0xFD2FB528
const ZSTD_SKIPPABLE_MIN = 0x184D2A50
const ZSTD_SKIPPABLE_MAX = 0x184D2A5F

/**
 * 扫描串联 Zstandard 流中每个完整帧的字节区间（对齐 RFC 8878 与 DSH `scanZstdFrames`）。
 */
export interface ZstdFrame {
  start: number
  end: number
  skippable: boolean
}

export function scanConcatenatedZstdFrames(buffer: Buffer): ZstdFrame[] {
  const frames: ZstdFrame[] = []
  let offset = 0
  while (offset < buffer.length) {
    const start = offset
    if (buffer.length - offset < 4) {
      throw new Error(`truncated Zstandard frame magic at byte ${String(start)}`)
    }
    const magic = buffer.readUInt32LE(offset)
    offset += 4

    // RFC 8878 skippable frame: 4-byte magic + 4-byte frame size + payload
    if (magic >= ZSTD_SKIPPABLE_MIN && magic <= ZSTD_SKIPPABLE_MAX) {
      if (buffer.length - offset < 4) {
        throw new Error(`truncated Zstandard skippable frame size at byte ${String(start)}`)
      }
      const frameSize = buffer.readUInt32LE(offset)
      offset += 4 + frameSize
      if (offset > buffer.length) {
        throw new Error(`truncated Zstandard skippable frame payload at byte ${String(start)}`)
      }
      frames.push({ start, end: offset, skippable: true })
      continue
    }

    if (magic !== ZSTD_MAGIC) {
      throw new Error(`corrupt Zstandard stream: invalid frame magic 0x${magic.toString(16)} at byte ${String(start)}`)
    }
    if (offset >= buffer.length) {
      throw new Error(`truncated Zstandard frame header descriptor at byte ${String(start)}`)
    }
    const descriptor = buffer.readUInt8(offset)
    offset += 1
    if ((descriptor & 0x18) !== 0) {
      throw new Error(`corrupt Zstandard stream: reserved frame-header bit at byte ${String(offset - 1)}`)
    }

    const contentSizeFlag = descriptor >>> 6
    const singleSegment = (descriptor & 0x20) !== 0
    const checksum = (descriptor & 0x04) !== 0
    const dictionaryFlag = descriptor & 0x03
    const dictionaryBytes = dictionaryFlag === 3 ? 4 : dictionaryFlag
    const contentSizeBytes = contentSizeFlag === 0
      ? (singleSegment ? 1 : 0)
      : (1 << contentSizeFlag)
    const remainingHeaderBytes = (singleSegment ? 0 : 1) + dictionaryBytes + contentSizeBytes
    if (buffer.length - offset < remainingHeaderBytes) {
      throw new Error(`truncated Zstandard frame header at byte ${String(start)}`)
    }
    offset += remainingHeaderBytes

    for (;;) {
      if (buffer.length - offset < 3) {
        throw new Error(`truncated Zstandard block header at byte ${String(start)}`)
      }
      const blockHeader = buffer.readUIntLE(offset, 3)
      offset += 3
      const lastBlock = (blockHeader & 1) !== 0
      const blockType = (blockHeader >>> 1) & 0x03
      const blockSize = blockHeader >>> 3
      if (blockType === 0x03) {
        throw new Error(`corrupt Zstandard stream: reserved block type at byte ${String(offset - 3)}`)
      }
      const payloadBytes = blockType === 0x01 ? 1 : blockSize
      if (buffer.length - offset < payloadBytes) {
        throw new Error(`truncated Zstandard block payload at byte ${String(start)}`)
      }
      offset += payloadBytes
      if (lastBlock) break
    }

    if (checksum) {
      if (buffer.length - offset < 4) {
        throw new Error(`truncated Zstandard frame checksum at byte ${String(start)}`)
      }
      offset += 4
    }
    frames.push({ start, end: offset, skippable: false })
  }
  return frames
}

/**
 * 将单帧或串联多帧 Zstandard 字节全量解压为 UTF-8 文本，并按 `maxBuffer` 守卫内存上限。
 * 可传 `maxFrames`（如 `1` 仅解首帧 session header），避免大日志仅读表头时解压全量。
 */
export function decodeZstdFramesUtf8(
  buffer: Buffer,
  { maxBuffer = 512 * 1024 * 1024, maxFrames = Number.POSITIVE_INFINITY }: {
    maxBuffer?: number
    maxFrames?: number
  } = {},
): string {
  if (buffer.length === 0 || maxFrames <= 0) return ''
  const frames = scanConcatenatedZstdFrames(buffer)
  const chunks: Buffer[] = []
  let totalBytes = 0
  let decodedDataFrames = 0
  for (const frame of frames) {
    if (frame.skippable) continue
    if (decodedDataFrames >= maxFrames) break
    decodedDataFrames += 1
    const slice = buffer.subarray(frame.start, frame.end)
    const remaining = maxBuffer - totalBytes
    // BUG-1062: maxOutputLength must be >= 1 in Node's zstdDecompressSync. When remaining <= 0,
    // allow zero-byte empty frames (decompress with maxOutputLength: 1 and verify length === 0)
    // and raise our domain error if any byte is produced.
    let decoded: Buffer
    try {
      decoded = zstdDecompressSync(slice, { maxOutputLength: remaining > 0 ? remaining : 1 })
    } catch (error) {
      if (error !== null && typeof error === 'object' && 'code' in error && (error as { code?: unknown }).code === 'ERR_BUFFER_TOO_LARGE') {
        throw new Error(`zstd decoded output exceeds maxBuffer (> ${String(maxBuffer)})`)
      }
      throw error
    }
    totalBytes += decoded.length
    if (totalBytes > maxBuffer) {
      throw new Error(`zstd decoded output exceeds maxBuffer (${String(totalBytes)} > ${String(maxBuffer)})`)
    }
    chunks.push(decoded)
  }
  return Buffer.concat(chunks, totalBytes).toString('utf8')
}
