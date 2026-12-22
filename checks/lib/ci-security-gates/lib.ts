// lib.ts — 闸门共用工具
// 硬约束：无外部依赖、不读网络、不读时钟、不写任何路径（只打印 stdout）
// 确定性：所有遍历结果按路径字典序排序；同输入两次运行输出逐字节相同
import fs from 'node:fs'
import path from 'node:path'

export const EXIT = Object.freeze({
  PASS: 0,        // 通过：有输入面、无违规
  VIOLATION: 2,   // 发现违规
  UNDECIDABLE: 3, // 无法判定（无输入面 / 输入不可读 / 有未解析行）——不许与“通过”同码
  USAGE: 4,       // 用法错误（参数缺失/非法）
})

export const VERDICT = Object.freeze({
  PASS: 'PASS',
  VIOLATION: 'VIOLATION',
  UNDECIDABLE: 'UNDECIDABLE',
})

export type Verdict = (typeof VERDICT)[keyof typeof VERDICT]
export type FlagMap = Map<string, string[]>

export interface WalkedFile {
  path: string
  size: number
  mode: number
  oversize: boolean
}

export interface WalkOptions {
  maxSize?: number
  skipDirs?: Set<string>
  maxDepth?: number
}

export function parseArgv(argv: readonly string[]): { flags: FlagMap; rest: string[] } {
  const flags: FlagMap = new Map()
  const rest: string[] = []
  for (let i = 0; i < argv.length; i++) {
    const a = String(argv[i])
    if (a.startsWith('--')) {
      const eq = a.indexOf('=')
      if (eq !== -1) {
        add(flags, a.slice(2, eq), a.slice(eq + 1))
      } else {
        const next = argv[i + 1]
        if (next !== undefined && !next.startsWith('--')) {
          add(flags, a.slice(2), next)
          i++
        } else {
          add(flags, a.slice(2), 'true')
        }
      }
    } else {
      rest.push(a)
    }
  }
  return { flags, rest }
}

function add(m: FlagMap, k: string, v: string): void {
  const existing = m.get(k)
  if (existing !== undefined) {
    existing.push(v)
    return
  }
  m.set(k, [v])
}

export function flag(flags: FlagMap, k: string, d: string): string
export function flag(flags: FlagMap, k: string, d?: null): string | null
export function flag(flags: FlagMap, k: string, d: string | null = null): string | null {
  const v = flags.get(k)
  if (v === undefined || v.length === 0) return d
  return v[v.length - 1] ?? d
}

export const flagAll = (flags: FlagMap, k: string): string[] => flags.get(k) ?? []
export const has = (flags: FlagMap, k: string): boolean => flags.has(k)

/** 校验 `--target <目录>`（或 `GATE_TARGET`）存在且为合法目录，否则按 USAGE/UNDECIDABLE 退出。 */
export function requireTargetDir(flags: FlagMap, gate: string): string {
  const target = flag(flags, 'target', null) ?? process.env.GATE_TARGET ?? null
  if (!target) process.exit(usageError(gate, '缺少 --target <目录>（或 GATE_TARGET）'))
  if (!isDir(target)) {
    console.log(`GATE ${gate} verdict=${VERDICT.UNDECIDABLE} hits=0 target=${target} reason=target-not-a-directory`)
    process.exit(EXIT.UNDECIDABLE)
  }
  return target
}

/** 递归列文件；跳过 .git/node_modules 等；符号链接不跟随；结果排序（确定性） */
export function walkFiles(root: string, opts: WalkOptions = {}): WalkedFile[] {
  const {
    maxSize = 2 * 1024 * 1024,
    skipDirs = new Set(['.git', 'node_modules', '.venv', '__pycache__', '.DS_Store']),
    maxDepth = 12,
  } = opts
  const out: WalkedFile[] = []
  const stack: Array<[string, number]> = [[root, 0]]
  while (stack.length > 0) {
    const top = stack.pop()
    if (top === undefined) break
    const [d, depth] = top
    let ents: fs.Dirent[]
    try {
      ents = fs.readdirSync(d, { withFileTypes: true })
    } catch {
      continue
    }
    ents.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    for (const e of ents) {
      const p = path.join(d, e.name)
      if (e.isSymbolicLink()) continue
      if (e.isDirectory()) {
        if (!skipDirs.has(e.name) && depth < maxDepth) stack.push([p, depth + 1])
        continue
      }
      if (!e.isFile()) continue
      let st: fs.Stats
      try {
        st = fs.statSync(p)
      } catch {
        continue
      }
      out.push({ path: p, size: st.size, mode: st.mode & 0o777, oversize: st.size > maxSize })
    }
  }
  out.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  return out
}

