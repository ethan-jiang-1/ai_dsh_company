// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import {
  composerCardOf,
  conversationPanes,
  UPSTREAM_DOM_ANCHORS,
} from '../../../packages/company-pack/src/client/contract/dom-anchors.ts'

const VENDOR_CLIENT = join(import.meta.dirname, '../../../vendor/dsh/packages/client')

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    if (statSync(full).isDirectory()) {
      if (name === 'node_modules' || name === 'tests' || name === 'dist') continue
      sourceFiles(full, out)
    } else if (/\.(ts|tsx)$/.test(name) && !/\.(spec|test)\.(ts|tsx)$/.test(name)) {
      out.push(full)
    }
  }
  return out
}

describe('dom-anchors（上游 DOM 锚点单一家）', () => {
  it('composerCardOf 从自身向上找 data-composer-card，找不到返回 null', () => {
    document.body.innerHTML = '<div data-composer-card=""><button id="seat"></button></div><button id="loose"></button>'
    const seat = document.getElementById('seat')
    const loose = document.getElementById('loose')
    expect(composerCardOf(seat)?.hasAttribute('data-composer-card')).toBe(true)
    expect(composerCardOf(loose)).toBeNull()
    expect(composerCardOf(null)).toBeNull()
    document.body.innerHTML = ''
  })

  it('conversationPanes 只返回同时带 content 与 session 属性的面板', () => {
    document.body.innerHTML = [
      '<div data-conversation-content="" data-conversation-session="s1"></div>',
      '<div data-conversation-content=""></div>',
      '<div data-conversation-session="s2"></div>',
    ].join('')
    const panes = conversationPanes(document)
    expect(panes.map(el => el.getAttribute('data-conversation-session'))).toEqual(['s1'])
    document.body.innerHTML = ''
  })

  it('声明的每个上游属性都真实存在于 vendor 客户端源（合同漂移即红）', () => {
    const haystack = sourceFiles(VENDOR_CLIENT).map(f => readFileSync(f, 'utf8')).join('\n')
    for (const attr of Object.values(UPSTREAM_DOM_ANCHORS)) {
      expect(haystack.includes(attr), `vendor 客户端源找不到 ${attr}`).toBe(true)
    }
  })
})
