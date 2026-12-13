/**
 * 角色能力指路 skill（`tuning-a-role`）的 keyless 判据（2026-12-13 BUG-671）。
 *
 * 判据：
 * ① 站点只此一份：住 `presets/_shared/cultivation/skills/`，六个高管都挂该根，角色 `skills/` 下无副本；
 * ② frontmatter 形状：`name` 与目录同名、`description` 单行且够短（撑 `skill-catalog-budget` 2304B）；
 * ③ 内容对齐现行 UI（2026-12-10 下钻专页）：HQ → 高管班子 → 卡上「立规矩」/「培养」→ 专页
 *    「启动培养对话」+ 待批收件箱；并点名 `Charter & Rules` 的规矩库；
 * ④ 三条硬禁令：不得宣称没有设置界面、不得指仓库/`.dsh-company/overrides/` 路径、不得输出已退役旧按钮名
 *    （`Make a rule` / `Executive Bench -> Set rule` 之外的旧称「收件箱在同一标签页」）。
 * ⑤ zh / en 两套可见标签都点到（模型按用户界面语言取词）。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot } from '../../tools/lib/core/repository-layout.ts'

const PRESETS_ROOT = join(repositoryRoot, 'packages/company-pack/presets')
const SHARED_DIR = join(PRESETS_ROOT, '_shared/cultivation/skills/tuning-a-role')
const PRESETS = ['ceo', 'cfo', 'cmo', 'coo', 'vp-eng', 'vp-sales']

function skillText(): string {
  return readFileSync(join(SHARED_DIR, 'SKILL.md'), 'utf8')
}

// 负例留证 2026-12-13：BUG-671 —— skill 只在 `presets/ceo/skills/` 且写的是已退役按钮名时，
// 「站点唯一性 / 六角色挂载 / 现行入口名 / 三条硬禁令」四组断言红；升层到 `_shared/cultivation/skills/`
// 并刷新为 Dec-10 现行入口后绿（真模型双问的答复同步转为正确入口）。
describe('tuning-a-role skill（角色能力指路）', () => {
  it('BUG-671：只有一份：住 _shared/cultivation/skills，六位高管都挂该根，角色 skills/ 下无副本', () => {
    expect(existsSync(join(SHARED_DIR, 'SKILL.md')), '共享站点缺失').toBe(true)
    for (const role of PRESETS) {
      const yml = readFileSync(join(PRESETS_ROOT, role, 'agent.cordis.yml'), 'utf8')
      expect(yml, `${role} 未挂 _shared/cultivation/skills/`).toContain('presets/_shared/cultivation/skills/')
      expect(existsSync(join(PRESETS_ROOT, role, 'skills/tuning-a-role')), `${role} 仍有副本`).toBe(false)
    }
  })

  it('frontmatter：name 与目录同名、description 单行且 ≤ 190B（守 skill-catalog-budget）', () => {
    const text = skillText()
    const match = /^---\n([\s\S]*?)\n---\n/u.exec(text)
    expect(match, '缺 frontmatter').not.toBeNull()
    const head = match?.[1] ?? ''
    expect(head).toMatch(/^name: tuning-a-role$/mu)
    const description = /^description: "(.+)"$/mu.exec(head)?.[1] ?? ''
    expect(description.split('\n')).toHaveLength(1)
    expect(Buffer.byteLength(description, 'utf8')).toBeLessThanOrEqual(190)
    expect(description).toContain('Dream Team HQ')
  })

  it('内容对齐现行 UI：HQ → 高管班子 → 立规矩/培养 → 专页启动培养对话 + 待批收件箱 + 规矩库', () => {
    const text = skillText()
    for (const needle of [
      'Dream Team HQ',
      'Executive Bench',
      'Set rule',
      'Cultivate',
      'Cultivate <role>',
      'Start Cultivation Thread',
      'pending-count badge',
      'Charter & Rules',
      'Active Rules & Pending Suggestions',
      'cultivation_propose',
    ]) {
      expect(text, `缺 ${needle}`).toContain(needle)
    }
    // 正文守「preset skill 英文」棘轮：中英标签由模型按用户界面语言取词，不在本文件里写死
    expect(text).toMatch(/translate the entry names into the user's UI language/i)
    expect(text, 'skill 正文不得混入中文（internal-english 棘轮）').not.toMatch(/[\u3400-\u9fff]/u)
  })

  it('三条硬禁令：不得宣称没有设置界面 / 不得指仓库与 overrides 路径 / 不得编 URL', () => {
    const text = skillText()
    // 反向口径必须显式写着（避免模型自行发明「没有设置页」）
    expect(text).toContain('never say there is no settings screen')
    expect(text).toMatch(/never answer with repository paths/i)
    expect(text).toContain('.dsh-company/overrides/')
    expect(text).toMatch(/no routes, so a URL cannot open a panel/i)
    // 不得把新技能写成「让用户去改文件」
    expect(text).toMatch(/do not send the user to edit files/i)
  })

  it('退役旧按钮名不再作为指引出现（只允许出现在「不得宣称/不得指」的负向句式里）', () => {
    const text = skillText()
    for (const retired of ['Make a rule', 'inbox in the same tab']) {
      for (const line of text.split('\n').filter(l => l.includes(retired))) {
        expect(line, `旧指引仍在正向句式里：${retired}`).toMatch(/never|not|do not|no /i)
      }
    }
  })

  it('专属 skills 目录不再残留 tuning-a-role 空壳', () => {
    for (const role of PRESETS) {
      const dir = join(PRESETS_ROOT, role, 'skills')
      if (!existsSync(dir)) continue
      const names = readdirSync(dir, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name)
      expect(names, `${role} 仍列 tuning-a-role`).not.toContain('tuning-a-role')
    }
  })
})
