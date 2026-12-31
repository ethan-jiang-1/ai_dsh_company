/**
 * Narrow CAS patchers for company.md top-level scalars & single-line policy-lines.md entries.
 * Proves: lossless body/comment preservation, auto-clearing sample flag, verbatim CAS conflict
 * refusal, complex multi-line clause protection, and strict input/round-trip guards.
 * Does not prove: filesystem atomicity or RPC authorization (covered by host charter-rpc.spec.ts).
 */
import { describe, expect, it } from 'vitest'
import {
  extractPolicyRawLines,
  patchCompanyIdentityScalars,
  patchPolicyLineCas,
} from '../../../packages/company-pack/src/lib/company/charter-edit.ts'

describe('charter-edit · 极窄标量替换与单行 CAS 红线写回', () => {
  it('patchCompanyIdentityScalars 原位更新 YAML frontmatter 标量并逐字节保留正文与注释', () => {
    const raw = [
      '---',
      'company: Dream Team (sample)',
      'productName: Dream Team',
      'productType: business-software',
      'sample: true',
      '---',
      '# Custom Heading',
      '> Keep this comment untouched.',
      '',
      'Our real business prose stays intact.',
    ].join('\n')

    const patched = patchCompanyIdentityScalars(raw, {
      company: 'Starlight Systems',
      timeZone: 'Asia/Shanghai',
      clearSample: true,
    })
    expect(patched.ok).toBe(true)
    if (!patched.ok) return
    expect(patched.text).toContain('company: Starlight Systems')
    expect(patched.text).toContain('sample: false')
    expect(patched.text).toContain('timeZone: Asia/Shanghai')
    expect(patched.text).toContain('> Keep this comment untouched.')
    expect(patched.text).toContain('Our real business prose stays intact.')
  })

  it('patchCompanyIdentityScalars 兼容旧版中文键值对并保留注释，拒绝坏格式与控制字符', () => {
    const legacy = [
      '# 公司身份（部署配置——出厂样例）',
      '',
      '公司名: 星海样例公司',
      '产品名: 星海协同平台',
      '样例: true',
      '',
      '> 这是部署配置，保留原文。',
    ].join('\n')

    const patched = patchCompanyIdentityScalars(legacy, {
      company: '星河智造科技',
      productType: 'hardware-software',
      clearSample: true,
    })
    expect(patched.ok).toBe(true)
    if (!patched.ok) return
    expect(patched.text).toContain('公司名: 星河智造科技')
    expect(patched.text).toContain('样例: false')
    expect(patched.text).toContain('产品类型: hardware-software')
    expect(patched.text).toContain('> 这是部署配置，保留原文。')

    expect(patchCompanyIdentityScalars(legacy, { company: 'Bad\nInjected' })).toEqual({ ok: false, code: 'invalid-input' })
    expect(patchCompanyIdentityScalars('---\ncompany: Broken\nno close', { company: 'Acme' })).toEqual({ ok: false, code: 'unanchored' })
    expect(patchCompanyIdentityScalars(legacy, { company: '   ' })).toEqual({ ok: false, code: 'invalid-input' })
  })

  it('extractPolicyRawLines & patchPolicyLineCas：单行精确 CAS 替换、过期拒绝、多行复杂条款保护', () => {
    const raw = [
      '# Policy lines',
      '',
      '- **并行交付上限**：**6 个**并行项目（PMO 3 人）。',
      '- **Service bonus**: free person-days require dual review.',
      '  - Operations submits delivery sheet.',
      '  - Finance checks gross margin.',
    ].join('\n')

    const rawLines = extractPolicyRawLines(raw)
    expect(rawLines['并行交付上限']).toBe('- **并行交付上限**：**6 个**并行项目（PMO 3 人）。')
    expect(rawLines['Service bonus']).toBeUndefined()

    const ok = patchPolicyLineCas(raw, {
      label: '并行交付上限',
      expectedRawLine: rawLines['并行交付上限'] ?? '',
      nextDetail: '5 个并行项目（PMO 3 人）。',
    })
    expect(ok.ok).toBe(true)
    if (!ok.ok) return
    expect(ok.text).toContain('- **并行交付上限**：5 个并行项目（PMO 3 人）。')
    expect(ok.text).toContain('  - Operations submits delivery sheet.')

    // Concurrent edit (stale CAS) must be refused cleanly.
    expect(patchPolicyLineCas(ok.text, {
      label: '并行交付上限',
      expectedRawLine: rawLines['并行交付上限'] ?? '',
      nextDetail: '3 个并行项目。',
    })).toEqual({ ok: false, code: 'stale-cas' })

    // Complex multi-line clause must be refused.
    expect(patchPolicyLineCas(raw, {
      label: 'Service bonus',
      expectedRawLine: '- **Service bonus**: free person-days require dual review.',
      nextDetail: 'Overwritten',
    })).toEqual({ ok: false, code: 'complex-clause' })

    // Cross-label spoofing (pointing label of a simple rule at a complex or different raw line) must be refused.
    expect(patchPolicyLineCas(raw, {
      label: '并行交付上限',
      expectedRawLine: '- **Service bonus**: free person-days require dual review.',
      nextDetail: 'Bypassed',
    })).toEqual({ ok: false, code: 'complex-clause' })

    // >24 rules file: rule #25 still passes strict single-line round-trip validation, while spoofing complex line fails.
    const doc26 = [
      ...Array.from({ length: 25 }, (_, i) => `- **Rule ${String(i + 1)}**: threshold ${String(i + 1)} units.`),
      '- **Complex rule**: header text.',
      '  - Nested clause.',
    ].join('\n')
    expect(patchPolicyLineCas(doc26, {
      label: 'Rule 25',
      expectedRawLine: '- **Complex rule**: header text.',
      nextDetail: 'Bypassed',
    })).toEqual({ ok: false, code: 'complex-clause' })
    expect(patchPolicyLineCas(doc26, {
      label: 'Rule 25',
      expectedRawLine: '- **Rule 1**: threshold 1 units.',
      nextDetail: 'Wrong target',
    })).toEqual({ ok: false, code: 'invalid-input' })
    const patched25 = patchPolicyLineCas(doc26, {
      label: 'Rule 25',
      expectedRawLine: '- **Rule 25**: threshold 25 units.',
      nextDetail: 'threshold 99 units.',
    })
    expect(patched25.ok).toBe(true)
    if (patched25.ok) expect(patched25.text).toContain('- **Rule 25**: threshold 99 units.')
  })
})
