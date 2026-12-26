import { describe, expect, it } from 'vitest'
import {
  buildUiSceneReceiptIdentity,
  redactReceiptArgvValue,
  redactReceiptUrl,
  stepsFingerprint,
} from '../../tools/lib/probe/ui-scene-receipt.ts'

describe('ui-scene receipt 卫生与身份 helper', () => {
  it('redactReceiptUrl 隐藏 token 参数值但保留其余 query 与 origin', () => {
    const out = redactReceiptUrl('http://127.0.0.1:55177/?token=TOP-SECRET&lang=en')
    expect(out).not.toContain('TOP-SECRET')
    expect(out).toContain('127.0.0.1:55177')
    expect(out).toContain('lang=en')
  })

  it('redactReceiptUrl 对非法 URL 退正则脱敏且不抛', () => {
    expect(redactReceiptUrl('not a url ?token=abc')).not.toContain('abc')
    expect(redactReceiptUrl('plain')).toBe('plain')
  })

  it('redactReceiptArgvValue 脱敏含 token 的 URL 参数，普通参数不动', () => {
    expect(redactReceiptArgvValue('--url=http://x/?token=abc')).toBe('--url=http://x/?token=<redacted>')
    expect(redactReceiptArgvValue('--isolated')).toBe('--isolated')
  })

  it('stepsFingerprint 给出稳定 sha256 与步数；缺席不抛', () => {
    const a = stepsFingerprint('[{"clickText":"x"},{"waitText":"y"}]')
    const b = stepsFingerprint('[{"clickText":"x"},{"waitText":"y"}]')
    expect(a.stepsSha256).toHaveLength(64)
    expect(a).toEqual(b)
    expect(a.stepsCount).toBe(2)
    expect(stepsFingerprint(null)).toEqual({ stepsSha256: null, stepsCount: null })
    expect(stepsFingerprint('not-json').stepsCount).toBeNull()
  })

  it('buildUiSceneReceiptIdentity 脱敏 argv 并带上 seed / lang / gitSha', () => {
    const identity = buildUiSceneReceiptIdentity({
      argv: ['--isolated', '--url=http://h/?token=abc'],
      gitSha: 'c8e7bcf7',
      seed: 'seeded',
      lang: 'en',
      stepsText: '[]',
    })
    expect(identity.argv).toEqual(['--isolated', '--url=http://h/?token=<redacted>'])
    expect(identity.gitSha).toBe('c8e7bcf7')
    expect(identity.seed).toBe('seeded')
    expect(identity.lang).toBe('en')
    expect(identity.stepsCount).toBe(0)
  })
})
