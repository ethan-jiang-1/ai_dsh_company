import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buildMarketIndex, repositoryWebUrl, stablePublishTimestamp, unpublishedVersionInIndex, updateStagedMarketIndex } from '../../../tools/lib/release/market-index.ts'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'

interface MarketPluginDoc {
  readonly name: string
  readonly title?: Readonly<Record<string, string | undefined>>
  readonly description?: Readonly<Record<string, string | undefined>>
  readonly author?: string
  readonly homepage?: string
  readonly repository?: { readonly url?: string; readonly directory?: string }
  readonly metadata: { readonly keywords?: readonly string[]; readonly category?: string }
  readonly versions: ReadonlyArray<{ readonly version: string; readonly engines: { readonly dsh?: string } }>
  readonly icon?: string
}
interface MarketIndexDoc {
  readonly plugins: readonly MarketPluginDoc[]
}
type PackManifestDoc = Record<string, unknown> & {
  readonly name: string
  readonly version: string
  readonly author?: string
  readonly homepage?: string
  readonly keywords?: string[]
  readonly engines?: { readonly dsh?: string }
}
interface LocaleDoc {
  readonly meta: { readonly title: string; readonly description: string }
}

const PACK = join(ROOT, 'packages/company-pack')
const manifest = JSON.parse(readFileSync(join(PACK, 'package.json'), 'utf8')) as PackManifestDoc
const locales = Object.fromEntries(
  (['en', 'zh'] as const).map(lang => [lang, JSON.parse(readFileSync(join(PACK, 'locale', `${lang}.json`), 'utf8')) as LocaleDoc]),
) as Record<'en' | 'zh', LocaleDoc>

const VALIDATOR_URL = pathToFileURL(join(ROOT, 'vendor/dsh/packages/util/plugin-market-index/lib/index.js')).href

async function loadParseMarketIndex(): Promise<(doc: unknown, url: string) => MarketIndexDoc> {
  const mod = await import(VALIDATOR_URL) as {
    readonly parseMarketIndex: (doc: unknown, url: string) => MarketIndexDoc
  }
  return mod.parseMarketIndex
}

