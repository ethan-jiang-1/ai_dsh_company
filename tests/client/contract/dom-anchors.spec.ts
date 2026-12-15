// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import {
  composerCardOf,
  conversationPanes,
  UPSTREAM_CLIENT_CSS_FRAGMENTS,
  UPSTREAM_CLIENT_LOCALE_KEYS,
  UPSTREAM_CLIENT_SEAMS,
  UPSTREAM_CLIENT_SLOTS,
  UPSTREAM_DOM_ANCHORS,
} from '../../../packages/company-pack/src/client/contract/dom-anchors.ts'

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

  it('seam 清单覆盖每个 anchor / locale key / class suffix / slot，且每条都有文件与 token', () => {
    expect(UPSTREAM_CLIENT_SEAMS.length).toBeGreaterThan(0)
    const covered = new Set(UPSTREAM_CLIENT_SEAMS.flatMap(seam => seam.anchors.flatMap(anchor => anchor.tokens)))
    for (const value of [
      ...Object.values(UPSTREAM_DOM_ANCHORS),
      ...Object.values(UPSTREAM_CLIENT_LOCALE_KEYS),
      ...Object.values(UPSTREAM_CLIENT_CSS_FRAGMENTS),
      ...Object.values(UPSTREAM_CLIENT_SLOTS),
    ]) {
      expect(covered.has(value), `seam 清单缺 ${value}`).toBe(true)
    }
    const ids = new Set<string>()
    for (const seam of UPSTREAM_CLIENT_SEAMS) {
      expect(seam.id.trim(), 'seam id 不能为空').not.toBe('')
      expect(ids.has(seam.id), `seam id 重复：${seam.id}`).toBe(false)
      ids.add(seam.id)
      expect(seam.anchors.length, `${seam.id} 缺上游文件锚`).toBeGreaterThan(0)
      for (const anchor of seam.anchors) {
        expect(anchor.file.startsWith('vendor/dsh/'), `${seam.id} 文件锚越界：${anchor.file}`).toBe(true)
        expect(anchor.tokens.length, `${seam.id} 的 ${anchor.file} 缺 token`).toBeGreaterThan(0)
      }
    }
  })
})
