/**
 * 插件市场 index（format 1）的纯构造函数。
 *
 * 形状的唯一权威 = DSH 的 `@deepseek-ai/dsh-plugin-market-index`（vendor 内 built lib）；
 * 字段来源照 vendor 的 plugin-market-generator README：locale `meta`、manifest author/homepage/
 * repository/keywords、`engines.dsh`。这里不发明格式，只把本包 manifest 映射成条目；
 * 真校验在 `tools/release/market-index.mjs`（用 vendor 的 parseMarketIndex）。
 */

/** 市场声明的分类/标签/排序键；插件引用前必须先在这里声明。 */
const MARKET_METADATA = {
  categories: {
    company: { title: { en: 'Company & teams', zh: '公司与团队' } },
  },
  labels: {
    'dsh-plugin': { title: { en: 'DSH plugin', zh: 'DSH 插件' } },
    'multi-agent': { title: { en: 'Multi-agent', zh: '多智能体' } },
  },
  sortKeys: {
    published: { title: { en: 'Published', zh: '发布时间' }, order: 'desc' },
  },
}

export interface MarketManifest {
  name: string
  version: string
  description?: string | undefined
  author?: string | { name?: string | undefined } | undefined
  homepage?: string | undefined
  repository?: { url?: string | undefined; directory?: string | undefined } | undefined
  keywords?: readonly string[] | undefined
  engines?: { dsh?: string | undefined } | undefined
}

export interface MarketLocaleMeta {
  title?: string | undefined
  description?: string | undefined
}

/**
 * 已列版本的发布时间保持稳定：重复 `--prepare` 不因"生成时刻"改变已跟踪文件的字节。
 * 同 name+version 已有条目 → 沿用它的 publishTimestamp；版本变了或显式 refresh → 用 now。
 */
export function stablePublishTimestamp({
  existingIndex,
  name,
  version,
  now,
  refresh = false,
}: {
  existingIndex: unknown
  name: string
  version: string
  now: number
  refresh?: boolean
}): number {
  if (!refresh && existingIndex !== null && typeof existingIndex === 'object') {
    const rawPlugins = (existingIndex as { plugins?: unknown }).plugins
    const plugins: unknown[] = Array.isArray(rawPlugins) ? rawPlugins : []
    const plugin = plugins.find(
      item => item !== null && typeof item === 'object' && (item as { name?: unknown }).name === name,
    ) as { versions?: unknown } | undefined
    const rawVersions = plugin?.versions
    const versions: unknown[] = Array.isArray(rawVersions) ? rawVersions : []
    const listed = versions.find(
      item => item !== null && typeof item === 'object' && (item as { version?: unknown }).version === version,
    ) as { publishTimestamp?: unknown } | undefined
    const stamp = listed?.publishTimestamp
    if (typeof stamp === 'number' && Number.isInteger(stamp) && stamp > 0) return stamp
  }
  return now
}

/** 从 GitHub 仓库 URL 取市场要的网页 URL（去 `.git`；不保留 git+ 前缀）。 */
export function repositoryWebUrl(url: string): string {
  return url.replace(/^git\+/, '').replace(/\.git$/, '').replace(/\/+$/, '')
}

/** 本地化文本：英文必有；中文缺省回退英文（format 1 要求 en）。 */
function localized(en: string, zh?: string): { en: string; zh?: string } {
  return zh === undefined || zh === '' ? { en } : { en, zh }
}

/**
 * served index 里是否仍列着 staged（未发布）版本。
 * `--hosted` 用它挡“跳过 publish 直接托管”的路径：DSH 市场只认 npm，404 的版本装不上。
 * @returns 命中的版本；undefined = 可托管
 */
