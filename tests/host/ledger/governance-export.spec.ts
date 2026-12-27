// 负例留证 2026-11-13：root 换回 `join(workspace,'.dsh-company')` ⇒ root-symlink 导出写外部（BUG-147）；ensureCompanyRoot 即绿。
// 负例留证 2026-11-13：staging 不复制旧 ledger ⇒ corrupt 账本导出后旧快照消失（BUG-114）；复制旧件即绿。
/**
 * host 治理导出的 keyless 完成定义（2026-11-01 产品化 P4）。
 *
 * 判据：方法层/账本导出到 workspace `.dsh-company/exports/`；导出是派生；账本内容不变时不重写
 * （避免二启 exportedAt 打红）；权威文件不被改动。
 */
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { exportGovernance, readLedgerExport, swapDirWithBackup } from '../../../packages/company-pack/src/host/ledger/governance-export.ts'
import type { PresentedLedgerState } from '../../../packages/company-pack/src/host/ledger/catalog.ts'

const LEDGER = {
  schema: 1 as const,
  updatedAt: '2026-11-01T00:00:00.000Z',
  paths: { 'deliverables/a/final.md': true },
  slugs: {},
}

function make(): { home: string; ws: string; cleanup: () => void } {
  const root = mkdtempSync(join(tmpdir(), 'governance-export-'))
  const home = join(root, 'home')
  const ws = join(root, 'ws')
  mkdirSync(join(home, 'company/methods/ceo/m1'), { recursive: true })
  mkdirSync(ws, { recursive: true })
  writeFileSync(join(home, 'company/methods/ceo/m1/SKILL.md'), '# method\n')
  return { home, ws, cleanup: () =>{  rmSync(root, { recursive: true, force: true }) } }
}

describe('governance export', () => {
  it('导出 methods/ledger 到 workspace；权威不动；内容不变不重写', () => {
    const { home, ws, cleanup } = make()
    try {
      const source = { kind: 'domain' as const, read: (): PresentedLedgerState => ({ status: 'ok', path: 'x', ledger: LEDGER }) }
      const first = exportGovernance({ dshHome: home, workspace: ws, ledger: source, now: new Date('2026-11-01T00:00:00Z') })
      expect(first.methods).toBe(true)
      expect(first.ledger).toBe(true)
      expect(readFileSync(join(ws, '.dsh-company/exports/methods/ceo/m1/SKILL.md'), 'utf8')).toBe('# method\n')
      const exported = readLedgerExport(ws) as { ledger: unknown; exportedAt: string }
      expect(exported.ledger).toEqual(LEDGER)
      const bytes = readFileSync(join(ws, '.dsh-company/exports/ledger.json'), 'utf8')
      const second = exportGovernance({ dshHome: home, workspace: ws, ledger: source, now: new Date('2027-01-01T00:00:00Z') })
      expect(second.ledger).toBe(true)
      expect(readFileSync(join(ws, '.dsh-company/exports/ledger.json'), 'utf8')).toBe(bytes)
      // 权威文件仍在 home
      expect(readFileSync(join(home, 'company/methods/ceo/m1/SKILL.md'), 'utf8')).toBe('# method\n')
    } finally { cleanup() }
  })

  it('没有 methods/坏账本 ⇒ 不创建假数据、只 warn', () => {
    const { home, ws, cleanup } = make()
    try {
      rmSync(join(home, 'company/methods'), { recursive: true, force: true })
      const source = { kind: 'domain' as const, read: (): PresentedLedgerState => ({ status: 'corrupt', path: 'x', error: 'bad' }) }
      const result = exportGovernance({ dshHome: home, workspace: ws, ledger: source })
      expect(result.methods).toBe(false)
      expect(result.ledger).toBe(false)
      expect(result.warnings.length).toBeGreaterThan(0)
      expect(existsSync(join(ws, '.dsh-company/exports/ledger.json'))).toBe(false)
    } finally { cleanup() }
  })
})

