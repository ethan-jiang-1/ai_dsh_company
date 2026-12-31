/**
 * 客户端 CSS 源码守卫（2026-09-26 立，起因 = code-review 抓到的两类静默失败）：
 *
 * ① **令牌存在性**：`var(--dsw-xxx)` 写错名字（或令牌被上游改名）时，CSS **不报错**——
 *    有 fallback 就用 fallback、没 fallback 就整条声明失效。真实事故：`.wk-dag-wait` 写了
 *    `--dsw-alias-state-warning-primary`（真名 `state-warn-primary`）+ 硬编码 `#b8860b` 兜底
 *    ⇒ 徽章永远不跟主题。判据 = 我方引用的每个 `--dsw-*` 都必须在 **vendor client 面源码 CSS**
 *    里有定义（构建产物 `lib/` 不算事实源）。
 * ② **动画元素纯度**：带 `animation` 的元素上**不许再声明动画会动的属性**——CSS 级联里
 *    animation 声明高于普通作者声明，动画结束态会把作者值吃掉。这个坑已咬过两次：
 *    transform 覆盖 SVG 定位（2026-09-25 堆叠事故）、opacity 覆盖"完成态降透明"。
 * ③ **行首座位的尺寸上限**（2026-10-13 立）：官方行首座位是 16px 格（vendor `Rows.module.css`
 *    的 `.slot`），占用者声明宽度超过它就会两侧溢出——3 字药丸（32.45px）实际把标记推出行框、
 *    压到标题首字上（真几何判据 = `probes/browser-visual/cdp-probe.ts --audit-layout`）。
 *
 * 反证：把 client CSS 里的 `state-warn-primary` 改回 `state-warning-primary` ⇒ ① 红；
 *       把完成态降透明写回 `.wk-node { opacity: .55 }` ⇒ ② 红；
 *       把 `.wk-role-badge` 的 `width` 改成 32px ⇒ ③ 红。
 */
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { clearConversationPaneRoles, syncConversationPaneRole } from '../../../packages/company-pack/src/client/contract/pane-role.ts'
import { readAllClientCss, readClientGlobalCss } from '../../support/client-css-sources.ts'

const CLIENT_SRC = join(ROOT, 'packages', 'company-pack', 'src', 'client')
const STYLES = readAllClientCss()

/** 递归收集文件（只认后缀；跳过 node_modules 与构建产物 lib/）。 */
function collect(dir: string, suffix: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'lib') continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) collect(path, suffix, out)
    else if (entry.name.endsWith(suffix)) out.push(path)
  }
  return out
}

/** vendor client 面**源码** CSS 里定义过的全部 `--dsw-*` 令牌。 */
function vendorTokens(): Set<string> {
  const tokens = new Set<string>()
  for (const file of collect(join(ROOT, 'vendor', 'dsh', 'packages', 'client'), '.css')) {
    for (const match of readFileSync(file, 'utf8').matchAll(/(--dsw-[a-z0-9-]+)\s*:/g)) tokens.add(match[1]!)
  }
  return tokens
}

