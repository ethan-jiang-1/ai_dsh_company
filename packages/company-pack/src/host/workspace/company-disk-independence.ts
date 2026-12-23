/**
 * 公司盘独立性门禁（BUG-757）。
 *
 * 节点公司盘与值班投影盘必须是自带 `.dsh-company/bundle.json` 的独立根：
 * - 不得在 bootWorkspace 内（boot=self 的节点盘是正常形态）；
 * - 严格祖先链上不得存在已初始化公司盘（`.dsh-company/kb` 或 `deliverables`，含仅 kb 的盘）；
 * - `resolveCompanySessionRoot` 必须锚回该盘自身（行为断言，防止解析器未来漂移）。
 *
 * 本模块不改变 resolver 的会话语义（会话子目录仍锚回启动盘）；它只回答“这个盘能否作为
 * 独立节点/值班盘启动”的问题，供 dev:team 与 S4 部署启动器消费。
 */
import { dirname, join } from 'node:path'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { isInside, plainDirectoryProblem, plainFileProblem } from '../fs/safe-file.ts'
import { canonicalPath, hasSafeCompanyRoot } from '../run-bundle/paths.ts'
import { resolveCompanySessionRoot } from './session-company-root.ts'

export type CompanyDiskIndependenceProblemCode =
  | 'missing-disk'
  | 'not-directory'
  | 'missing-bundle'
  | 'inside-boot'
  | 'inside-company-ancestor'
  | 'not-self-root'

export interface CompanyDiskIndependenceProblem {
  readonly code: CompanyDiskIndependenceProblemCode
  readonly reason: string
}

export interface CompanyDiskIndependenceInput {
  readonly disk: string
  readonly bootWorkspace?: string
  /** Duty/node disks must not equal or nest their owner/boot disk; owner disks may equal their own boot. */
  readonly disallowEqualBoot?: boolean
}

/** 返回首个阻止该盘成为独立公司根的问题；`undefined` = 通过。 */
export function companyDiskIndependenceProblem(input: CompanyDiskIndependenceInput): CompanyDiskIndependenceProblem | undefined {
  const raw = input.disk.trim()
  if (raw === '') {
    return { code: 'missing-disk', reason: 'Company disk path is empty.' }
  }
  const disk = canonicalPath(raw)
  const directoryProblem = plainDirectoryProblem(disk, disk)
  if (directoryProblem === 'missing') {
    return { code: 'missing-disk', reason: `Company disk does not exist: ${raw}` }
  }
  if (directoryProblem !== null) {
    return { code: 'not-directory', reason: `Company disk is not a directory (${directoryProblem}): ${raw}` }
  }
  const bundleProblem = plainFileProblem(disk, join(disk, RUN_BUNDLE_PATHS.manifest))
  if (bundleProblem !== null) {
    return {
      code: 'missing-bundle',
      reason: `Company disk must carry its own plain .dsh-company/bundle.json (${bundleProblem}): ${raw}`,
    }
  }

  let boot: string | undefined
  if (typeof input.bootWorkspace === 'string' && input.bootWorkspace.trim() !== '') {
    boot = canonicalPath(input.bootWorkspace)
    const overlap = (boot !== disk && isInside(boot, disk))
      || (input.disallowEqualBoot === true && (boot === disk || isInside(disk, boot)))
    if (overlap) {
      return {
        code: 'inside-boot',
        reason: `Company disk overlaps its boot workspace (${boot}): ${disk}. `
          + 'A node or duty disk must live outside its owner workspace, not equal or nested within it.',
      }
    }
  }

  let cursor = dirname(disk)
  while (true) {
    if (hasSafeCompanyRoot(cursor, false)) {
      return {
        code: 'inside-company-ancestor',
        reason: `Company disk is nested under another initialized company disk (${cursor}): ${disk}. `
          + 'Move it to an independent root with its own bundle before starting.',
      }
    }
    const parent = dirname(cursor)
    if (parent === cursor) break
    cursor = parent
  }

  const withoutBoot = resolveCompanySessionRoot({ cwd: disk })
  if (withoutBoot.root !== disk) {
    return {
      code: 'not-self-root',
      reason: `Company disk does not resolve to itself (${String(withoutBoot.root)} vs ${disk}).`,
    }
  }
  if (boot !== undefined) {
    const withBoot = resolveCompanySessionRoot({ cwd: disk, bootWorkspace: boot })
    if (withBoot.root !== disk) {
      return {
        code: 'not-self-root',
        reason: `Company disk resolves to another root when boot is present (${String(withBoot.root)} vs ${disk}).`,
      }
    }
  }
  return undefined
}
