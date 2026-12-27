/**
 * host 治理状态的可携带只读导出（2026-11-01 产品化 P4）。
 *
 * 为什么：方法层（禁止运行时自改）与 presented 账本（防篡改）必须留 home，不能让模型在
 * workspace 里改权威；但用户需要一个可备份/可读的 workspace 内快照。这里只写**派生导出**：
 * - `<workspace>/.dsh-company/exports/methods/`：`<home>/company/methods` 的快照；
 * - `<workspace>/.dsh-company/exports/ledger.json`：presented 账本的快照。
 * 导出不是第二权威；下次导出覆盖；恢复先恢复 home 权威，再由 host 重新导出。
 * 失败只 warn（不能连累 boot / present）。
 */
import {
  copyHostDirTree,
  copyHostFile,
  ensureHostDir,
  listDirectoryEntries,
  lstatEntry,
  plainDirectoryProblem,
  plainFileProblem,
  readHostTextStrict,
  removeHostPath,
  renameHostPath,
  writeFileExclusive,
} from '../fs/safe-file.ts'
import { RUN_BUNDLE_DIR } from '../../lib/shared/run-bundle-paths.ts'
import { isRecord } from '../../lib/shared/guards.ts'
import { join } from 'node:path'
import { assertCompanyWritesAllowed } from '../run-bundle/write-gate.ts'
import { targetWorkspaceWriteBlockReason } from '../run-bundle/bundle-manifest.ts'
import { ensureCompanyRoot, readCompanyText } from '../run-bundle/company-root.ts'
import { randomUUID } from 'node:crypto'
import type { PresentedLedger, PresentedLedgerState } from './presented-ledger.ts'
import { errorMessage, warnUnlessMissingFile, warnUnlessParseOrMissingFile, warnUnlessSyntaxError } from '../../lib/shared/error-message.ts'

const EXPORT_README = `# 治理导出（derived）

这里是 host 治理状态的可读快照，不是权威：

- \`methods/\` = \`<DSH_HOME>/company/methods\` 的快照；
- \`ledger.json\` = presented 审计账本（domain）的快照。

权威永远在 home。不要在这里编辑后期待生效；恢复时先恢复 home，再由 host 重新导出。
`

/** 导出可接受的最小账本读取面（domain store / 测试桩）。 */
export interface ExportLedgerSource {
  readonly kind: 'domain' | 'file' | 'legacy'
  read(): PresentedLedgerState
}

export interface GovernanceExportResult {
  readonly methods: boolean
  readonly ledger: boolean
  readonly warnings: readonly string[]
}

/**
 * 用 staging 目录替换 target：旧目录先 rename 成 backup，staging rename 成功后才删 backup；
 * 第二步失败把 backup rename 回去。非空目录不能用 rename 直接覆盖，所以「先删后 rename」会丢旧版（BUG-110）。
 * 依赖可注入：spec 用假 rename 模拟第二步失败。
 */