describe('导出目录替换的回滚', () => {
  it('staging→target 失败时把旧 target 恢复，不丢上一份导出', () => {
    const root = mkdtempSync(join(tmpdir(), 'governance-swap-'))
    const target = join(root, 'exports')
    const staging = join(root, 'staging')
    mkdirSync(target, { recursive: true })
    mkdirSync(staging, { recursive: true })
    writeFileSync(join(target, 'old.md'), 'old')
    writeFileSync(join(staging, 'new.md'), 'new')
    let calls = 0
    const rename = (from: string, to: string): void => {
      calls += 1
      if (calls === 2) throw new Error('rename boom')
      renameSync(from, to)
    }
    try {
      expect(() =>{  swapDirWithBackup(staging, target, { rename }) }).toThrow('rename boom')
      expect(readFileSync(join(target, 'old.md'), 'utf8')).toBe('old')
      expect(existsSync(join(root, 'exports.bak-'))).toBe(false)
    } finally { rmSync(root, { recursive: true, force: true }) }
  })

  it('账本 corrupt/缺席、methods 源缺失 → 沿用上次快照，不整体删掉（BUG-114）', () => {
    const { home, ws, cleanup } = make()
    try {
      const ok = { kind: 'domain' as const, read: (): PresentedLedgerState => ({ status: 'ok', path: 'x', ledger: LEDGER }) }
      exportGovernance({ dshHome: home, workspace: ws, ledger: ok })
      const before = readFileSync(join(ws, '.dsh-company/exports/ledger.json'), 'utf8')
      const corrupt = { kind: 'domain' as const, read: (): PresentedLedgerState => ({ status: 'corrupt', path: 'x', error: 'bad' }) }
      const corruptRun = exportGovernance({ dshHome: home, workspace: ws, ledger: corrupt })
      expect(corruptRun.warnings.some(warning => warning.includes('沿用上次'))).toBe(true)
      expect(readFileSync(join(ws, '.dsh-company/exports/ledger.json'), 'utf8')).toBe(before)
      exportGovernance({ dshHome: home, workspace: ws })
      expect(readFileSync(join(ws, '.dsh-company/exports/ledger.json'), 'utf8')).toBe(before)
      rmSync(join(home, 'company/methods'), { recursive: true, force: true })
      exportGovernance({ dshHome: home, workspace: ws })
      expect(readFileSync(join(ws, '.dsh-company/exports/methods/ceo/m1/SKILL.md'), 'utf8')).toBe('# method\n')
    } finally { cleanup() }
  })

  it('.dsh-company 是 symlink → 导出拒绝且外部目录不写（BUG-147）', () => {
    const root = mkdtempSync(join(tmpdir(), 'governance-root-link-'))
    const outside = mkdtempSync(join(tmpdir(), 'governance-root-outside-'))
    try {
      const ws = join(root, 'ws')
      mkdirSync(ws, { recursive: true })
      symlinkSync(outside, join(ws, '.dsh-company'))
      const result = exportGovernance({ dshHome: join(root, 'home'), workspace: ws })
      expect(result.warnings.some(warning => warning.includes('不安全') || warning.includes('unsafe'))).toBe(true)
      expect(existsSync(join(outside, 'exports'))).toBe(false)
      expect(readLedgerExport(ws)).toBeUndefined()
    } finally { rmSync(root, { recursive: true, force: true }); rmSync(outside, { recursive: true, force: true }) }
  })
})

