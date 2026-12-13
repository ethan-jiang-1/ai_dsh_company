/**
 * dim8 守卫：归档索引（_backlog/_archive 下每个 README）的相对链接必须能打开，且每张归档卡必须可从根索引经归档内链接到达。
 *
 * 证明什么：索引断链、从根索引图上掉出去的卡。
 * 不证明什么：非索引正文的出链。冻结层允许腐烂（当时的 notes/、docs/、代码路径都算），不改写成现状。
 *
 * 为什么：卡从活跃区退役后，索引里的相对链接会随 notes 迁移静默失效；
 * 一张归档卡若从索引图上断开，就只能靠 grep 找回。退役流程见 _backlog/_archive/README.md「退役约束」。
 */
import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, normalize, relative, resolve } from 'node:path'
import { derivePrunedIds, isPrunedArchiveRelPath, readBacklogArchiveLedger } from '../../../tools/lib/repo/backlog-ledger.ts'

const ROOT = join(import.meta.dirname, '../../..')
const ARCHIVE = join(ROOT, '_backlog/_archive')
const ROOT_INDEX = join(ARCHIVE, 'README.md')
const LINK = /\]\(([^)\s]+)\)/g

function markdownUnder(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...markdownUnder(path))
    else if (entry.name.endsWith('.md')) out.push(path)
  }
  return out
}

/** 相对链接（去掉 #锚点）；外链与纯锚点不计。 */
function relativeTargets(file: string): string[] {
  const text = readFileSync(file, 'utf8')
  const targets: string[] = []
  for (const m of text.matchAll(LINK)) {
    const raw = m[1]?.replace(/^<|>$/g, '')
    if (raw === undefined || /^[a-z]+:/i.test(raw) || raw.startsWith('#')) continue
    const path = raw.split('#')[0]
    if (path === undefined) continue
    targets.push(resolve(dirname(file), path))
  }
  return targets
}

const files = markdownUnder(ARCHIVE)

describe('归档索引（_backlog/_archive）', () => {
  it('每个归档 README 的相对链接都能打开', () => {
    expect(files.filter(file => file.endsWith('/README.md')).length).toBeGreaterThan(0)
    const ledgerResult = readBacklogArchiveLedger(ROOT)
    expect(ledgerResult.problems).toEqual([])
    const derivedPruned = ledgerResult.ledger !== null ? derivePrunedIds(ledgerResult.ledger) : null
    const dead: string[] = []
    for (const file of files) {
      if (!file.endsWith('/README.md')) continue
      const relFile = relative(ROOT, file).replaceAll('\\', '/')
      const isTopicBanner = /^_backlog\/_archive\/research\/[^/]+\/README\.md$/.test(relFile)
      for (const target of relativeTargets(file)) {
        if (existsSync(target)) continue
        const relTarget = relative(ROOT, target).replaceAll('\\', '/')
        if (isTopicBanner && derivedPruned !== null && isPrunedArchiveRelPath(relTarget, derivedPruned)) continue
        dead.push(`${relFile} → ${relTarget}`)
      }
    }
    expect(dead).toEqual([])
  })

  it('每张归档 .md 都能从根索引经归档内链接到达（无孤儿卡）', () => {
    const reached = new Set<string>([normalize(ROOT_INDEX)])
    const queue = [normalize(ROOT_INDEX)]
    while (queue.length) {
      const file = queue.shift()!
      for (const target of relativeTargets(file)) {
        const n = normalize(target)
        if (!n.startsWith(ARCHIVE + '/') || !n.endsWith('.md') || reached.has(n) || !existsSync(n)) continue
        reached.add(n)
        queue.push(n)
      }
    }
    expect(files.length).toBeGreaterThan(0)
    const orphans = files.map(f => normalize(f)).filter(f => !reached.has(f)).map(f => relative(ROOT, f))
    expect(orphans).toEqual([])
  })

  it('README 声明退役约束并指向本守卫', () => {
    const readme = readFileSync(ROOT_INDEX, 'utf8')
    expect(readme).toMatch(/## 退役约束/)
    expect(readme).toMatch(/tests\/repo\/docs\/archive-index\.spec\.ts/)
  })
})