export function swapDirWithBackup(
  staging: string,
  target: string,
  deps: {
    readonly rename?: (from: string, to: string) => void
    readonly rm?: (path: string, options?: { recursive?: boolean; force?: boolean }) => void
  } = {},
): void {
  const rename = deps.rename ?? renameHostPath
  const rm = deps.rm ?? removeHostPath
  const backup = `${target}.bak-${String(process.pid)}-${randomUUID()}`
  let hadTarget = false
  try {
    rename(target, backup)
    hadTarget = true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  try {
    rename(staging, target)
  } catch (error) {
    if (hadTarget) {
      try {
        rename(backup, target)
      } catch (rollbackError: unknown) {
        // intentional-fallback: rollback failure must still preserve and rethrow original error
        console.warn(`[company-pack] governance-export rollback failed: ${errorMessage(rollbackError)}`)
      }
    }
    try {
      rm(staging, { recursive: true, force: true })
    } catch (cleanupError: unknown) {
      // intentional-fallback: staging cleanup failure must not mask original error
      warnUnlessMissingFile('company-pack:governance-export staging cleanup', cleanupError)
    }
    throw error
  }
  if (hadTarget) {
    try {
      rm(backup, { recursive: true, force: true })
    } catch (cleanupError: unknown) {
      // intentional-fallback: backup cleanup failure leaves stale backup dir only
      warnUnlessMissingFile('company-pack:governance-export backup cleanup', cleanupError)
    }
  }
}

/**
 * 导出治理快照。
 * @param options.dshHome - 权威 home。
 * @param options.workspace - 目标 workspace（**非空**；调用方保证）。
 * @param options.ledger - 账本读取面；缺席时只导方法层。
 * @param options.now - 时钟（测试）。
 */
/** Recursively reject any symlink entry inside an existing exports/methods directory (BUG-1029). */
function hasSymlinkDescendant(dir: string): boolean {
  let entries
  try {
    entries = listDirectoryEntries(dir)
  } catch (error: unknown) {
    // intentional-fallback: unreadable directory fails closed as unsafe
    warnUnlessMissingFile('company-pack:governance-export dir scan', error)
    return true
  }
  for (const entry of entries) {
    const child = join(dir, entry.name)
    const info = lstatEntry(child)
    if (info === null) return true
    if (info.isSymbolicLink()) return true
    if (info.isDirectory()) {
      if (hasSymlinkDescendant(child)) return true
      continue
    }
    if (!info.isFile()) return true
  }
  return false
}

export function exportGovernance(options: {
  readonly dshHome: string
  readonly workspace: string
  readonly ledger?: ExportLedgerSource
  readonly now?: Date
}): GovernanceExportResult {
  assertCompanyWritesAllowed()
  const warnings: string[] = []
  // BUG-147 + BUG-1092：先只读检查 .dsh-company 非软链/越界，再验目标盘写闸，最后才允许 create 目录。
  const companyDirProblem = plainDirectoryProblem(options.workspace, join(options.workspace, RUN_BUNDLE_DIR))
  if (companyDirProblem !== null && companyDirProblem !== 'missing') {
    return { methods: false, ledger: false, warnings: [`export root unsafe (${companyDirProblem})`] }
  }
  if (targetWorkspaceWriteBlockReason(options.workspace) !== null) {
    return { methods: false, ledger: false, warnings: ['target workspace is write-blocked (corrupt or newer bundle.json); governance export skipped'] }
  }
  let root: string
  try {
    root = ensureCompanyRoot(options.workspace, { create: true })
  } catch (error) {
    return { methods: false, ledger: false, warnings: [`导出根不安全：${errorMessage(error)}`] }
  }
  const exportRoot = join(root, 'exports')
  // BUG-827：exports 目录自身为软链/非目录时拒绝沿用或替换，防止将工作区外文件实体化拷入模型可读域。
  const exportProblem = plainDirectoryProblem(root, exportRoot)
  if (exportProblem !== null && exportProblem !== 'missing') {
    return {
      methods: false,
      ledger: false,
      warnings: [`exports directory is unsafe (${exportProblem}); carryover and swap skipped`],
    }
  }
  const staging = `${exportRoot}.tmp-${String(process.pid)}-${randomUUID()}`
  let methods = false
  let ledger = false
  try {
    removeHostPath(staging, { recursive: true, force: true })
    ensureHostDir(staging, { recursive: true })
    // 整个 exports/ 在同一 staging 里生成：README / methods / ledger 不会混代。
    writeFileExclusive(join(staging, 'README.md'), EXPORT_README)

    const methodsSource = join(options.dshHome, 'company/methods')
    const oldMethods = join(exportRoot, 'methods')
    let methodsSourceError: string | undefined
    const methodsSourceInfo = (() => {
      try { return lstatEntry(methodsSource, { propagateErrors: true }) } catch (error) {
        methodsSourceError = error instanceof Error ? error.message : String(error)
        return null
      }
    })()
    if (methodsSourceError !== undefined) {
      warnings.push(`methods source is unsafe/unreadable (${methodsSourceError}); export skipped`)
    } else if (methodsSourceInfo !== null) {
      // BUG-1092：主分支 methodsSource 同样拒绝软链/非目录/后代软链与特殊文件。
      if (methodsSourceInfo.isSymbolicLink() || !methodsSourceInfo.isDirectory() || hasSymlinkDescendant(methodsSource)) {
        warnings.push('methods source has unsafe path (symlink or non-regular file); export skipped')
      } else {
        copyHostDirTree(methodsSource, join(staging, 'methods'))
        methods = true
      }
    } else {
      const oldMethodsProblem = plainDirectoryProblem(root, oldMethods)
      if (oldMethodsProblem === null && !hasSymlinkDescendant(oldMethods)) {
        // 本次没有权威 methods（home 未建/暂不可读）：整目录替换不能因此删掉上一份可用快照（BUG-114）。
        copyHostDirTree(oldMethods, join(staging, 'methods'))
        warnings.push('methods 源不可用，沿用上次导出快照')
      } else if (oldMethodsProblem !== 'missing') {
        warnings.push(`exports/methods has unsafe path (${oldMethodsProblem ?? 'symlink'}); carryover skipped`)
      }
    }

    const oldLedgerPath = join(exportRoot, 'ledger.json')
    const oldLedgerProblem = plainFileProblem(root, oldLedgerPath)
    if (oldLedgerProblem !== null && oldLedgerProblem !== 'missing') {
      warnings.push(`exports/ledger.json has unsafe path (${oldLedgerProblem}); read and carryover skipped`)
    }

    /** 把上一份可用快照带进 staging（整目录替换不能因「本次没有源」而删数据；BUG-377）。 */
    const carryOldLedger = (): boolean => {
      if (oldLedgerProblem !== null) return false
      try {
        copyHostFile(oldLedgerPath, join(staging, 'ledger.json'))
        return true
      } catch (error: unknown) {
        // intentional-fallback: missing/unreadable prior ledger skips carryover
        warnUnlessMissingFile('company-pack:governance-export ledger carryover', error)
        return false
      }
    }

    if (options.ledger === undefined) {
      carryOldLedger()
    } else {
      const state = options.ledger.read()
      if (state.status === 'ok') {
        // 幂等：与上一份导出内容相同就不重写，避免 exportedAt 把「二启零变更」打红。
        let oldLedgerRaw: string | undefined
        let unchanged = false
        if (oldLedgerProblem === null) {
          try {
            oldLedgerRaw = readHostTextStrict(oldLedgerPath)
            const existing: unknown = JSON.parse(oldLedgerRaw)
            unchanged = isRecord(existing)
              && existing.source === options.ledger.kind
              && JSON.stringify(existing.ledger) === JSON.stringify(state.ledger)
          } catch (error: unknown) {
            // intentional-fallback: missing or corrupt prior ledger triggers rewrite
            warnUnlessParseOrMissingFile('company-pack:governance-export prior ledger read', error)
          }
        }
        if (!unchanged) {
          writeFileExclusive(join(staging, 'ledger.json'), `${JSON.stringify({
            schema: 1,
            exportedAt: (options.now ?? new Date()).toISOString(),
            source: options.ledger.kind,
            ledger: state.ledger satisfies PresentedLedger,
          }, null, 2)}\n`)
        } else if (oldLedgerRaw !== undefined) {
          // 内容不变：把已读旧 ledger 写入新快照，保持字节一致且避免二次 TOCTOU 读取。
          writeFileExclusive(join(staging, 'ledger.json'), oldLedgerRaw)
        }
        ledger = true
      } else if (state.status === 'corrupt' || state.status === 'unsupported') {
        warnings.push(`账本不可导出（${state.status}），本次不更新，沿用上次快照`)
        carryOldLedger()
      } else {
        // BUG-377：账本尚未建立（missing）与「坏账本」同处理——有旧快照就沿用并告警，
        // 没有旧快照才静默（真正的「从未导出过」）。
        const carried = carryOldLedger()
        if (carried) {
          ledger = true
          warnings.push('账本尚未建立（missing），沿用上次导出快照（可能是旧 workspace 的）')
        }
      }
    }

    swapDirWithBackup(staging, exportRoot)
  } catch (error) {
    warnings.push(`exports 导出失败（旧快照保留）：${errorMessage(error)}`)
    try {
      removeHostPath(staging, { recursive: true, force: true })
    } catch (cleanupError: unknown) {
      // intentional-fallback: cleanup failure must not mask primary export error
      warnUnlessMissingFile('company-pack:governance-export staging remove', cleanupError)
    }
    return { methods: false, ledger: false, warnings }
  }
  return { methods, ledger, warnings }
}

/** 读导出（测试/诊断用）；不存在返回 undefined。 */
export function readLedgerExport(workspace: string): unknown {
  const text = readCompanyText(workspace, 'exports/ledger.json')
  if (text === undefined) return undefined
  try {
    return JSON.parse(text)
  } catch (error: unknown) {
    // intentional-fallback: corrupt export JSON treated as absent
    warnUnlessSyntaxError('company-pack:readLedgerExport', error)
    return undefined
  }
}