// 负例留证 2026-11-24：missing 分支不复制旧 ledger ⇒ 整目录替换后旧快照消失（BUG-377）；沿用旧快照即绿。
describe('missing 账本沿用旧快照（BUG-377）', () => {
  const missing = (): PresentedLedgerState => ({ status: 'missing', path: 'x' })

  it('有旧快照：复制进新导出并告警', () => {
    const { home, ws, cleanup } = make()
    try {
      mkdirSync(join(ws, '.dsh-company/exports'), { recursive: true })
      writeFileSync(join(ws, '.dsh-company/exports/ledger.json'), '{"schema":1,"ledger":{"paths":{"a":true}}}')
      const result = exportGovernance({ dshHome: home, workspace: ws, ledger: { kind: 'domain', read: missing } })
      expect(result.ledger).toBe(true)
      expect(result.warnings.join('\n')).toContain('尚未建立')
      expect(existsSync(join(ws, '.dsh-company/exports/ledger.json'))).toBe(true)
    } finally { cleanup() }
  })

  it('从未导出过：不产文件、不告警', () => {
    const { home, ws, cleanup } = make()
    try {
      const result = exportGovernance({ dshHome: home, workspace: ws, ledger: { kind: 'domain', read: missing } })
      expect(result.ledger).toBe(false)
      expect(result.warnings).toEqual([])
      expect(existsSync(join(ws, '.dsh-company/exports/ledger.json'))).toBe(false)
    } finally { cleanup() }
  })
})

// 负例留证 2026-12-14：BUG-687 —— 去掉 `exportGovernance` 的停写检查 ⇒ v99 盘被创建
// `.dsh-company/exports/README.md`，本用例红；接回后绿。
describe('只读/高版本盘不导出治理快照', () => {
  it('v99 目标盘：不写 exports，返回 warnings', () => {
    const { home, ws, cleanup } = make()
    try {
      mkdirSync(join(ws, '.dsh-company'), { recursive: true })
      writeFileSync(join(ws, '.dsh-company/bundle.json'), JSON.stringify({ v: 99, id: 'future' }))
      const result = exportGovernance({ dshHome: home, workspace: ws })
      expect(result.methods).toBe(false)
      expect(result.ledger).toBe(false)
      expect(result.warnings.length).toBeGreaterThan(0)
      expect(existsSync(join(ws, '.dsh-company/exports'))).toBe(false)
    } finally { cleanup() }
  })
})

// 负例留证 2026-12-20：BUG-827 —— `exportGovernance` 沿 `.dsh-company/exports` 软链拷入外部 methods 与 ledger.json（红）。
describe('exports 软链隔离（BUG-827）', () => {
  it('BUG-827：.dsh-company/exports 为软链时不得把外部 methods/ledger 实体化进工作区', () => {
    const { home, ws, cleanup } = make()
    const ext = mkdtempSync(join(tmpdir(), 'gov-exp-ext-'))
    try {
      mkdirSync(join(ws, '.dsh-company'), { recursive: true })
      mkdirSync(join(ext, 'methods/ceo'), { recursive: true })
      writeFileSync(join(ext, 'methods/ceo/outside.md'), 'EXTERNAL-METHOD')
      writeFileSync(join(ext, 'ledger.json'), JSON.stringify({ origin: 'EXTERNAL-LEDGER' }))
      symlinkSync(ext, join(ws, '.dsh-company/exports'))
      const result = exportGovernance({ dshHome: home, workspace: ws })
      expect(result.methods).toBe(false)
      expect(result.ledger).toBe(false)
      expect(result.warnings.join('\n')).toContain('symlink')
      // 软链不得被替换为实体化外部文件的普通目录
      expect(lstatSync(join(ws, '.dsh-company/exports')).isSymbolicLink()).toBe(true)
    } finally {
      cleanup()
      rmSync(ext, { recursive: true, force: true })
    }
  })
})

