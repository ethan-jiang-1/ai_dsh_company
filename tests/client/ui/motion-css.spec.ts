/**
 * 动效层的 keyless 守卫（S3）：**每个动画类都必须在 reduced-motion 块里被关掉**。
 *
 * 为什么需要它：官方惯例是尊重 `prefers-reduced-motion`（vendor 内 28 个样式表都这么做），
 * 而"加了新动画忘了加复位"是静默的——样式照样生效、无障碍要求悄悄破了。
 * 真页面的行为断言（`getComputedStyle().animationName === 'none'`）在认证档里，
 * 这条守卫保证**源码层面**不会漏。
 *
 * 反证：把 reduced-motion 块里的 `.wk-node` 删掉，本测试即红。
 */
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.mjs'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { readAllClientCss } from '../../support/client-css-sources.ts'

const source = readAllClientCss()

/** 从所有 `@media (prefers-reduced-motion: reduce) { ... }` 块里取出规则文本。 */
function reducedMotionBlocks(): string[] {
  const blocks: string[] = []
  let cursor = 0
  while (true) {
    const start = source.indexOf('@media (prefers-reduced-motion: reduce)', cursor)
    if (start === -1) break
    const open = source.indexOf('{', start)
    let depth = 0
    let closed = false
    for (let i = open; i < source.length; i++) {
      if (source[i] === '{') depth++
      else if (source[i] === '}') {
        depth--
        if (depth === 0) {
          blocks.push(source.slice(open, i + 1))
          cursor = i + 1
          closed = true
          break
        }
      }
    }
    if (!closed) throw new Error('reduced-motion 块没有闭合')
  }
  expect(blocks.length, 'client CSS 里没有 reduced-motion 块').toBeGreaterThan(0)
  return blocks
}

describe('动效 CSS 守卫（S3）', () => {
  it('keyframes 都在场（边画线 / 边流动 / 节点入场 / 条目滑入）', () => {
    for (const name of ['wk-edge-draw', 'wk-edge-flow', 'wk-node-in', 'wk-slide-in']) {
      expect(source.includes(`@keyframes ${name}`), `缺 keyframes ${name}`).toBe(true)
    }
  })

  it('每个动画类都被 reduced-motion 块点名关掉', () => {
    const blocks = reducedMotionBlocks()
    for (const block of blocks) {
      expect(block.includes('animation: none !important')).toBe(true)
    }
    const merged = blocks.join('\n')
    for (const selector of ['.wk-edge', '.wk-node', '.wk-activity']) {
      expect(merged.includes(selector), `reduced-motion 块没关 ${selector}`).toBe(true)
    }
  })

  it('动画只在 CSS 里声明（组件不写内联 animation，避免绕过复位）', () => {
    const panels = readFileSync(
      join(ROOT, 'packages', 'company-pack', 'src', 'client', 'tabs', 'company-panels.tsx'),
      'utf8',
    )
    expect(/animation\s*:/.test(panels), 'company-panels.tsx 里出现内联 animation（会绕过 reduced-motion 复位）').toBe(false)
  })
})