export function unpublishedVersionInIndex({
  index,
  staged,
}: {
  index: unknown
  staged?: { version?: unknown; requiresPublish?: unknown } | undefined
}): string | undefined {
  if (staged === undefined || staged.requiresPublish !== true) return undefined
  const version = staged.version
  if (typeof version !== 'string' || version === '') return undefined
  const rawPlugins = index !== null && typeof index === 'object' ? (index as { plugins?: unknown }).plugins : undefined
  const plugins: unknown[] = Array.isArray(rawPlugins) ? rawPlugins : []
  for (const plugin of plugins) {
    const rawVersions = plugin !== null && typeof plugin === 'object' ? (plugin as { versions?: unknown }).versions : undefined
    const versions: unknown[] = Array.isArray(rawVersions) ? rawVersions : []
    if (versions.some(entry => entry !== null && typeof entry === 'object' && (entry as { version?: unknown }).version === version)) {
      return version
    }
  }
  return undefined
}

/**
 * 随 `--bump` 同步更新 `market-index.staged.json`，避免包版本升了而 staged 哨兵仍指着旧版本。
 * 纯函数，不碰磁盘；仅在 `staged.requiresPublish === true` 时顺带刷新 reason 里的旧版本号。
 */
export function updateStagedMarketIndex(
  staged: unknown,
  { version, since }: { version: string; since?: string | undefined },
): Record<string, unknown> {
  if (staged === null || typeof staged !== 'object' || Array.isArray(staged)) {
    throw new TypeError('updateStagedMarketIndex: staged 必须是对象')
  }
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new TypeError(`updateStagedMarketIndex: 非法版本号 ${JSON.stringify(version)}`)
  }
  const rec = staged as Record<string, unknown>
  const previous = typeof rec.version === 'string' ? rec.version : ''
  const nextSince = typeof since === 'string' && since !== '' ? since : rec.since
  let reason = rec.reason
  if (rec.requiresPublish === true && typeof reason === 'string' && previous !== '') {
    reason = reason.replaceAll(previous, version)
  }
  return {
    ...rec,
    version,
    ...(nextSince === undefined ? {} : { since: nextSince }),
    ...(reason === undefined ? {} : { reason }),
  }
}

/**
 * 构造本包的 market index（一个插件、一个版本）。
 */
export function buildMarketIndex({
  manifest,
  locales,
  publishTimestamp,
  icon,
}: {
  manifest: MarketManifest
  locales: Record<string, { meta?: MarketLocaleMeta } | undefined>
  publishTimestamp: number
  icon?: string | undefined
}): {
  format: number
  title: { en: string; zh?: string }
  description: { en: string; zh?: string }
  metadata: typeof MARKET_METADATA
  plugins: Record<string, unknown>[]
} {
  const en = locales.en?.meta ?? {}
  const zh = locales.zh?.meta ?? {}
  const version = manifest.version
  const author = typeof manifest.author === 'string' ? manifest.author : manifest.author?.name
  const repository = manifest.repository?.url === undefined
    ? undefined
    : {
      url: repositoryWebUrl(manifest.repository.url),
      ...(manifest.repository.directory === undefined ? {} : { directory: manifest.repository.directory }),
    }
  const plugin: Record<string, unknown> = {
    name: manifest.name,
    title: localized(en.title ?? manifest.name, zh.title),
    description: localized(en.description ?? manifest.description ?? '', zh.description),
    ...(icon === undefined ? {} : { icon }),
    ...(author === undefined ? {} : { author }),
    ...(manifest.homepage === undefined ? {} : { homepage: manifest.homepage }),
    ...(repository === undefined ? {} : { repository }),
    metadata: {
      category: 'company',
      keywords: manifest.keywords === undefined ? [] : [...manifest.keywords],
      labels: ['dsh-plugin', 'multi-agent'],
      sortKeys: { published: publishTimestamp },
    },
    versions: [
      {
        version,
        publishTimestamp,
        source: { type: 'npm' },
        engines: manifest.engines?.dsh === undefined ? {} : { dsh: manifest.engines.dsh },
      },
    ],
  }
  return {
    format: 1,
    title: localized('Dream Team plugins', '梦之队插件'),
    description: localized('Plugins for the Dream Team company in DSH.', '梦之队公司在 DSH 里的插件索引。'),
    metadata: MARKET_METADATA,
    plugins: [plugin],
  }
}