// 负例留证 2026-12-23：BUG-1029 —— exportGovernance 仅检查 exportRoot 自身，子路径 exports/ledger.json
//   或 exports/methods（含其内部文件）为软链时仍读取外部内容并跨次保留进新导出。
describe('exports 子路径软链隔离（BUG-1029）', () => {
  it('BUG-1029：exports/ledger.json 或 exports/methods 为软链时拒绝读取并告警，不跨次保留软链', () => {
    const { home, ws, cleanup } = make()
    const ext = mkdtempSync(join(tmpdir(), 'gov-exp-child-'))
    try {
      mkdirSync(join(ws, '.dsh-company/exports'), { recursive: true })
      mkdirSync(join(ext, 'methods/ceo'), { recursive: true })
      writeFileSync(join(ext, 'methods/ceo/leak.md'), 'EXTERNAL-METHOD')
      writeFileSync(join(ext, 'ledger.json'), JSON.stringify({ schema: 1, source: 'domain', ledger: LEDGER }))
      symlinkSync(join(ext, 'ledger.json'), join(ws, '.dsh-company/exports/ledger.json'))
      symlinkSync(join(ext, 'methods'), join(ws, '.dsh-company/exports/methods'))
      rmSync(join(home, 'company/methods'), { recursive: true, force: true })
      const ok = { kind: 'domain' as const, read: (): PresentedLedgerState => ({ status: 'ok', path: 'x', ledger: LEDGER }) }
      const result = exportGovernance({ dshHome: home, workspace: ws, ledger: ok })
      expect(result.warnings.join('\n')).toMatch(/symlink|软链/i)
      expect(existsSync(join(ws, '.dsh-company/exports/methods'))).toBe(false)
      // 新导出的 ledger.json 必须是普通文件而非保留下来的软链
      expect(lstatSync(join(ws, '.dsh-company/exports/ledger.json')).isSymbolicLink()).toBe(false)
    } finally {
      cleanup()
      rmSync(ext, { recursive: true, force: true })
    }
  })

  // 负例留证 2026-12-23：BUG-1092 —— governance-export 写闸前创建 .dsh-company，且主分支 methodsSource 未拒绝软链（红）。
  it('BUG-1092：目标盘写闸封锁且 .dsh-company 缺失时不新建目录，且 methodsSource 含软链时拒绝导出', () => {
    const ext = mkdtempSync(join(tmpdir(), 'bug1092-'))
    const { home, ws, cleanup } = make()
    try {
      const blockedWs = join(ext, 'blocked-ws')
      mkdirSync(join(blockedWs, '.dsh-company'), { recursive: true })
      writeFileSync(join(blockedWs, '.dsh-company/bundle.json'), '{broken json')
      const blocked = exportGovernance({ dshHome: home, workspace: blockedWs })
      expect(blocked.methods).toBe(false)
      expect(blocked.ledger).toBe(false)
      expect(existsSync(join(blockedWs, '.dsh-company/exports'))).toBe(false)

      mkdirSync(join(home, 'company/methods/ceo'), { recursive: true })
      writeFileSync(join(ext, 'host.txt'), 'SECRET')
      symlinkSync(join(ext, 'host.txt'), join(home, 'company/methods/ceo/escape.md'))
      const result = exportGovernance({ dshHome: home, workspace: ws })
      expect(result.methods).toBe(false)
      expect(existsSync(join(ws, '.dsh-company/exports/methods/ceo/escape.md'))).toBe(false)
      expect(result.warnings.join('\n')).toMatch(/symlink|软链/i)
    } finally {
      cleanup()
      rmSync(ext, { recursive: true, force: true })
    }
  })

  // 负例留证 2026-12-23：L1 盲审 Blocker 2 —— hasSymlinkDescendant 传 propagateErrors:true 会让 EACCES 中断整个 ledger.json 导出。
  it('methodsSource 子目录 lstat EACCES 时仅跳过 methods 导出并告警，ledger.json 照常成功', () => {
    const { home, ws, cleanup } = make()
    const lockedDir = join(home, 'company/methods/ceo/locked')
    try {
      mkdirSync(join(lockedDir, 'inner'), { recursive: true })
      chmodSync(lockedDir, 0o444)
      const ok = { kind: 'domain' as const, read: (): PresentedLedgerState => ({ status: 'ok', path: 'x', ledger: LEDGER }) }
      const result = exportGovernance({ dshHome: home, workspace: ws, ledger: ok })
      expect(result.methods).toBe(false)
      expect(result.ledger).toBe(true)
      expect(result.warnings.length).toBeGreaterThan(0)
      expect(existsSync(join(ws, '.dsh-company/exports/methods'))).toBe(false)
      expect(readLedgerExport(ws)).toMatchObject({ ledger: LEDGER })
    } finally {
      chmodSync(lockedDir, 0o755)
      cleanup()
    }
  })

  it('覆盖 methodsSource 非目录/权限报错、swapDirWithBackup ENOENT 首次创建、missing 账本沿用旧快照与 oldLedgerProblem', () => {
    const { home, ws, cleanup } = make()
    const tmp = mkdtempSync(join(tmpdir(), 'gov-edge-'))
    try {
      // 1. methodsSource is a regular file (not dir) -> skipped with warning
      rmSync(join(home, 'company/methods'), { recursive: true, force: true })
      writeFileSync(join(home, 'company/methods'), 'not-a-dir')
      const ok = { kind: 'domain' as const, read: (): PresentedLedgerState => ({ status: 'ok', path: 'x', ledger: LEDGER }) }
      const r1 = exportGovernance({ dshHome: home, workspace: ws, ledger: ok })
      expect(r1.methods).toBe(false)
      expect(r1.ledger).toBe(true)

      // 2. missing ledger carries over old ledger.json snapshot and warns
      const missingLedger = { kind: 'domain' as const, read: (): PresentedLedgerState => ({ status: 'missing', path: 'x' }) }
      const r2 = exportGovernance({ dshHome: home, workspace: ws, ledger: missingLedger })
      expect(r2.ledger).toBe(true)
      expect(r2.warnings.some(w => w.includes('missing'))).toBe(true)

      // 3. methodsSource parent is a file -> lstatEntry(propagateErrors) throws ENOTDIR -> warning
      rmSync(join(home, 'company/methods'), { force: true })
      rmSync(join(home, 'company'), { recursive: true, force: true })
      writeFileSync(join(home, 'company'), 'file-not-dir')
      const r3 = exportGovernance({ dshHome: home, workspace: ws, ledger: ok })
      expect(r3.methods).toBe(false)
      expect(r3.warnings.some(w => w.includes('unreadable'))).toBe(true)

      // 4. swapDirWithBackup throws on non-ENOENT rename error (target parent is a file)
      const blocker = join(tmp, 'blocker')
      const staging = join(tmp, 'staging')
      writeFileSync(blocker, 'x')
      mkdirSync(staging, { recursive: true })
      expect(() => { swapDirWithBackup(staging, join(blocker, 'exports')) }).toThrow()

      // 5. readLedgerExport on corrupt ledger.json returns undefined
      mkdirSync(join(ws, '.dsh-company/exports'), { recursive: true })
      writeFileSync(join(ws, '.dsh-company/exports/ledger.json'), '{not-json')
      expect(readLedgerExport(ws)).toBeUndefined()

      // 6. hasSymlinkDescendant on unreadable dir (chmod 0o000) returns true -> skips methods
      const { home: h2, ws: ws2, cleanup: c2 } = make()
      const unreadableDir = join(h2, 'company/methods/ceo/m1')
      try {
        if (process.getuid?.() !== 0) {
          chmodSync(unreadableDir, 0o000)
          const r4 = exportGovernance({ dshHome: h2, workspace: ws2 })
          expect(r4.methods).toBe(false)
        }
      } finally {
        chmodSync(unreadableDir, 0o755)
        c2()
      }

      // 7. oldMethods directory exists (plain dir) but contains a symlink descendant -> carryover skipped
      const { home: h3, ws: ws3, cleanup: c3 } = make()
      try {
        const oldMethodsDir = join(h3, 'old-methods')
        mkdirSync(oldMethodsDir, { recursive: true })
        writeFileSync(join(oldMethodsDir, 'real.md'), 'hi')
        mkdirSync(join(ws3, '.dsh-company/exports/methods/ceo'), { recursive: true })
        symlinkSync(join(oldMethodsDir, 'real.md'), join(ws3, '.dsh-company/exports/methods/ceo/link.md'))
        rmSync(join(h3, 'company/methods'), { recursive: true, force: true })
        const r5 = exportGovernance({ dshHome: h3, workspace: ws3 })
        expect(r5.methods).toBe(false)
        expect(r5.warnings.some(w => w.includes('carryover skipped'))).toBe(true)
      } finally {
        c3()
      }

      // 8. unreadable old ledger.json (chmod 0o000) logs warning and skips carryover without throwing
      if (process.getuid?.() !== 0) {
        const { home: h4, ws: ws4, cleanup: c4 } = make()
        const oldLedger = join(ws4, '.dsh-company/exports/ledger.json')
        const warnings: string[] = []
        const origWarn = console.warn
        console.warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')) }
        try {
          mkdirSync(join(ws4, '.dsh-company/exports'), { recursive: true })
          writeFileSync(oldLedger, '{"schema":1,"ledger":{"paths":{}}}')
          chmodSync(oldLedger, 0o000)
          const missing = { kind: 'domain' as const, read: (): PresentedLedgerState => ({ status: 'missing', path: 'x' }) }
          const r6 = exportGovernance({ dshHome: h4, workspace: ws4, ledger: missing })
          expect(r6.ledger).toBe(false)
          expect(warnings.some(msg => msg.includes('governance-export ledger carryover'))).toBe(true)
        } finally {
          console.warn = origWarn
          if (existsSync(oldLedger)) chmodSync(oldLedger, 0o644)
          c4()
        }
      }

      // 9. swapDirWithBackup logs rollback, staging cleanup, and backup cleanup failures cleanly
      const warnings: string[] = []
      const origWarn = console.warn
      console.warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')) }
      try {
        let step = 0
        expect(() => {
          swapDirWithBackup('/s', '/t', {
            rename: () => {
              step += 1
              if (step === 1) return
              throw new Error(`rename-${String(step)}`)
            },
            rm: () => { throw new Error('rm-staging') },
          })
        }).toThrow('rename-2')
        expect(warnings.some(msg => msg.includes('rollback failed') && msg.includes('rename-3'))).toBe(true)
        expect(warnings.some(msg => msg.includes('staging cleanup') && msg.includes('rm-staging'))).toBe(true)

        warnings.length = 0
        swapDirWithBackup('/s', '/t', {
          rename: () => {},
          rm: () => { throw new Error('rm-backup') },
        })
        expect(warnings.some(msg => msg.includes('backup cleanup') && msg.includes('rm-backup'))).toBe(true)
      } finally {
        console.warn = origWarn
      }

      // 10. corrupt prior ledger.json with ok ledger triggers clean rewrite
      const { home: h5, ws: ws5, cleanup: c5 } = make()
      try {
        mkdirSync(join(ws5, '.dsh-company/exports'), { recursive: true })
        writeFileSync(join(ws5, '.dsh-company/exports/ledger.json'), '{corrupt json')
        const ok = { kind: 'domain' as const, read: (): PresentedLedgerState => ({ status: 'ok', path: 'x', ledger: LEDGER }) }
        const r7 = exportGovernance({ dshHome: h5, workspace: ws5, ledger: ok })
        expect(r7.ledger).toBe(true)
        expect(readLedgerExport(ws5)).toMatchObject({ ledger: LEDGER })
      } finally {
        c5()
      }
    } finally {
      cleanup()
      rmSync(tmp, { recursive: true, force: true })
    }
  })
})