/** 读文件头部 n 字节（并返回“是否可读”的真结论——可达性探针用真 open 而不是权限位推断） */
export function probeRead(p: string, n = 2048): { readable: boolean; head: Buffer } {
  let fd: number | null = null
  try {
    fd = fs.openSync(p, 'r')
    const buf = Buffer.alloc(n)
    const got = fs.readSync(fd, buf, 0, n, 0)
    return { readable: true, head: buf.subarray(0, got) }
  } catch {
    return { readable: false, head: Buffer.alloc(0) }
  } finally {
    if (fd !== null) {
      try { fs.closeSync(fd) } catch { /* noop */ }
    }
  }
}

/**
 * Determine whether a buffer should be scanned as text (BUG-1059).
 * Accepts UTF-16LE/BE BOM buffers and plaintext files containing isolated stray NUL bytes,
 * while still skipping real binary payloads (high non-printable control-byte ratio).
 */
export function isText(buf: Buffer): boolean {
  if (buf.length >= 2 && ((buf[0] === 0xff && buf[1] === 0xfe) || (buf[0] === 0xfe && buf[1] === 0xff))) {
    return true
  }
  const n = Math.min(buf.length, 1024)
  if (n === 0) return true
  let nulCount = 0
  let ctrlCount = 0
  for (let i = 0; i < n; i++) {
    const b = buf[i] ?? 0
    if (b === 0) nulCount++
    else if (b < 0x08 || (b > 0x0d && b < 0x20) || b === 0x7f) ctrlCount++
  }
  // Real compressed/random binaries have many non-whitespace control bytes even when NULs are sparse (~0.4%).
  if (ctrlCount / n > 0.02) return false
  if (nulCount > 0 && nulCount / n > 0.02) return false
  return true
}

/** Decode UTF-16LE/BE BOM or UTF-8 text buffers, stripping stray NUL bytes for regex scanners (BUG-1059). */
export function decodeCandidateText(buf: Buffer): string {
  if (buf.length >= 2 && buf[0] === 0xff && buf[1] === 0xfe) {
    return buf.subarray(2).toString('utf16le').replaceAll('\0', '')
  }
  if (buf.length >= 2 && buf[0] === 0xfe && buf[1] === 0xff) {
    const payload = buf.subarray(2)
    const even = payload.length % 2 === 0 ? payload : payload.subarray(0, payload.length - 1)
    const swapped = Buffer.from(even)
    swapped.swap16()
    return swapped.toString('utf16le').replaceAll('\0', '')
  }
  return buf.toString('utf8').replaceAll('\0', '')
}

/** Shannon 熵（bits/char），确定性 */
export function entropy(s: string): number {
  if (!s.length) return 0
  const m = new Map<string, number>()
  for (const ch of s) m.set(ch, (m.get(ch) ?? 0) + 1)
  let h = 0
  for (const c of m.values()) {
    const p = c / s.length
    h -= p * Math.log2(p)
  }
  return h
}

export function oct(mode: number): string {
  return `0${mode.toString(8).padStart(3, '0')}`
}

/** 相对路径（用于输出可读性；target 之外则返回绝对路径） */
export function rel(base: string, p: string): string {
  const r = path.relative(base, p)
  return r && !r.startsWith('..') ? r : p
}

export function isDir(p: string): boolean {
  try {
    return fs.statSync(p).isDirectory()
  } catch {
    return false
  }
}

export function exists(p: string): boolean {
  try {
    fs.statSync(p)
    return true
  } catch {
    return false
  }
}

/** 统一出口：打印 GATE 行 + 返回退出码 */
export function finish(
  gateId: string,
  verdict: Verdict,
  stats: Readonly<Record<string, string | number>>,
  hits: number,
): number {
  const code = verdict === VERDICT.VIOLATION
    ? EXIT.VIOLATION
    : verdict === VERDICT.UNDECIDABLE
      ? EXIT.UNDECIDABLE
      : EXIT.PASS
  const kv = Object.entries(stats).map(([k, v]) => `${k}=${v}`).join(' ')
  console.log(`GATE ${gateId} verdict=${verdict} hits=${hits} ${kv}`.trimEnd())
  return code
}

export function usageError(gateId: string, msg: string): number {
  console.log(`GATE ${gateId} verdict=UNDECIDABLE hits=0 reason=usage-error detail="${msg}"`)
  return EXIT.USAGE
}

/** 参数白名单校验：未知参数一律 4（用法错），不许静默忽略。
 *  理由（实测暴露）：把 --fixture-policy 拼错一个字母，会静默退回默认策略，
 *  跑出来的"违规"看起来像有效结论 —— 同一套件里"缺参数=4 / 错参数=静默"是不一致处理。 */
export function rejectUnknownFlags(flags: FlagMap, allowed: readonly string[], gateId: string): number | null {
  const known = new Set(allowed)
  const bad = [...flags.keys()].filter(k => !known.has(k)).sort()
  if (bad.length > 0) {
    console.log(`GATE ${gateId} verdict=UNDECIDABLE hits=0 reason=usage-error detail="未知参数: ${bad.map(b => `--${b}`).join(' ')}（已知: ${[...known].sort().map(b => `--${b}`).join(' ')}）"`)
    return EXIT.USAGE
  }
  return null
}