/** 我方 client 源码里 `var(--dsw-*)` 引用的全部令牌。 */
function ourTokens(): Map<string, string[]> {
  const used = new Map<string, string[]>()
  for (const file of collect(CLIENT_SRC, '.ts').concat(collect(CLIENT_SRC, '.tsx'), collect(CLIENT_SRC, '.css'))) {
    for (const match of readFileSync(file, 'utf8').matchAll(/var\((--dsw-[a-z0-9-]+)/g)) {
      const list = used.get(match[1]!) ?? []
      if (!list.includes(file)) list.push(file)
      used.set(match[1]!, list)
    }
  }
  return used
}

/** 去掉注释后切出顶层规则（够用即可：只关心选择器文本与声明块）。 */
function rules(source: string): { selector: string; full: string; body: string }[] {
  const stripped = source.replace(/\/\*[\s\S]*?\*\//g, '')
  return [...stripped.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .map(match => ({
      selector: match[1]!.trim().split('\n').pop()!.trim(),
      full: match[1]!.trim(),
      body: match[2]!,
    }))
    .filter(rule => !rule.selector.startsWith('@') && !rule.selector.startsWith('from') && !rule.selector.startsWith('to'))
}

describe('客户端 CSS：令牌存在性', () => {
  it('我方引用的每个 --dsw-* 都在 vendor 源码 CSS 里有定义（写错名 = 静默失效）', () => {
    const defined = vendorTokens()
    expect(defined.size).toBeGreaterThan(100)
    const missing = [...ourTokens().entries()].filter(([token]) => !defined.has(token))
    expect(missing, `未定义的令牌：${missing.map(([t, f]) => `${t}（${f.join(',')}）`).join('；')}`).toEqual([])
  })

  it('令牌引用不写硬编码颜色兜底（兜底会掩盖名字写错）', () => {
    const withFallback = [...STYLES.matchAll(/var\(--dsw-[a-z0-9-]+,\s*(#[0-9a-fA-F]{3,8}|rgba?\()/g)].map(m => m[0])
    expect(withFallback).toEqual([])
  })
})

describe('客户端 CSS：动画元素纯度（animation 声明高于作者声明）', () => {
  const animated = ['.wk-node', '.wk-edge']

  /** 取逗号选择器列表中每一条的最末复合选择器，判断是否直接落在被动画元素自身（含带属性/伪类后缀）。 */
  function targetsAnimatedSelf(fullSelector: string): string | null {
    for (const branch of fullSelector.split(',')) {
      const leaf = branch.trim().split(/\s+/).pop() ?? ''
      for (const cls of animated) {
        if (leaf === cls || leaf.startsWith(`${cls}[`) || leaf.startsWith(`${cls}:`) || leaf.startsWith(`${cls}.`)) {
          return branch.trim()
        }
      }
    }
    return null
  }

  it('带动画的元素自身（含属性选择器）不声明 opacity / transform（会被动画结束态吃掉）', () => {
    const offenders: string[] = []
    for (const rule of rules(STYLES)) {
      const hit = targetsAnimatedSelf(rule.full)
      if (hit === null) continue
      for (const property of ['opacity', 'transform']) {
        if (new RegExp(`(^|;|\\s)${property}\\s*:`).test(rule.body)) offenders.push(`${hit} { ${property} }`)
      }
    }
    expect(offenders, `动画元素上出现会被覆盖的属性：${offenders.join('；')}`).toEqual([])
  })

  it('完成态与依赖链淡化降透明均落在**不被动画的子元素**上（结构性钉子）', () => {
    const dim = rules(STYLES).find(rule => /^\.wk-node\[data-status='completed'\]\s+\./.test(rule.full))
    expect(dim, '找不到"完成态降透明"规则，或它没落在子元素上').toBeDefined()
    expect(dim!.body).toContain('opacity')
    expect(dim!.full).toContain('.wk-dag-card')

    const chainDim = rules(STYLES).find(rule => /\.wk-node\[data-dimmed=['"]true['"]\]\s+\.wk-dag-card/.test(rule.full))
    expect(chainDim, '找不到 DAG 依赖链高亮降透明规则，或它没落在子元素 .wk-dag-card 上').toBeDefined()
    expect(chainDim!.body).toContain('opacity')
  })
})

describe('客户端 CSS：行首座位的尺寸上限（2026-10-13 立）', () => {
  /**
   * 起因：`.wk-role-badge` 首版是 3 字药丸（32.45px），而官方座位是 **16px** 格且
   * `justify-content:center` ⇒ 居中后两侧各溢出一半。真 DOM 实测（真 web app 侧栏）：
   * 左溢 8.22px（标记被推出行框，窄窗里被容器边界切掉字母）、右溢 8.23px（吃掉 4px
   * 标题间隙、压到标题首字盒上）。修法 = 标记按 12px 设计（同格的计划任务时钟图标尺寸）。
   * 反证：把 `width: 12px` 改回 32px ⇒ 本门禁红（真几何判据 = probes/browser-visual/
   * sidebar-role-mark-probe.mjs，那档查真渲染盒）。
   */
  const seatCeiling = 16

  it(`座位占用者的声明宽度 ≤ ${String(seatCeiling)}px 且 box-sizing 为 border-box（内边距不许把盒子撑过座位）`, () => {
    const badge = rules(STYLES).find(rule => rule.selector === '.wk-role-badge')
    expect(badge, '找不到 .wk-role-badge 规则').toBeDefined()
    const width = /(^|;|\s)width:\s*([\d.]+)px/.exec(badge!.body)
    expect(width, '.wk-role-badge 没声明 px 宽度（无法核对座位上限）').not.toBeNull()
    expect(Number(width![2])).toBeLessThanOrEqual(seatCeiling)
    expect(badge!.body, 'box-sizing 不是 border-box：padding 会把渲染盒撑过座位').toContain('box-sizing: border-box')
  })
})

describe('客户端 CSS：角色色调（字母之外的第二个通道，2026-10-13 立）', () => {
  /**
   * 起因：只有单字母时，12px 的标记在侧栏快速扫读时区分度不够（用户 2026-10-13：*"他们 5 个
   * 必须有区别"*）。法 = 底色做第二通道：六角色各一条 `[data-wk-role='…']` 规则，底色令牌两两不同。
   * 真判据（底色互异 + 字/底对比度 ≥ 4.5 的**实测**值）= probes/browser-visual/
   * sidebar-role-mark-probe.mjs G6；本门禁只钉"五条规则在场且令牌不撞"。
   * 反证：把 vp-sales 的底色改成 `--dsw-static-amber-500`（与 vp-eng 同色）⇒ 本门禁红。
   */
  const tones = () => rules(STYLES)
    .filter(rule => /^\.wk-role-badge\[data-wk-role='[a-z-]+'\]$/.test(rule.selector))
    .map(rule => ({
      selector: rule.selector,
      background: /(^|;|\s)background:\s*([^;]+)/.exec(rule.body)?.[2]?.trim() ?? '',
      color: /(^|;|\s)color:\s*([^;]+)/.exec(rule.body)?.[2]?.trim() ?? '',
    }))

  it('六角色各有色调规则（cfo/coo/vp-eng/vp-sales/cmo 走 static 色相，ceo 走 adaptive 品牌对）', () => {
    const found = tones()
    const expectedSelectors = [
      ".wk-role-badge[data-wk-role='cfo']",
      ".wk-role-badge[data-wk-role='coo']",
      ".wk-role-badge[data-wk-role='vp-eng']",
      ".wk-role-badge[data-wk-role='vp-sales']",
      ".wk-role-badge[data-wk-role='cmo']",
    ]
    expect(found).toHaveLength(expectedSelectors.length)
    expect(new Set(found.map(t => t.selector))).toEqual(new Set(expectedSelectors))
    expect(found.every(t => t.background.includes('var(--dsw-') && t.color.includes('var(--dsw-')),
      `色调必须只用令牌：${found.map(t => `${t.selector} ${t.background}`).join('；')}`).toBe(true)
  })

  it('五个 static 底色两两不同，且都不等于 CEO 的品牌底（同色 = 第二通道失效）', () => {
    const backgrounds = tones().map(t => t.background)
    expect(new Set(backgrounds).size).toBe(backgrounds.length)
    expect(backgrounds).not.toContain('var(--dsw-alias-brand-primary)')
  })
})

// 负例留证 2026-12-09：BUG-644。把 `.wk-view` / `.wk-tab` 这些随培养全页壳退役的规则放回
// primitives.module.css ⇒ 本用例红（死规则会随全页壳一起"复活"成第二套布局事实）。
describe('客户端 CSS：退役的全页壳类不得回归（BUG-644）', () => {
  it('BUG-644：primitives.module.css 不再定义已退役的整页壳类', () => {
    const primitives = readFileSync(join(ROOT, 'packages/company-pack/src/client/contract/primitives.module.css'), 'utf8')
    for (const cls of ['wk-view', 'wk-view-tabs', 'wk-view-body', 'wk-tab', 'wk-motion', 'wk-visually-hidden']) {
      expect(primitives.includes(`.${cls}{`) || primitives.includes(`.${cls} {`) || primitives.includes(`.${cls}:`), `${cls} 已退役，不得回归`).toBe(false)
    }
  })
})

describe('客户端 CSS 与源码脆债反回归守卫（Wave S4）', () => {

  it('全部 client CSS 不含裸十六进制色值、>500 字重、1px 中性边框及旧黑客选择器', () => {
    expect(STYLES).not.toMatch(/#[0-9a-fA-F]{3,8}\b/)
    expect(STYLES).not.toMatch(/data-composer-seat|data-dsh-cultivation-view|dockkit-float/)
    expect(STYLES).not.toMatch(/border[^;]*\b1px\s+(?:solid|dashed)\s+var\(--dsw-alias-border-/)

    const heavyWeights = [...STYLES.matchAll(/font-weight:\s*([0-9]+|bold)\b/g)]
      .map(match => match[1]!)
      .filter(weight => weight === 'bold' || Number(weight) > 500)
    expect(heavyWeights).toEqual([])
  })

  // 负例留证 2026-12-08：BUG-632。把 `primitives.module.css` 的 `content: '\25B8'` 改回
  // `content: '\\25B8'` 后本用例立即红并点名 file:line（真页面同时露出字面量 `\25B8`）；
  // 还原后 38/38 复绿。
  it('BUG-632：真实 .css 文件里不出现 JS 模板串时代的双反斜杠转义（会把转义符本身渲染成字面文本）', () => {
    // `styles.ts`（JS 模板串）时代 CSS 转义要写两档：源码 `'\\\\25B8'` == CSS `'\25B8'`。
    // 迁成真实 `.css` 后必须降为一档，否则浏览器把 `\\25B8` 读成"转义反斜杠 + 文本 25B8"并在 UI 里
    // 原样显示（实测 = 作战室「任务拆解、委派依赖与协作动态」折叠头与规则弹窗的「补充做法」头）。
    const offenders: string[] = []
    for (const file of collect(CLIENT_SRC, '.css')) {
      readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
        if (line.includes('\\\\')) offenders.push(`${file}:${String(index + 1)} → ${line.trim()}`)
      })
    }
    expect(offenders).toEqual([])
  })

  it('client/src 不含 L2/L3 禁区占坑与 cultivation/startup 违规 useSyncExternalStore', () => {
    const clientFiles = collect(CLIENT_SRC, '.ts').concat(collect(CLIENT_SRC, '.tsx'))
    for (const file of clientFiles) {
      const text = readFileSync(file, 'utf8')
      expect(text, file).not.toMatch(/data-composer-seat|data-dsh-cultivation-view|dockkit-float|#16111f/)
      expect(text, file).not.toMatch(/conversation\.approval\.detail|sidebar\.toggle\.badge|uiConversation\.groups/)
    }

    const restricted = collect(join(CLIENT_SRC, 'cultivation'), '.ts')
      .concat(collect(join(CLIENT_SRC, 'cultivation'), '.tsx'))
      .concat(collect(join(CLIENT_SRC, 'startup'), '.ts'))
      .concat(collect(join(CLIENT_SRC, 'startup'), '.tsx'))
    for (const file of restricted) {
      expect(readFileSync(file, 'utf8'), file).not.toContain('useSyncExternalStore')
    }
  })
})

// 负例留证 2026-11-27：撤掉 .wk-ux-header-badge 等内嵌包装与 [data-presence-aside] 的 white-space: nowrap / flex-shrink: 0 或恢复 .wk-row-button 的
// width: 100% ⇒ 本守卫红；还原后绿。BUG-386
// 负例留证 2026-11-27：删掉 @media (max-width: 820px) 的 .wk-hq-cultivation-split 单列规则或把 .wk-hq-grid 改回 minmax(300px, 1fr) ⇒ 本守卫红；还原后绿。BUG-387
// 负例留证 2026-11-27：删掉 .wk-command-scope-hint 规则或恢复重复 .wk-guide-entry 声明 ⇒ BUG-398 用例红；还原后绿。BUG-398
// 负例留证 2026-11-27：恢复 --dsw-alias-bg-layer-2 高亮/轨道背景或去掉 .wk-cultivation-body-input 的 box-sizing: border-box ⇒ Light 白底隐身且 390px 右溢
// +18px（BUG-402）；替换浅色可见令牌与 border-box 后绿。BUG-402
// 负例留证 2026-11-27：恢复 focus-visible outline: none 或把 :root[data-wk-role] body::before z-index 设回 2147483647 ⇒
// 键盘焦点框丢失且角色顶带压过弹窗（BUG-403）；修复后绿。BUG-403
// 负例留证 2026-11-28：删除 .wk-role-motions / .wk-role-motion-row / .wk-resource-draft-btn / .wk-hq-row > :not(.wk-hq-row-label) 规则 ⇒
// 高管档案近期动议退回 11rem 定宽 flex 挤窄、草稿芯片失样式且 HQ 列表「进入会话」按钮遇长文案竖折成两行（BUG-411）；补齐样式规则后绿。BUG-411
describe('客户端 CSS：窄栏不换行护栏与响应式折叠（BUG-386 / BUG-387）', () => {
  it('BUG-386：五处内嵌 slot 包装类与旁路按钮禁止单字竖折，.wk-row-button 使用 min-width: 0 而非 width: 100%', () => {
    const parsed = rules(STYLES)
    const inlineWrap = parsed.find(r => r.full.includes('.wk-ux-header-badge') && r.full.includes('.wk-doc-actions'))
    expect(inlineWrap, '找不到五处内嵌 slot 包装规则').toBeDefined()
    expect(inlineWrap!.body).toContain('white-space: nowrap')
    expect(inlineWrap!.body).toContain('flex-shrink: 0')

    const rowBtn = parsed.find(r => r.selector === '.wk-row-button')
    expect(rowBtn, '找不到 .wk-row-button').toBeDefined()
    expect(rowBtn!.body).toContain('min-width: 0')
    expect(rowBtn!.body).not.toMatch(/\bwidth:\s*100%/)

    const asideBtn = parsed.find(r => r.full.includes('[data-presence-aside]'))
    expect(asideBtn, '找不到 [data-presence-aside] 规则').toBeDefined()
    expect(asideBtn!.body).toContain('white-space: nowrap')
    expect(asideBtn!.body).toMatch(/flex(?:-shrink)?:\s*(?:0\s+0\s+auto|0)/)
  })

  it('BUG-387：390px 窄视口下 HQ 网格不强制 300px 溢出且培养工坊在 <= 820px 折叠单列', () => {
    const hqGrid = rules(STYLES).find(r => r.selector === '.wk-hq-grid')
    expect(hqGrid, '找不到 .wk-hq-grid').toBeDefined()
    expect(hqGrid!.body).toContain('min(100%, 300px)')

    const mediaBlock = (() => {
      const blocks: string[] = []
      const re = /@media\s*\(\s*max-width:\s*820px\s*\)\s*\{/g
      for (const m of STYLES.matchAll(re)) {
        const open = (m.index ?? 0) + m[0].length - 1
        let depth = 0
        for (let i = open; i < STYLES.length; i++) {
          if (STYLES[i] === '{') depth++
          else if (STYLES[i] === '}') {
            depth--
            if (depth === 0) {
              blocks.push(STYLES.slice(open + 1, i))
              break
            }
          }
        }
      }
      return blocks.join('\n')
    })()
    expect(mediaBlock).toContain('.wk-hq-cultivation-split')
    expect(mediaBlock).toContain('minmax(0, 1fr)')
  })

  it('BUG-398：补齐 .wk-command-scope-hint 样式且消除重复的 .wk-guide-entry 定义', () => {
    const parsed = rules(STYLES)
    const hintRule = parsed.find(r => r.selector === '.wk-command-scope-hint')
    expect(hintRule, '找不到 .wk-command-scope-hint').toBeDefined()
    expect(hintRule!.body).toContain('white-space: nowrap')

    const guideEntryRules = parsed.filter(r => r.selector === '.wk-guide-entry')
    expect(guideEntryRules).toHaveLength(1)
    const guideLabelRules = parsed.filter(r => r.selector === '.wk-guide-entry-label')
    expect(guideLabelRules).toHaveLength(1)
  })

  it('BUG-402：禁用 Light 态纯白层令牌 --dsw-alias-bg-layer-2，并为 .wk-cultivation-body-input 声明 border-box', () => {
    expect(STYLES).not.toContain('--dsw-alias-bg-layer-2')
    const parsed = rules(STYLES)
    const hlRule = parsed.find(r => r.selector === ".wk-deliverable-row[data-highlighted='true']")
    expect(hlRule?.body).toContain('--dsw-alias-interactive-bg-active')
    const taRule = parsed.find(r => r.selector === '.wk-cultivation-body-input')
    expect(taRule?.body).toContain('box-sizing: border-box')
  })

  it('BUG-403：保留 :focus-visible 焦点框并将角色顶带 z-index 控制在官方 Modal(1000) 以下', () => {
    const parsed = rules(STYLES)
    for (const rule of parsed) {
      if (rule.full.includes(':focus-visible')) {
        expect(rule.body, rule.full).not.toMatch(/\boutline:\s*none\b/)
      }
    }
    const roleRibbon = parsed.find(r => r.selector === ':root[data-wk-role] body::before')
    expect(roleRibbon).toBeDefined()
    const zMatch = /\bz-index:\s*(\d+)/.exec(roleRibbon!.body)
    expect(zMatch).not.toBeNull()
    expect(Number(zMatch![1])).toBeLessThan(1000)
  })
})

describe('客户端 CSS 与原语标尺反回归守卫（W1/W2）', () => {
  it('全部 client CSS 不含离标或未令牌化像素圆角（除 6px 微进度条 .wk-bar 3px 豁免）且已撤掉 .wk-pane-strip', () => {
    const offScaleRadii = [...STYLES.matchAll(/border-radius:\s*(6|7|9|10)px\b/g)].map(m => m[0])
    expect(offScaleRadii).toEqual([])
    const nonTokenPxRadii = [...STYLES.matchAll(/border-radius:\s*(\d+)px\b/g)]
      .map(m => Number(m[1]))
      .filter(px => px !== 3 && px < 999)
    expect(nonTokenPxRadii).toEqual([])
    expect(STYLES).not.toContain('.wk-pane-strip')
  })

  it('W2 userText 角色芯片定义并真实消费 --wk-chip-accent（六角色互有色标通道）', () => {
    expect(STYLES).toMatch(/var\(--wk-chip-accent\b/)
    for (const role of ['ceo', 'vp-eng', 'vp-sales', 'coo', 'cfo', 'cmo']) {
      expect(STYLES).toContain(`.wk-role-chip-wrap[data-role="${role}"]`)
    }
  })

  it('client/src 不含原生 <select> 与 <table className="wk-table"> 粗犷表单/表格控件', () => {
    const clientFiles = collect(CLIENT_SRC, '.ts').concat(collect(CLIENT_SRC, '.tsx'))
    for (const file of clientFiles) {
      const text = readFileSync(file, 'utf8')
      expect(text, file).not.toMatch(/<select\b/)
      expect(text, file).not.toMatch(/<table\b/)
    }
  })

  it('P1：六高管 .wk-role-avatar 互有 WCAG AA 色系、搜索框 100% 撑宽、右栏看板垂直堆叠、策略控件等宽与待双签琥珀边框', () => {
    const parsed = rules(STYLES)
    const avatarRules = parsed
      .filter(rule => /^\.wk-role-avatar\[data-role='[a-z-]+'\]$/.test(rule.selector))
      .map(rule => ({
        selector: rule.selector,
        background: /(^|;|\s)background:\s*([^;]+)/.exec(rule.body)?.[2]?.trim() ?? '',
        color: /(^|;|\s)color:\s*([^;]+)/.exec(rule.body)?.[2]?.trim() ?? '',
      }))
    expect(avatarRules.map(r => r.selector)).toEqual([
      ".wk-role-avatar[data-role='ceo']",
      ".wk-role-avatar[data-role='cfo']",
      ".wk-role-avatar[data-role='coo']",
      ".wk-role-avatar[data-role='vp-eng']",
      ".wk-role-avatar[data-role='vp-sales']",
      ".wk-role-avatar[data-role='cmo']",
    ])
    expect(new Set(avatarRules.map(r => r.background)).size).toBe(6)
    expect(avatarRules.every(r => r.background.includes('var(--dsw-') && r.color.includes('var(--dsw-'))).toBe(true)

    const searchBar = parsed.find(r => r.selector === '.wk-search-bar')
    expect(searchBar?.body).toContain('width: 100%')
    const searchInput = parsed.find(r => r.full.includes('.wk-search-bar input'))
    expect(searchInput?.body).toContain('width: 100%')

    const hubBoard = parsed.find(r => r.selector === '.wk-hub-body .wk-board')
    expect(hubBoard?.body).toContain('flex-direction: column')
    const hubCol = parsed.find(r => r.selector === '.wk-hub-body .wk-column')
    expect(hubCol?.body).toContain('min-width: 0')

    const strategyCtrl = parsed.find(r => r.selector === '.wk-strategy-row-control > :first-child')
    expect(strategyCtrl?.body).toContain('flex: 1 1 0')

    const signoffAccent = parsed.find(r => r.full.includes('.wk-signoff-composer') && r.full.includes("data-state='running'"))
    expect(signoffAccent?.body).toContain('--dsw-alias-state-warn-primary')
  })

  it('BUG-411：高管档案近期动议采用纵向两行堆叠（.wk-role-motion-row）、草稿芯片带可读对齐样式且 HQ 行按钮禁竖折', () => {
    const parsed = rules(STYLES)
    const motionRow = parsed.find(r => r.selector === '.wk-role-motion-row')
    expect(motionRow, '找不到 .wk-role-motion-row').toBeDefined()
    expect(motionRow!.body).toContain('flex-direction: column')
    const motionHead = parsed.find(r => r.selector === '.wk-role-motion-head')
    expect(motionHead, '找不到 .wk-role-motion-head').toBeDefined()
    expect(motionHead!.body).toContain('justify-content: space-between')
    const motionMeta = parsed.find(r => r.selector === '.wk-role-motion-head > .wk-role-motion-meta')
    expect(motionMeta, '找不到 .wk-role-motion-head > .wk-role-motion-meta').toBeDefined()
    expect(motionMeta!.body).toContain('flex: none')
    expect(motionMeta!.body).toContain('white-space: nowrap')
    const draftBtn = parsed.find(r => r.selector === '.wk-resource-draft-btn')
    expect(draftBtn, '找不到 .wk-resource-draft-btn').toBeDefined()
    expect(draftBtn!.body).toContain('align-items: center')
    const hqRowFixed = parsed.find(r => r.selector === '.wk-hq-row > :not(.wk-hq-row-label)')
    expect(hqRowFixed, '找不到 .wk-hq-row > :not(.wk-hq-row-label)').toBeDefined()
    expect(hqRowFixed!.body).toContain('flex: none')
    expect(hqRowFixed!.body).toContain('white-space: nowrap')
    const hqRowLabel = parsed.find(r => r.selector === '.wk-hq-row-label')
    expect(hqRowLabel, '找不到 .wk-hq-row-label').toBeDefined()
    expect(hqRowLabel!.body).toContain('flex: 1 1 0')
  })

  // 负例留证 2026-11-28：.wk-session-pulse 沿用反转令牌 --dsw-alias-label-primary、保留 .wk-cultivation-confirm width: 100%、
  // 缺 .wk-tag-wrap / .wk-hq-cultivation-chat sticky ⇒ 本用例红；修复后绿。BUG-412 / BUG-413 / BUG-414
  // 负例留证 2026-12-05：BUG-559 —— 去掉 `.wk-hub-bar` 的 `flex: none`（回默认 shrink）⇒ 内容多时头部被压扁；本用例红；加 flex:none 后绿。
  it('BUG-559：hub 头部不参与纵向收缩，不再被 body 盖住二级页签', () => {
    const parsed = rules(STYLES)
    const hubBar = parsed.find(r => r.selector === '.wk-hub-bar')
    expect(hubBar?.body).toContain('flex: none')
    expect(hubBar?.body).not.toContain('overflow-x: auto')
  })

  // 负例留证 2026-12-05：BUG-560 —— 把 `overflow-x: auto` 放回 `[role="tablist"]` 自身 ⇒ 滑块按 clientWidth 与真实选中项错位；本用例红；抽出滚动壳后绿。
  it('BUG-560：SegmentedControl 的 tablist 不再自任滚动视口，滚动交给外层壳', () => {
    const parsed = rules(STYLES)
    const tablistScroll = parsed.find(r => r.selector === '.wk-tablist-scroll')
    expect(tablistScroll?.body).toContain('overflow-x: auto')
    expect(tablistScroll?.body).toContain('min-width: 0')
    const ownTablistScroll = parsed.find(r => r.full.includes('[role="tablist"]') && r.body.includes('overflow-x'))
    expect(ownTablistScroll, '[role="tablist"] 不应再自任横向滚动视口（滑块 100% 参照 clientWidth）').toBeUndefined()
  })

  // 负例留证 2026-12-05：BUG-561 —— 删掉 7 处长串断词或 `.wk-delegation-trigger` 换行 ⇒ 390px 下卡片横向撑破、状态 Tag 被挤出；本用例红；补齐后绿。
  it('BUG-561：对话流四类卡片长串断词且 trigger 换行，390px 不溢出', () => {
    const parsed = rules(STYLES)
    const wrapTargets = [
      '.wk-delegation-role',
      '.wk-delegation-title',
      '.wk-delegation-pre',
      '.wk-signoff-value',
      '.wk-signoff-note',
      '.wk-cmd-card-summary',
      '.wk-cmd-card-list',
    ]
    for (const selector of wrapTargets) {
      const bodies = parsed
        .filter(r => r.selector === selector || r.full.split(',').map(s => s.trim()).includes(selector))
        .map(r => r.body)
        .join('\n')
      expect(bodies, `${selector} 缺少 overflow-wrap:anywhere 断词`).toContain('overflow-wrap: anywhere')
      expect(bodies, `${selector} 缺少 min-width: 0`).toContain('min-width: 0')
    }
    const trigger = parsed.find(r => r.selector === '.wk-delegation-trigger')
    expect(trigger?.body).toContain('flex-wrap: wrap')
  })

  // 负例留证 2026-12-05：BUG-545 / 2026-12-07：BUG-613 —— 空白培养会话没有 viewArea 时滚动列不压底 ⇒ composer 吸顶、斜杠菜单被夹成 10px；
  // 而用 justify-content: flex-end 在多轮溢出时会把顶部消息截进 scrollTop < 0 不可滚区 ⇒ 改用子座 margin-top: auto 后双态全绿。
  it('BUG-545 & BUG-613：培养工坊滚动列用 margin-top: auto 沉底且禁 justify-content: flex-end 截断顶部消息', () => {
    const parsed = rules(STYLES)
    const emptySession = parsed.find(r => r.full.includes('.wk-hq-cultivation-chat') && r.full.includes('[data-conversation-scroll]') && !r.full.includes('>'))
    expect(emptySession?.body ?? '').not.toContain('justify-content: flex-end')
    const seatAnchor = parsed.find(r =>
      r.full.includes(".wk-hq-cultivation-chat [data-conversation-scroll] > [data-conversation-region='composer']"),
    )
    expect(seatAnchor?.body, '空白培养会话滚动列子座需设 margin-top: auto').toContain('margin-top: auto')
  })

  // 负例留证 2026-12-07：BUG-611 —— DSH 0.2.2 右栏 .tabBody 设 overflow:hidden 且 height:100%，
  // .wk-resource-pane 与 .wk-guide-hub 缺内部滚动契约 ⇒ 超长卷宗与今日案头硬裁切不可滚；补齐 height:100% + min-height:0 + overflow-y:auto 后绿。BUG-611
  it('BUG-611：右栏 .wk-resource-pane 与 .wk-guide-hub 自持垂直滚动容器以适配 0.2.2 .tabBody { overflow: hidden }', () => {
    const parsed = rules(STYLES)
    for (const selector of ['.wk-resource-pane', '.wk-guide-hub']) {
      const rule = parsed.find(r => r.selector === selector)
      expect(rule, `缺少 ${selector} 样式规则`).toBeDefined()
      expect(rule!.body, `${selector} 缺 height: 100%`).toContain('height: 100%')
      expect(rule!.body, `${selector} 缺 min-height: 0`).toContain('min-height: 0')
      expect(rule!.body, `${selector} 缺 overflow-y: auto`).toMatch(/\boverflow(?:-y)?\s*:\s*auto\b/)
    }
  })

  // 负例留证 2026-12-07：BUG-615 —— Signoff 动作行缺 flex-wrap、HQ 校验表单用 > input 漏掉 DSH <Input> <span> 包装、立规矩弹窗缺 max-height:100%/内滚、
  // 设置角色行仅 480px 视口堆叠 ⇒ 窄/矮视口裁切挤碎；全部适配后绿。BUG-615
  it('BUG-615：Signoff 动作换行、HQ 校验首子代弹性、立规矩 Modal 限高内滚与默认角色控件换行', () => {
    const css = STYLES.replace(/\/\*[\s\S]*?\*\//g, '')
    const parsed = rules(STYLES)

    const signoffActions = parsed.find(r => r.full.includes('.wk-signoff-actions'))
    expect(signoffActions?.body, '.wk-signoff-actions 缺少 flex-wrap: wrap').toContain('flex-wrap: wrap')

    const verifyForm = parsed.find(r => r.selector === '.wk-hq-rule-verify-form')
    expect(verifyForm?.body, '.wk-hq-rule-verify-form 缺少 flex-wrap: wrap').toContain('flex-wrap: wrap')
    expect(css).not.toMatch(/\.wk-hq-rule-verify-form\s*>\s*input\b/)
    const verifyFirstChild = parsed.find(r => r.selector === '.wk-hq-rule-verify-form > :first-child')
    expect(verifyFirstChild?.body, '.wk-hq-rule-verify-form > :first-child 缺少 min-width: 0').toContain('min-width: 0')

    const coachingModal = parsed.find(r => r.selector === "[role='dialog'].wk-coaching-modal")
    expect(coachingModal?.body, '.wk-coaching-modal 缺少 max-height: 100%').toContain('max-height: 100%')
    const coachingContent = parsed.find(r => r.selector === "[role='dialog'].wk-coaching-modal .wk-coaching-modal-content")
    expect(coachingContent?.body, '.wk-coaching-modal-content 缺少 overflow-y: auto').toContain('overflow-y: auto')

    const defaultRole = parsed.find(r => r.selector === '.wk-default-role')
    expect(defaultRole?.body, '.wk-default-role 缺少 flex-wrap: wrap').toContain('flex-wrap: wrap')
    expect(defaultRole?.body, '.wk-default-role 缺少 max-width: 100%').toContain('max-width: 100%')
    const defaultRoleError = parsed.find(r => r.selector === '.wk-default-role-error')
    expect(defaultRoleError?.body, '.wk-default-role-error 缺少 flex-basis: 100%').toContain('flex-basis: 100%')
  })

  // 负例留证 2026-12-05：BUG-551 —— 实例横幅把 `position:fixed; top:0` 与低对比旧令牌写在 DOM 内联样式里 ⇒ 遮挡顶栏且对比度 2.75:1；本用例红；迁入 styles.ts 底部浮层后绿。
  it('BUG-551：实例横幅由 global.css 的底部高对比浮层承担', () => {
    const parsed = rules(STYLES)
    const banner = parsed.find(r => r.selector === '#dsh-instance-guard-banner')
    expect(banner?.body).toContain('position: fixed')
    expect(banner?.body).toContain('bottom:')
    expect(banner?.body).toContain('z-index: 900')
    expect(banner?.body).toContain('--dsw-alias-label-primary')
  })

  it('BUG-412/413/414：脉搏卡静态高对比折行、无撤回弹窗 width:100% 覆写、工坊右侧粘性且长标签/出处防溢裁', () => {
    const parsed = rules(STYLES)
    const pulse = parsed.find(r => r.selector === '.wk-session-pulse')
    expect(pulse?.body).toContain('--dsw-static-neutral-00')
    expect(pulse?.body).toContain('flex-wrap: wrap')
    const hoverPreview = parsed.find(r => r.selector === '.wk-hover-preview')
    expect(hoverPreview?.body).toContain('max-height: 260px')
    expect(hoverPreview?.body).toContain('overflow: auto')

    expect(STYLES).not.toContain('.wk-cultivation-confirm')

    const chatPane = parsed.find(r => r.selector === '.wk-hq-cultivation-chat')
    expect(chatPane?.body).toContain('position: sticky')
    const tagWrap = parsed.find(r => r.selector === '.wk-tag-wrap')
    expect(tagWrap?.body).toContain('white-space: normal')
    const sourceLabel = parsed.find(r => r.selector === '.wk-cultivation-source > span:first-child')
    expect(sourceLabel?.body).toContain('white-space: nowrap')
  })

  // 负例留证 2026-11-28：去掉 .wk-strategy-input 的 min-width 弹性基础、
  // 移除 .wk-strategy-meta-row / .wk-strategy-input:has(input:disabled) 或移除 .wk-signoff-composer:focus-visible ⇒ 本用例红；修复后绿。BUG-419
  it('BUG-419：StrategyPanel wiki 控件保底宽且标签进 meta 行、disabled 映射包装器、Signoff 保留 focus-visible 轮廓', () => {
    const parsed = rules(STYLES)
    const wikiCtrl = parsed.find(r => r.selector === '.wk-strategy-row-control > .wk-strategy-input')
    expect(wikiCtrl?.body).toContain('flex: 1 1 140px')
    const metaRow = parsed.find(r => r.selector === '.wk-strategy-meta-row')
    expect(metaRow?.body).toContain('flex-wrap: wrap')
    const disabledRule = parsed.find(r => r.full.includes('.wk-strategy-input:has(input:disabled)'))
    expect(disabledRule?.body).toContain('opacity:')
    const signoffFocus = parsed.find(r => r.full.includes('.wk-signoff-composer:focus-visible'))
    expect(signoffFocus?.body).toContain('outline:')
  })

  it('Hero 标题邻接隐藏守卫：用自有 [data-company-hero-brand] 隐藏上游探索未至之境兄弟节点并支持换行', () => {
    const parsed = rules(STYLES)
    const hideUpstream = parsed.find(r => r.selector === "span:has(> [data-slot='conversation.hero.brand.mark'] > [data-company-hero-brand]) + span")
    expect(hideUpstream, '找不到隐藏上游 Hero 标题兄弟节点的规则').toBeDefined()
    expect(hideUpstream!.body).toMatch(/\bdisplay:\s*none\b/)

    const hitboxWrap = parsed.find(r => r.selector === "span:has(> [data-slot='conversation.hero.brand.mark'] > [data-company-hero-brand])")
    expect(hitboxWrap, '找不到 Hero 徽标+标题容器换行规则').toBeDefined()
    expect(hitboxWrap!.body).toContain('flex-wrap: wrap')

    const heroTitle = parsed.find(r => r.selector === '.wk-hero-title-group')
    expect(heroTitle, '找不到 .wk-hero-title-group 规则').toBeDefined()
    expect(heroTitle!.body).toContain('min-width: 0')
  })

  // 负例留证 2026-12-04：① .wk-session-signal 回退静态绿/蓝且 .wk-session-pulse 漏覆写 [data-tone='info'] ⇒ BUG-440 红；
  // ② .wk-command-scope-hint 写 flex-shrink: 0 或 .wk-strategy-button 高 32px 且缺 min-width: 0 ⇒ BUG-441 红；修复并清理 .wk-hero-options 后全绿。
  // BUG-440 / BUG-441
  it('BUG-440 / BUG-441：侧栏信号与深底悬停卡高对比、窄屏左槽可收缩省略且与原生 28px 对齐、清理死类 .wk-hero-options', () => {
    const parsed = rules(STYLES)
    const sigInit = parsed.find(r => r.selector === ".wk-session-signal[data-company-signal='initiative']")
    const sigDeliv = parsed.find(r => r.selector === ".wk-session-signal[data-company-signal='delivered']")
    expect(sigInit?.body).toContain('color-mix(')
    expect(sigInit?.body).toContain('--dsw-alias-state-business-primary')
    expect(sigDeliv?.body).toContain('color-mix(')
    expect(sigDeliv?.body).toContain('--dsw-alias-state-success-primary')

    const pulseInfo = parsed.find(r => r.selector === ".wk-session-pulse [data-tone='info']")
    expect(pulseInfo?.body).toContain('--dsw-static-deepseek-300')

    const hint = parsed.find(r => r.selector === '.wk-command-scope-hint')
    expect(hint?.body).toContain('min-width: 0')
    expect(hint?.body).toContain('flex: 0 1 auto')
    expect(hint?.body).toContain('text-overflow: ellipsis')
    expect(hint?.body).not.toContain('flex-shrink: 0')

    const stratBtn = parsed.find(r => r.selector === '.wk-strategy-button')
    expect(stratBtn?.body).toContain('height: 28px')
    expect(stratBtn?.body).toContain('min-width: 0')
    expect(stratBtn?.body).toContain('flex: 0 1 auto')
    expect(stratBtn?.body).toContain('overflow: hidden')

    expect(STYLES).not.toContain('.wk-hero-options')
  })

  // 负例留证 2026-12-04：BUG-516 —— .wk-signoff-composer 缺居中限宽/留白与内部滚动容器，长详情会把操作按钮顶出 composer 视口 ⇒ 本用例红；补齐容器限宽与内滚后绿。BUG-516
  it('BUG-516：.wk-signoff-composer 对齐 ApprovalPanel 居中限宽并带可滚内容区不裁切操作按钮', () => {
    const parsed = rules(STYLES)
    const composer = parsed.find(r => r.selector.includes('.wk-signoff-composer') && r.body.includes('--dsh-chat-content-width'))
    expect(composer, '缺少包含 --dsh-chat-content-width 限宽的 .wk-signoff-composer 规则').toBeDefined()
    expect(composer!.body).toContain('--dsh-composer-side-clearance')
    const scrollBody = parsed.find(r => r.selector === '.wk-signoff-body')
    expect(scrollBody?.body).toContain('--dsh-composer-text-max-height')
    expect(scrollBody?.body).toContain('overflow-y: auto')
  })

  // 负例留证 2026-12-04：BUG-487 & BUG-488 —— .wk-hq-cultivation-chat 缺有限 height 与 flex 列盒模型致内嵌输入框掉出可视底部（BUG-487）；
  // .wk-session-pulse-tag-outline 单类 (0,1,0) 优先级低于 .tag[data-tone='outline'] (0,2,0) 致浅色低对比（BUG-488）⇒ 本组用例红；修复后绿。BUG-487 BUG-488
  it('BUG-487 & BUG-488：工坊右侧列提供有界 flex 高度链，且 pulse outline 标签选择器权重压过 .tag[data-tone="outline"]', () => {
    const parsed = rules(STYLES)
    const chatPane = parsed.find(r => r.selector === '.wk-hq-cultivation-chat')
    expect(chatPane?.body).toContain('display: flex')
    expect(chatPane?.body).toContain('flex-direction: column')
    expect(chatPane?.body).toMatch(/\bheight:\s*calc\(100vh\s*-\s*140px\)/)
    const chatSlotWrap = parsed.find(r => r.selector === '.wk-hq-cultivation-chat > :last-child')
    expect(chatSlotWrap?.body).toContain('min-height: 0')
    expect(chatSlotWrap?.body).toContain('flex: 1')

    const outlineTag = parsed.find(r => r.selector === ".wk-session-pulse .wk-session-pulse-tag-outline[data-tone='outline']")
    expect(outlineTag, '缺少高优先级选择器 .wk-session-pulse .wk-session-pulse-tag-outline[data-tone=\'outline\']').toBeDefined()
    expect(outlineTag!.body).toContain('--dsw-static-neutral-bluish-300')
  })

  // 负例留证 2026-12-05：从 src/client/**/*.tsx 动态收集所有传给 <Tag>/<Modal>/<HoverCard> 的 className，
  // 向 styles.ts 写入裸单类 `.wk-session-pulse-tag-outline { color: red; }` 企图覆写上游 Tag[data-tone]（复现 BUG-488）
  // ⇒ findBarePrimitiveOverrideViolations 必红；改写为含容器或 [data-tone] 的 (0,2,0)+ 规则后绿。BUG-488
  it('BUG-488：全量 client CSS 禁止用裸单类 (0,1,0) 覆写上游 ui-primitives（Tag[data-tone] / Modal / HoverCard）样式', () => {
    const walkTsx = (dir: string, out: string[] = []): string[] => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name)
        if (entry.isDirectory()) walkTsx(full, out)
        else if (entry.name.endsWith('.tsx')) out.push(full)
      }
      return out
    }
    const tagClasses = new Set<string>()
    const overlayClasses = new Set<string>()
    const collectStringLiterals = (node: ts.Node, out: string[]): void => {
      if (
        ts.isStringLiteral(node)
        || ts.isNoSubstitutionTemplateLiteral(node)
        || ts.isTemplateHead(node)
        || ts.isTemplateMiddle(node)
        || ts.isTemplateTail(node)
      ) {
        out.push(node.text)
      }
      ts.forEachChild(node, (child) => { collectStringLiterals(child, out) })
    }
    for (const file of walkTsx(join(ROOT, 'packages/company-pack/src/client'))) {
      const src = readFileSync(file, 'utf8')
      const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, false, ts.ScriptKind.TSX)
      const visit = (node: ts.Node): void => {
        if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
          const tagName = ts.isIdentifier(node.tagName) ? node.tagName.text : ''
          if (
            tagName === 'Tag'
            || tagName === 'Modal'
            || tagName === 'HoverCard'
            || tagName === 'SegmentedControl'
            || tagName === 'Tabs'
            || tagName === 'Popover'
            || tagName === 'Tooltip'
          ) {
            for (const attr of node.attributes.properties) {
              if (!ts.isJsxAttribute(attr) || !ts.isIdentifier(attr.name) || attr.name.text !== 'className' || attr.initializer === undefined) continue
              const literals: string[] = []
              collectStringLiterals(attr.initializer, literals)
              for (const text of literals) {
                for (const tok of text.matchAll(/\bwk-[a-z0-9-]+\b/g)) {
                  if (tagName === 'Tag') tagClasses.add(`.${tok[0]}`)
                  else overlayClasses.add(`.${tok[0]}`)
                }
              }
            }
          }
        }
        ts.forEachChild(node, visit)
      }
      ts.forEachChild(sf, visit)
    }
    expect(tagClasses.has('.wk-session-pulse-tag-outline'), 'must dynamically discover .wk-session-pulse-tag-outline on <Tag>').toBe(true)

    const TONE_PROPS = /\b(?:color|background(?:-color)?|border(?:-color)?)\s*:/i
    const OVERLAY_PROPS = /\b(?:color|background(?:-color)?|border(?:-color)?|width|max-width)\s*:/i
    const BARE_SINGLE_CLASS = /^\.[a-zA-Z_-][a-zA-Z0-9_-]*$/

    const findBarePrimitiveOverrideViolations = (
      css: string,
      tags: ReadonlySet<string>,
      overlays: ReadonlySet<string>,
    ): string[] => {
      const offenders: string[] = []
      for (const rule of rules(css)) {
        for (const rawSel of rule.full.split(',')) {
          const sel = rawSel.trim()
          if (!BARE_SINGLE_CLASS.test(sel)) continue
          if (tags.has(sel) && TONE_PROPS.test(rule.body)) {
            offenders.push(`${sel} (0,1,0) overrides Tag[data-tone] color/background/border — add ancestor or [data-tone] for >= (0,2,0)`)
          }
          if (overlays.has(sel) && OVERLAY_PROPS.test(rule.body)) {
            offenders.push(`${sel} (0,1,0) overrides Modal/HoverCard style — add ancestor or attribute qualifier for >= (0,2,0)`)
          }
        }
      }
      return offenders
    }

    // Negative-control proof: bare single-class Tag/Modal override (single-line AND multi-line comma) MUST fail red; >= (0,2,0) passes
    expect(findBarePrimitiveOverrideViolations('.wk-session-pulse-tag-outline { color: red; }', tagClasses, overlayClasses)).toHaveLength(1)
    expect(findBarePrimitiveOverrideViolations('.wk-session-pulse-tag-outline,\n.wk-other { color: red; }', tagClasses, overlayClasses)).toHaveLength(1)
    expect(findBarePrimitiveOverrideViolations('.wk-fake-modal { width: 100%; }', tagClasses, new Set(['.wk-fake-modal']))).toHaveLength(1)
    expect(findBarePrimitiveOverrideViolations(".wk-session-pulse .wk-session-pulse-tag-outline[data-tone='outline'] { color: red; }", tagClasses, overlayClasses)).toEqual([])
    expect(findBarePrimitiveOverrideViolations(".wk-turn-tail-meta [data-tone='info'] { color: blue; }", tagClasses, overlayClasses)).toEqual([])

    // Real production STYLES must have 0 bare single-class primitive overrides
    expect(findBarePrimitiveOverrideViolations(STYLES, tagClasses, overlayClasses)).toEqual([])
  })

  // 负例留证 2026-12-05：内联 style={{ position: 'fixed', zIndex: 2000 }} 或 el.style.cssText = 'position:fixed;top:0;color:#fff' 逃过
  // styles.ts 审计（BUG-551）⇒ findInlineStyleViolations 必红；全局 z-index >= 1000 或 .wk-hub-bar 缺 flex:none / flex-shrink:0 必红。
  // BUG-551 BUG-559
  it('通用布局与内联样式防逃逸：src/client 禁内联 fixed/hex/高z-index，全部 client CSS 全量 z-index < 1000 且 flex 头部不可收缩', () => {
    const findInlineStyleViolations = (file: string, src: string): string[] => {
      const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, false, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
      const offenders: string[] = []
      const visit = (node: ts.Node): void => {
        if (ts.isJsxAttribute(node) && ts.isIdentifier(node.name) && node.name.text === 'style' && node.initializer !== undefined) {
          const raw = src.slice(node.getStart(sf), node.getEnd())
          if (/position\s*:\s*['"`]fixed['"`]/.test(raw)) offenders.push(`${file}: inline JSX style uses position: fixed`)
          if (/#[0-9a-fA-F]{3,8}\b/.test(raw)) offenders.push(`${file}: inline JSX style uses raw hex color`)
          const zMatch = /\bzIndex\s*:\s*(\d+)/.exec(raw)
          if (zMatch !== null && Number(zMatch[1]) >= 1000) offenders.push(`${file}: inline JSX zIndex >= 1000 (${zMatch[1]})`)
        }
        if (ts.isBinaryExpression(node)
          && node.operatorToken.kind === ts.SyntaxKind.EqualsToken
          && ts.isPropertyAccessExpression(node.left)) {
          const prop = node.left.name.text
          if (
            (prop === 'cssText' || prop === 'position' || prop === 'zIndex')
            && ts.isPropertyAccessExpression(node.left.expression)
            && node.left.expression.name.text === 'style'
          ) {
            const raw = src.slice(node.getStart(sf), node.getEnd())
            if (/fixed|#[0-9a-fA-F]{3,8}\b/.test(raw)) offenders.push(`${file}: imperative .style.${prop} sets fixed/hex`)
            const zMatch = /=\s*['"`]?(\d+)/.exec(raw)
            if (prop === 'zIndex' && zMatch !== null && Number(zMatch[1]) >= 1000) offenders.push(`${file}: imperative .style.zIndex >= 1000`)
          }
        }
        ts.forEachChild(node, visit)
      }
      ts.forEachChild(sf, visit)
      return offenders
    }

    // Negative controls
    expect(findInlineStyleViolations('bad.tsx', '<div style={{ position: "fixed", top: 0, zIndex: 1200, color: "#fff" }} />')).toHaveLength(3)
    expect(findInlineStyleViolations('bad.ts', 'el.style.cssText = "position:fixed;top:0;color:#111"')).toHaveLength(1)
    expect(findInlineStyleViolations('good.tsx', '<span style={{ flex: 1, width: size }} />')).toEqual([])

    const allClientFiles = collect(CLIENT_SRC, '.ts').concat(collect(CLIENT_SRC, '.tsx'))
    const inlineViolations = allClientFiles.flatMap(file => findInlineStyleViolations(file, readFileSync(file, 'utf8')))
    expect(inlineViolations).toEqual([])

    // Global z-index ceiling across ALL client CSS rules (< 1000, below vendor Modal)
    const highZ = [...STYLES.matchAll(/\bz-index\s*:\s*(\d+)/g)]
      .map(m => Number(m[1]))
      .filter(z => z >= 1000)
    expect(highZ).toEqual([])

    // Generic flex-column header non-shrink check: any `.wk-<name>-bar` paired with `.wk-<name>-pane` (`display: flex;
    // flex-direction: column`) and `.wk-<name>-body` (`flex: 1`) must declare `flex: none` / `flex-shrink: 0`
    const findHubHeaderShrinkViolations = (css: string): string[] => {
      const parsedRules = rules(css)
      const flexColumnPrefixes = new Set(
        parsedRules
          .filter(r => /^\.wk-[a-z0-9-]+-pane$/.test(r.selector)
            && /\bdisplay\s*:\s*flex\b/.test(r.body)
            && /\bflex-direction\s*:\s*column\b/.test(r.body))
          .map(r => r.selector.slice('.wk-'.length, -'-pane'.length)),
      )
      const bad: string[] = []
      for (const r of parsedRules) {
        const barMatch = /^\.wk-([a-z0-9-]+)-bar$/.exec(r.selector)
        if (barMatch !== null && flexColumnPrefixes.has(barMatch[1]!) && r.body.includes('display: flex')) {
          if (!/\bflex\s*:\s*none\b|\bflex-shrink\s*:\s*0\b/.test(r.body)) {
            bad.push(`${r.selector} inside flex-column .wk-${barMatch[1]!}-pane missing flex:none / flex-shrink:0`)
          }
        }
      }
      return bad
    }
    expect(findHubHeaderShrinkViolations('.wk-hub-pane { display: flex; flex-direction: column; }\n.wk-hub-bar { display: flex; flex-wrap: wrap; }')).toHaveLength(1)
    expect(findHubHeaderShrinkViolations(STYLES)).toEqual([])
  })

  // 负例留证 2026-12-07：BUG-587 —— ContextMeter 与 triggerEffort 规则使用全局 :root[data-wk-role] ⇒ 分屏里并排打开的非公司 standard 会话也被隐藏原生输入框控件；本用例红；
  // 改为按会话面板 [data-conversation-content] 作用域后绿。
  it('BUG-587：ContextMeter 与 triggerEffort 隐藏严格按会话面板 [data-conversation-content] 隔离（禁止全局 :root[data-wk-role] 泄漏到分屏 standard 会话）', () => {
    const parsed = rules(STYLES)
    const assertPaneScoped = (rule: { readonly full: string; readonly body: string } | undefined, label: string): void => {
      expect(rule, `缺少 ${label} 红区窄边界规则`).toBeDefined()
      const branches = rule!.full.split(',').map(s => s.trim()).filter(Boolean)
      expect(branches.length).toBeGreaterThanOrEqual(2)
      for (const branch of branches) {
        expect(branch.startsWith(':root[data-wk-role]'), `${label} 禁止使用全局 :root[data-wk-role]（会污染分屏 standard 会话）：${branch}`).toBe(false)
        expect(
          branch.startsWith('[data-conversation-content][data-company-role] ')
          || branch.startsWith('[data-conversation-content]:has([data-company-preset-seat] [data-wk-role]) '),
          `${label} 选择器分支未收窄到会话面板作用域：${branch}`,
        ).toBe(true)
      }
      expect(rule!.body).toMatch(/\bdisplay:\s*none\b/)
      expect(rule!.body).not.toMatch(/!\s*important\b/i)
    }
    const meterRule = parsed.find(r => r.full.includes("[data-composer-dock] > span:has(> button[aria-haspopup='dialog'])"))
    assertPaneScoped(meterRule, 'ContextMeter')

    const effortRule = parsed.find(r => r.full.includes("span[class*='_triggerEffort']"))
    assertPaneScoped(effortRule, 'ModelSelect triggerEffort')
  })

  // 负例留证 2026-12-07：BUG-588 / BUG-590 / BUG-591 —— 540px 容器隐藏整块 .wk-preset-header-label、.wk-turn-tail 缺窄容器查询与按钮禁折行、
  // .wk-cultivation-source 缺 flex-wrap ⇒ 展开右栏丢角色标、窄分屏按钮竖排成单字列、培养来源路径被压成无法辨认；本用例红；逐项修齐后绿。
  it('BUG-588 / BUG-590 / BUG-591：窄容器保留顶栏角色徽标、回尾卡禁按钮单字竖排、培养来源行允许折行', () => {
    const css = STYLES.replace(/\/\*[\s\S]*?\*\//g, '')
    const parsed = rules(STYLES)

    // BUG-588 / Wave 1 UI-33: @container (max-width: 360px) only collapses .wk-preset-header-text, NOT .wk-preset-header-label
    const c360Match = /@container\s*\(max-width:\s*360px\)\s*\{([\s\S]*?)\n\}/.exec(css)
    expect(c360Match, '缺少 @container (max-width: 360px) 规则').not.toBeNull()
    expect(c360Match![1]).not.toMatch(/\.wk-preset-header-label\s*\{[^}]*display:\s*none/)
    expect(c360Match![1]).toMatch(/\.wk-preset-header-text\s*\{[^}]*display:\s*none/)

    // BUG-590: .wk-turn-tail container-type + non-wrapping action buttons + narrow container collapse
    const turnTail = parsed.find(r => r.selector === '.wk-turn-tail')
    expect(turnTail?.body).toContain('container-type: inline-size')
    const turnTailActions = parsed.find(r => r.selector === '.wk-turn-tail-actions')
    expect(turnTailActions?.body).toContain('flex-wrap: wrap')
    const turnTailBtn = parsed.find(r => r.selector === '.wk-turn-tail-actions button')
    expect(turnTailBtn?.body).toContain('white-space: nowrap')
    expect(css).toMatch(/@container\s*\(max-width:\s*280px\)\s*\{[\s\S]*?\.wk-turn-tail-tile/)

    // BUG-591: .wk-cultivation-source wraps so PathLabel is never crushed to ~16px
    const sourceRow = parsed.find(r => r.selector === '.wk-cultivation-source')
    expect(sourceRow?.body).toContain('flex-wrap: wrap')
  })

  // 负例留证 2026-12-07：BUG-614 / BUG-615 / BUG-587 —— ① 未包在 @media (hover: hover) 内的 `:hover` 会在触屏端粘连；
  // ② `.wk-* > input` 直接子选择器漏掉 DSH `<Input>` <span> 包装；③ 新增 `:root[data-wk-role]` 规则会把公司状态泄漏到
  // 分屏 standard 会话；④ 无 `no-drag` 保护的 `-webkit-app-region: drag` 会劫持按钮点击 ⇒ 四项泛化守卫必红；收口后全绿。BUG-614 BUG-615 BUG-587
  it('BUG-614 / BUG-615 / BUG-587：通用 CSS 守卫（hover 能力查询、禁 > input、白名单 :root[data-wk-role] 与 app-region）', () => {
    const hoverSelectorsOutsideMedia = (source: string): string[] => {
      const stripped = source.replace(/\/\*[\s\S]*?\*\//g, '')
      const offenders: string[] = []
      const walkBlock = (css: string, inHoverMedia: boolean): void => {
        let i = 0
        while (i < css.length) {
          const open = css.indexOf('{', i)
          if (open === -1) break
          const prelude = css.slice(i, open).trim()
          let depth = 1
          let j = open + 1
          while (j < css.length && depth > 0) {
            if (css[j] === '{') depth += 1
            else if (css[j] === '}') depth -= 1
            j += 1
          }
          const inner = css.slice(open + 1, j - 1)
          if (prelude.startsWith('@')) {
            const nextHoverMedia = inHoverMedia || /@media\b[^{]*\(\s*hover\s*:\s*hover\s*\)/i.test(prelude)
            if (/^@(?:media|supports|layer)\b/i.test(prelude)) {
              walkBlock(inner, nextHoverMedia)
            }
          } else {
            for (const branch of prelude.split(',').map(s => s.trim()).filter(Boolean)) {
              if (branch.includes(':hover') && !inHoverMedia) {
                offenders.push(branch)
              }
            }
          }
          i = j
        }
      }
      walkBlock(stripped, false)
      return offenders
    }

    const directInputSelectors = (source: string): string[] =>
      rules(source)
        .flatMap(r => r.selector.split(',').map(s => s.trim()))
        .filter(sel => /\.wk-[a-z0-9-]+\s*>\s*input\b/i.test(sel))

    const rootWkRoleSelectors = (source: string): string[] => {
      const ALLOWLIST = new Set([':root[data-wk-role] body::before'])
      return rules(source)
        .flatMap(r => r.selector.split(',').map(s => s.trim()))
        .filter(sel => sel.startsWith(':root[data-wk-role]') && !ALLOWLIST.has(sel))
    }

    const appRegionViolations = (source: string): string[] =>
      rules(source)
        .filter(r => /-webkit-app-region\s*:\s*drag\b/i.test(r.body) && /(?:button|\ba\b|input|textarea|\[role=['"]?tab)/i.test(r.selector))
        .map(r => r.selector)

    // Negative controls
    expect(hoverSelectorsOutsideMedia('.wk-foo:hover { opacity: 1; }')).toEqual(['.wk-foo:hover'])
    expect(hoverSelectorsOutsideMedia('@media (hover: hover) { .wk-foo:hover { opacity: 1; } }')).toEqual([])
    expect(directInputSelectors('.wk-bar > input { flex: 1; }')).toEqual(['.wk-bar > input'])
    expect(rootWkRoleSelectors(':root[data-wk-role] [data-composer-dock] { display: none; }')).toHaveLength(1)
    expect(appRegionViolations('.wk-hdr button { -webkit-app-region: drag; }')).toEqual(['.wk-hdr button'])

    // Real STYLES assertions
    expect(hoverSelectorsOutsideMedia(STYLES)).toEqual([])
    expect(directInputSelectors(STYLES)).toEqual([])
    expect(rootWkRoleSelectors(STYLES)).toEqual([])
    expect(appRegionViolations(STYLES)).toEqual([])

    // Exercise default typeof document === 'undefined' fallback branches in pure Node environment
    syncConversationPaneRole('node-s1', 'ceo')
    clearConversationPaneRoles()
  })

  it('Wave 1 UI/CSS 防回归守卫：对比度 recipes、级联顺序、布局对齐、窄屏高度与底部 Toast', () => {
    const parsed = rules(STYLES)
    const stripped = STYLES.replace(/\/\*[\s\S]*?\*\//g, '')

    // UI-01 / UI-43: CuratedPresetSeat description uses secondary label (not caption)
    const presetDesc = parsed.find(r => r.selector === '.wk-preset-menu-item-desc')
    expect(presetDesc?.body).toContain('--dsw-alias-label-secondary')
    expect(presetDesc?.body).not.toContain('--dsw-alias-label-caption')

    // UI-02: HQ badge mixes warn token with label-primary for AA contrast
    const hqBadge = parsed.find(r => r.selector === '.wk-hq-tab-badge')
    expect(hqBadge?.body).toContain('color-mix(')

    // UI-03 / UI-41: global.css scopes AA Tag tone overrides to company surfaces
    const globalCss = readClientGlobalCss().replace(/\/\*[\s\S]*?\*\//g, '')
    for (const tone of ['warning', 'success', 'info', 'danger']) {
      expect(globalCss).toMatch(new RegExp(`span\\[data-tone='${tone}'\\]\\s*\\{[^}]*color-mix\\(`))
    }

    // UI-04: .wk-empty and .wk-loading do not dim secondary text with opacity
    const emptyRule = parsed.find(r => r.selector === '.wk-empty')
    const loadingRule = parsed.find(r => r.selector === '.wk-loading')
    expect(emptyRule?.body).not.toMatch(/\bopacity\s*:/)
    expect(loadingRule?.body).not.toMatch(/\bopacity\s*:/)

    // UI-07 / UI-08: HQ section head & grid alignment
    const sectionHead = parsed.find(r => r.selector === '.wk-hq-section-head')
    expect(sectionHead?.body).toContain('align-items: flex-start')
    const hqGrid = parsed.find(r => r.selector === '.wk-hq-grid')
    expect(hqGrid?.body).toContain('align-items: start')

    // UI-15 / UI-36: <=820px overrides cultivation chat height to auto (with max-height cap)
    const media820 = [...stripped.matchAll(/@media\s*\(\s*max-width:\s*820px\s*\)\s*\{/g)].map((m) => {
      const open = (m.index ?? 0) + m[0].length - 1
      let depth = 0
      for (let i = open; i < stripped.length; i += 1) {
        if (stripped[i] === '{') depth += 1
        else if (stripped[i] === '}') {
          depth -= 1
          if (depth === 0) return stripped.slice(open + 1, i)
        }
      }
      return ''
    }).join('\n')
    expect(media820).toMatch(/\.wk-hq-cultivation-chat\s*\{[^}]*height:\s*auto/)

    // UI-12: 3 CSS cascade self-overrides fixed
    const capsule = parsed.find(r => r.selector === '.wk-delegation-capsule')
    expect(capsule?.body).not.toMatch(/\bborder-width\s*:/)
    expect(stripped.indexOf('.wk-guide-entry-icon')).toBeGreaterThan(-1)
    expect(stripped.indexOf('.wk-guide-entry-icon')).toBeLessThan(stripped.indexOf('.wk-tone-attention'))
    expect(stripped.indexOf('.wk-pane-compact')).toBeGreaterThan(stripped.indexOf('.wk-pane {'))

    // UI-32: DAG container clips/scrolls horizontally inside narrow split panes
    const dagFit = parsed.find(r => r.selector === '.wk-dag-fit')
    expect(dagFit?.body).toContain('overflow-x: auto')

    // UI-42: @role chip removes redundant ::before dot while still consuming --wk-chip-accent
    expect(stripped).not.toContain('.wk-role-chip-wrap::before')
    expect(stripped).toContain('var(--wk-chip-accent')

    // UI-38: bottom-anchored company toast below Modal z-index ceiling
    const toastRule = parsed.find(r => r.selector === '.wk-company-toast')
    expect(toastRule?.body).toContain('bottom:')
    const zMatch = /\bz-index:\s*(\d+)/.exec(toastRule?.body ?? '')
    expect(zMatch).not.toBeNull()
    expect(Number(zMatch![1])).toBeLessThan(1000)
  })

  it('2026-12-31：宽度预算守卫——搜索框不缩到切掉 placeholder，390 页头让出整行', () => {
    const hqCss = readFileSync(join(CLIENT_SRC, 'ux', 'company-hq.module.css'), 'utf8')
    // 1440 / 1280 的 placeholder 同字体约 304px；最小宽 320 且 Input 子根占满。
    expect(hqCss).toMatch(/\.wk-hq-archive-search\s*\{[^}]*min-width:\s*320px/)
    expect(hqCss).toMatch(/\.wk-hq-archive-search\s*>\s*\*\s*\{[^}]*width:\s*100%/)
    // 390 单角色专页的 top crumb：右列公司盘固定 234px 时不得把左列压成 68px 竖排。
    expect(hqCss).toMatch(/@media\s*\(max-width:\s*620px\)\s*\{[\s\S]*?\.wk-hq-top-crumb\s*\{[^}]*flex-wrap:\s*wrap/)
    expect(hqCss).toMatch(/\.wk-hq-top-crumb-left\s*\{[^}]*flex-basis:\s*100%/)
  })
})
