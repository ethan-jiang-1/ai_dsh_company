/**
 * S2 2B shared-projection path ownership (pure, client-safe).
 * Only whitelisted paths are visible to the Hub; everything else stays private.
 */
import { isRoleId, type RoleId } from '../shared/role-copy.ts'
import { RUN_BUNDLE_DIR } from '../shared/run-bundle-paths.ts'

export type SharedDocOwner = RoleId | 'host'

/** Resolve the sole owner of a whitelisted shared projection; undefined means never sync. */
export function sharedDocOwner(path: string): SharedDocOwner | undefined {
  if (path === '' || path.startsWith('/') || path.includes('\\') || path.includes('\0')) return undefined
  const parts = path.split('/')
  if (parts.some(part => part === '' || part === '.' || part === '..')) return undefined
  if (parts[0] !== RUN_BUNDLE_DIR) return undefined

  if (parts[1] === 'deliverables') {
    const slug = parts[2]
    if (typeof slug !== 'string' || slug === '') return undefined
    if (parts.length === 4 && parts[3] === 'final.md') return 'ceo'
    if (parts.length === 4 && parts[3] === 'meta.md') return 'ceo'
    if (parts.length === 5 && parts[3] === 'drafts') return draftOwner(parts[4])
    if (parts.length === 5 && parts[3] === 'signoffs') return roleOwner(parts[4])
    return undefined
  }

  if (parts[1] === 'kb') {
    if (parts.length === 3) return parts[2]?.endsWith('.md') === true ? 'host' : undefined
    if (parts.length === 4 && parts[3] === 'interface.md') {
      return isRoleId(parts[2] ?? '') ? parts[2] as RoleId : undefined
    }
    if (parts.length === 4 && parts[3] === 'CHARTER.md') return isRoleId(parts[2] ?? '') ? 'host' : undefined
    return undefined
  }

  if (parts[1] === 'signoffs' && parts.length === 3) return roleOwner(parts[2])
  return undefined
}

const NAMED_DRAFT_OWNER: ReadonlyMap<string, RoleId> = new Map([
  ['mrd.md', 'cmo'],
  ['strs.md', 'cmo'],
  ['prd.md', 'vp-eng'],
])

function draftOwner(filename: string | undefined): RoleId | undefined {
  if (typeof filename !== 'string') return undefined
  return NAMED_DRAFT_OWNER.get(filename) ?? roleOwner(filename)
}

function roleOwner(filename: string | undefined): RoleId | undefined {
  if (typeof filename !== 'string' || !filename.endsWith('.md')) return undefined
  const role = filename.slice(0, -'.md'.length)
  return isRoleId(role) ? role : undefined
}