describe('插件市场 index（format 1）', () => {
  it('manifest → 条目：DSH 真校验器接受，展示字段与 manifest/locale 对齐', async () => {
    const index = buildMarketIndex({ manifest, locales, publishTimestamp: 1_790_000_000 })
    const parseMarketIndex = await loadParseMarketIndex()
    const parsed = parseMarketIndex(index, 'https://example.invalid/index.json')
    const plugin = parsed.plugins[0]!
    expect(plugin.name).toBe(manifest.name)
    expect(plugin.title?.en).toBe(locales.en.meta.title)
    expect(plugin.title?.zh).toBe(locales.zh.meta.title)
    expect(plugin.description?.en).toBe(locales.en.meta.description)
    expect(plugin.author).toBe(manifest.author)
    expect(plugin.homepage).toBe(manifest.homepage)
    expect(plugin.repository?.url).toBe('https://github.com/ethan-jiang-1/ai_dsh_company')
    expect(plugin.repository?.directory).toBe('packages/company-pack')
    expect(plugin.metadata.keywords).toEqual(manifest.keywords)
    expect(plugin.versions[0]?.version).toBe(manifest.version)
    expect(plugin.versions[0]?.engines.dsh).toBe(manifest.engines?.dsh)
  })

  it('仓库根 market-index.json 与包版本一致，且被 DSH 校验器接受', async () => {
    const tracked: unknown = JSON.parse(readFileSync(join(ROOT, 'market-index.json'), 'utf8'))
    const parseMarketIndex = await loadParseMarketIndex()
    const parsed = parseMarketIndex(tracked, 'https://example.invalid/market-index.json')
    const plugin = parsed.plugins.find(item => item.name === manifest.name)
    expect(plugin, 'tracked index 缺本包条目').toBeDefined()
    expect(
      plugin?.versions.some(version => version.version === manifest.version),
      'tracked index 版本落后于 package.json（先跑 pnpm exec tsx tools/release/market-index.ts --prepare）',
    ).toBe(true)
    expect(plugin?.icon?.startsWith('data:image/svg+xml;base64,'), 'tracked index 图标应内联，单文件可托管').toBe(true)
    expect(plugin?.metadata.category).toBe('company')
  })

  it('同版本重复生成保持发布时间不变（tracked index 不被"生成时刻"弄脏）', () => {
    const existing = buildMarketIndex({ manifest, locales, publishTimestamp: 1_700_000_000, icon: 'data:image/svg+xml;base64,AA==' }) as Record<string, unknown>
    expect(
      stablePublishTimestamp({ existingIndex: existing, name: manifest.name, version: manifest.version, now: 1_800_000_000 }),
    ).toBe(1_700_000_000)
    expect(stablePublishTimestamp({ existingIndex: existing, name: manifest.name, version: '9.9.9', now: 1_800_000_000 })).toBe(1_800_000_000)
    expect(
      stablePublishTimestamp({
        existingIndex: existing, name: manifest.name, version: manifest.version, now: 1_800_000_000, refresh: true,
      }),
    ).toBe(1_800_000_000)
  })

  it('仓库网页 URL 去 git+ / .git，不把 clone URL 原样塞给市场', () => {
    expect(repositoryWebUrl('git+https://github.com/acme/pack.git')).toBe('https://github.com/acme/pack')
    expect(repositoryWebUrl('https://github.com/acme/pack/')).toBe('https://github.com/acme/pack')
  })

  it('托管前检查：served index 仍列 staged 未发布版本时命中该版本', () => {
    const index = buildMarketIndex({ manifest, locales, publishTimestamp: 1_790_000_000 }) as Record<string, unknown>
    expect(unpublishedVersionInIndex({ index, staged: { version: manifest.version, requiresPublish: true } })).toBe(manifest.version)
    expect(unpublishedVersionInIndex({ index, staged: { version: manifest.version, requiresPublish: false } })).toBeUndefined()
    expect(unpublishedVersionInIndex({ index, staged: undefined })).toBeUndefined()
    expect(unpublishedVersionInIndex({ index, staged: { version: '9.9.9', requiresPublish: true } })).toBeUndefined()
  })

  it('bump 联动更新 staged 哨兵：同步 version/since/reason，非法输入闭门拒绝', () => {
    const updated = updateStagedMarketIndex(
      {
        version: '0.11.12',
        requiresPublish: true,
        since: '2026-12-01',
        reason: '索引声明的 0.11.12 尚未发布到 npm registry',
      },
      { version: '0.11.13', since: '2026-12-03' },
    )
    expect(updated).toEqual({
      version: '0.11.13',
      requiresPublish: true,
      since: '2026-12-03',
      reason: '索引声明的 0.11.13 尚未发布到 npm registry',
    })
    const untouchedReason = updateStagedMarketIndex(
      { version: '0.11.12', requiresPublish: false, reason: 'keep 0.11.12 note' },
      { version: '0.11.13' },
    )
    expect(untouchedReason.reason).toBe('keep 0.11.12 note')
    expect(() => updateStagedMarketIndex(null, { version: '0.11.13' })).toThrow(TypeError)
    expect(() => updateStagedMarketIndex({ version: '0.11.12' }, { version: 'bad' })).toThrow(TypeError)
  })
})

describe('locale 与 tracked market index 的六角色描述', () => {
  it('不含 Five/五个角色，含 CMO；tracked index 与 locale 同源', () => {
    const tracked = JSON.parse(readFileSync(join(ROOT, 'market-index.json'), 'utf8')) as MarketIndexDoc
    const plugin = tracked.plugins.find(item => item.name === manifest.name)!
    for (const lang of ['en', 'zh'] as const) {
      const description = locales[lang].meta.description
      expect(description).not.toMatch(/Five role|五个角色/)
      expect(description).toContain('CMO')
      expect(plugin.description?.[lang]).toBe(description)
    }
  })
})
