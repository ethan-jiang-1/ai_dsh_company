/**
 * 维 6 守卫：plan section 体量有界，且模型可见 prefix 不含每轮变化字符串。
 * prefix 字节棘轮的唯一权威是 handbook-budget 的 persona-budget（本文件不立第二本账）。
 * 注释与 `!!js` 配置不进模型，不计入（见 checks/lib/persona-budget.ts 头注）。
 */
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  blockScalar,
  perTurnVariableHits,
  personaBudgetViolations,
} from '../../checks/lib/persona-budget.ts'

const PRESETS = join(import.meta.dirname, '../../packages/company-pack/presets')
const presetFiles = readdirSync(PRESETS)
  .map(name => ({ name, file: join(PRESETS, name, 'agent.cordis.yml') }))
  .filter(({ file }) => existsSync(file))

describe('persona budget（模型可见段）', () => {
  it.each(presetFiles.map(p => [p.name, p.file] as const))('%s：section 不超预算且 prefix 无每轮变化字符串', (_name, file) => {
    expect(personaBudgetViolations(readFileSync(file, 'utf8'))).toEqual([])
  })

  it('能抽出真实 CEO prefix（守卫不是空转）', () => {
    const ceo = readFileSync(join(PRESETS, 'ceo/agent.cordis.yml'), 'utf8')
    expect(blockScalar(ceo, 'prefix')).toContain('You are the CEO of this company')
  })

  it('负例：注入日期的 prefix 被判为每轮变化（守卫能咬人）', () => {
    const ceo = readFileSync(join(PRESETS, 'ceo/agent.cordis.yml'), 'utf8')
    const poisoned = ceo.replace('You are the CEO of this company', 'You are the CEO of this company as of 2026-12-11')
    expect(personaBudgetViolations(poisoned).map(v => v.rule)).toContain('per-turn-variable')
  })

  it('perTurnVariableHits：日期/时刻/UUID/模板插值各自可识别，稳定文本为空', () => {
    expect(perTurnVariableHits('on 2026-12-11')).toEqual(['date'])
    expect(perTurnVariableHits('at 13:22:49')).toEqual(['time'])
    expect(perTurnVariableHits('id 3f2a1b9c-1234-4abc-8def-0123456789ab')).toEqual(['uuid'])
    expect(perTurnVariableHits('hi ${name}')).toEqual(['template'])
    expect(perTurnVariableHits('stable text, no variables')).toEqual([])
  })
})
