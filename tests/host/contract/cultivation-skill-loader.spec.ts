// 负例留证 2026-12-14：BUG-709 —— SLUG_RE 放宽到 loader 不认的文法 ⇒ provider.list 无候选断言红。
/**
 * 采纳产物可被真 FileSystemSkillProvider 加载（BUG-709 复核补强）。
 *
 * 判据层只证明 `SLUG_RE`；这里用 vendor 真 provider 的 list/get 对同一份 `methodSkillText` 产物
 * 做端到端加载（名字/正文逐字）。
 *
 * 负例留证 2026-12-14：把 `SLUG_RE` 放回允许 `123`/`true` 的宽文法 ⇒ 名字不在 loader 文法内，
 * `provider.list` 拿不到候选（本用例红）；接回绿。
 */
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { methodSkillText } from '../../../packages/company-pack/src/lib/cultivation/cultivation-record.ts'
import { nodeCultivationStorage } from '../../../packages/company-pack/src/host/cultivation/cultivation-storage.ts'
import { FileSystemSkillProvider } from '../../../vendor/dsh/packages/skill/skill-filesystem/src/index.ts'

describe('采纳产物可被真 FileSystemSkillProvider 加载（BUG-709）', () => {
  it('合法 slug 的 SKILL.md 出现在 provider.list 并能 get 到全文', async () => {
    const methods = mkdtempSync(join(tmpdir(), 'cult-loader-709-'))
    const controller = new AbortController()
    try {
      expect(nodeCultivationStorage.installMethod(methods, 'ceo', 'ok-method', methodSkillText({
        slug: 'ok-method', expectation: '收口前列出未决项', body: '先列清单。',
      }))).toBe(true)
      const ctx = new Context()
      const provider = new FileSystemSkillProvider(ctx, {
        invalidate: () => {},
        signal: controller.signal,
      }, {
        includeDefaultRoots: false,
        customSkillDirs: [join(methods, 'ceo')],
        dshHome: join(methods, 'home'),
        agentsHome: join(methods, 'agents'),
      })
      const listed = await provider.list({ cwd: methods, signal: controller.signal })
      const candidates = Array.isArray(listed) ? listed : listed.candidates
      const found = candidates.find(candidate => candidate.name === 'ok-method')
      expect(found).toBeDefined()
      if (found === undefined) return
      const skill = await provider.get(found, { cwd: methods, signal: controller.signal })
      expect(skill?.name).toBe('ok-method')
      expect(skill?.content).toContain('先列清单')
    } finally {
      controller.abort()
      rmSync(methods, { recursive: true, force: true })
    }
  })
})
