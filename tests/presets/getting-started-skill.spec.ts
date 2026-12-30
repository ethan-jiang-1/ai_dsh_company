/**
 * 首次上手共享 skill（`getting-started`）与 CEO 快路径的 keyless 判据（2026-12-30）。
 *
 * 证明：
 * ① 站点唯一且住 `presets/_shared/onboarding/skills/`，六位高管全挂，专属 `skills/` 无副本；
 * ② frontmatter `name` 与目录同名、`description` 单行且 ≤ 170B（守 `skill-catalog-budget` 2304B）；
 * ③ 正文英文单语（零中文、零 `notes/` 维护指针），显式含三大硬规则（零读盘、零内部路径、禁阻塞 `ask_user_question`）
 *    与现行 UI 入口地图；
 * ④ CEO persona 显式包含 onboarding 零读盘、禁阻塞 `ask_user_question` 快路径。
 * 不证明：真模型在 live 对话中一定严格遵循每条约束（须另跑隔离真模型或回放核查）。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { en } from '../../packages/company-pack/src/client/locales.en.ts'
import { repositoryRoot } from '../../tools/lib/core/repository-layout.ts'

const PRESETS_ROOT = join(repositoryRoot, 'packages/company-pack/presets')
const SHARED_DIR = join(PRESETS_ROOT, '_shared/onboarding/skills/getting-started')
const PRESETS = ['ceo', 'cfo', 'cmo', 'coo', 'vp-eng', 'vp-sales']

function skillText(): string {
  return readFileSync(join(SHARED_DIR, 'SKILL.md'), 'utf8')
}

describe('getting-started skill（首次上手与全界面导览）', () => {
  it('只有一份：住 _shared/onboarding/skills，六位高管均挂载，角色 skills/ 下无副本', () => {
    expect(existsSync(join(SHARED_DIR, 'SKILL.md')), '共享站点缺失').toBe(true)
    for (const role of PRESETS) {
      const yml = readFileSync(join(PRESETS_ROOT, role, 'agent.cordis.yml'), 'utf8')
      expect(yml, `${role} 未挂 _shared/onboarding/skills/`).toContain('presets/_shared/onboarding/skills/')
      expect(existsSync(join(PRESETS_ROOT, role, 'skills/getting-started')), `${role} 仍有副本`).toBe(false)
      const dir = join(PRESETS_ROOT, role, 'skills')
      if (!existsSync(dir)) continue
      const names = readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name)
      expect(names, `${role} 专属 skills 目录残留 getting-started`).not.toContain('getting-started')
    }
  })

  it('frontmatter：name 匹配目录、description 单行且 ≤ 170B', () => {
    const text = skillText()
    const match = /^---\n([\s\S]*?)\n---\n/u.exec(text)
    expect(match, '缺 frontmatter').not.toBeNull()
    const head = match?.[1] ?? ''
    expect(head).toMatch(/^name: getting-started$/mu)
    const description = /^description: '(.+)'$/mu.exec(head)?.[1] ?? ''
    expect(description.length).toBeGreaterThan(0)
    expect(description.split('\n')).toHaveLength(1)
    expect(Buffer.byteLength(description, 'utf8')).toBeLessThanOrEqual(170)
    expect(description).toContain('zero file reads/globs')
  })

  it('含零读盘 / 零内部路径 / 非阻塞规则与现行 UI 入口地图，正文保持英文单语', () => {
    const text = skillText()
    for (const needle of [
      'Zero file reads or globs',
      'Zero internal paths',
      'never call `ask_user_question`',
      'Dream Team HQ',
      en['hq.tab.overview'],
      en['hq.tab.ledger'],
      en['hq.tab.strategy'],
      en['hq.tab.cultivation'],
      en['tabs.ops.label'],
      en['ops.liveDeskTitle'],
      en['tabs.archive.label'],
      'seat picker',
      'tuning-a-role',
      '50-person sample',
      'translate',
    ]) {
      expect(text, `缺 ${needle}`).toContain(needle)
    }
    expect(text).not.toMatch(/[\u3400-\u9fff]/u)
    expect(text).not.toMatch(/notes\/|Agent Note/i)
  })

  it('CEO persona 写入 onboarding 零读盘与禁阻塞追问快路径', () => {
    const yml = readFileSync(join(PRESETS_ROOT, 'ceo/agent.cordis.yml'), 'utf8')
    expect(yml).toContain('onboarding ("how to use")')
    expect(yml).toContain('zero file reads/globs')
    expect(yml).toContain('no blocking ask_user_question')
  })
})
