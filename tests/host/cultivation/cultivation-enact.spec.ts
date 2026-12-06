/** V6.5 Slice 4：人侧 `/cultivation enact <role>` 直立规矩、跨角色 `--role` 撤回、原子回滚与模型零写权守卫。 */
import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseRecord } from '../../../packages/company-pack/src/lib/cultivation/cultivation.ts'
import { parseEnactedSlug } from '../../../packages/company-pack/src/client/cultivation/cultivation-actions.ts'
import { cultivationRegistrations, invokeCultivation, withCultivationWorkspace } from '../../support/cultivation-harness.ts'

describe('V6.5 Slice 4 · /cultivation enact 与跨角色 revoke --role', () => {
  it('CEO 会话可直立规矩给 CFO（落 records/*.md + 部署 SKILL.md），且同会话可经 revoke --role=cfo 原子撤回', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)

      // 1) Enact rule for CFO from CEO session (single sentence, no :: required)
      const enacted = await invokeCultivation(command, 'ceo', workspace, 'enact cfo 报价触及底线前必须先列三种降本方案')
      expect(enacted).toMatchObject({ kind: 'success' })
      const receipt = String((enacted as { text: string }).text)
      const slug = parseEnactedSlug(receipt)
      expect(slug).toMatch(/^method-/)

      // Record written on disk as status: adopted + methodSlug + decidedAt
      const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
      const files = readdirSync(recordsDir).filter(f => f.endsWith('.md'))
      expect(files).toHaveLength(1)
      const recordId = files[0]!.replace(/\.md$/, '')
      const parsed = parseRecord(recordId, readFileSync(join(recordsDir, files[0]!), 'utf8'))
      expect(parsed).toMatchObject({
        targetRole: 'cfo',
        proposerRole: 'ceo',
        proposerKind: 'human',
        status: 'adopted',
        methodSlug: slug,
        expectation: '报价触及底线前必须先列三种降本方案',
      })
      expect(parsed?.decidedAt).toBeDefined()

      // Method SKILL.md deployed under methods/cfo/<slug>/SKILL.md
      const skillPath = join(methods, 'cfo', slug!, 'SKILL.md')
      expect(existsSync(skillPath)).toBe(true)
      expect(readFileSync(skillPath, 'utf8')).toContain('报价触及底线前必须先列三种降本方案')

      // 2) Cross-role verify with --role=cfo succeeds from CEO session; bare verify still enforces role gate
      const bareVerify = await invokeCultivation(command, 'ceo', workspace, `verify ${recordId} pass :: 未带角色被拦`)
      expect(bareVerify).toMatchObject({ kind: 'error' })
      const crossVerify = await invokeCultivation(command, 'ceo', workspace, `verify --role=cfo ${recordId} pass :: 本轮报价已自动补齐方案`)
      expect(crossVerify).toMatchObject({ kind: 'success' })
      const afterVerify = parseRecord(recordId, readFileSync(join(recordsDir, files[0]!), 'utf8'))
      expect(afterVerify?.verification).toBe('pass')
      expect(afterVerify?.verificationHistory).toHaveLength(1)
      expect(afterVerify?.verificationHistory?.[0]?.evidence).toContain('本轮报价已自动补齐方案')

      // 3) Revoke from the SAME CEO session using --role=cfo (Toast 1-click Undo flow)
      const revoked = await invokeCultivation(command, 'ceo', workspace, `revoke --role=cfo ${slug!}`)
      expect(revoked).toMatchObject({ kind: 'success' })
      expect(existsSync(skillPath)).toBe(false)
      const afterRevoke = parseRecord(recordId, readFileSync(join(recordsDir, files[0]!), 'utf8'))
      expect(afterRevoke?.revokedAt).toBeDefined()
    })
  })

  it('拒绝未知角色、空期望句、非法 slug、缺 cultivationRoot 与 symlink 攻击路径', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)

      expect(await invokeCultivation(command, 'ceo', workspace, 'enact hacker 绕过校验')).toMatchObject({ kind: 'error' })
      expect(await invokeCultivation(command, 'ceo', workspace, 'enact cfo   ')).toMatchObject({ kind: 'error' })
      expect(await invokeCultivation(command, 'ceo', workspace, 'enact cfo --slug=../escape 越界')).toMatchObject({ kind: 'error' })
      expect(await invokeCultivation(command, 'ceo', workspace, 'revoke --role=hacker method-1')).toMatchObject({ kind: 'error' })

      // Missing cultivationRoot -> error without leaving orphan records
      const { command: noRootCmd } = cultivationRegistrations({}, undefined, workspace)
      expect(await invokeCultivation(noRootCmd, 'ceo', workspace, 'enact cfo 先算现金流')).toMatchObject({ kind: 'error' })
      expect(readdirSync(join(workspace, '.dsh-company', 'cultivation', 'records'))).toHaveLength(0)

      // Symlinked target role directory in methods root -> rejected safely
      const outside = join(workspace, 'outside-evil')
      mkdirSync(outside, { recursive: true })
      mkdirSync(methods, { recursive: true })
      symlinkSync(outside, join(methods, 'coo'))
      const symRes = await invokeCultivation(command, 'ceo', workspace, 'enact coo 排期需确认缓冲')
      expect(symRes).toMatchObject({ kind: 'error' })
      expect(existsSync(join(outside, 'SKILL.md'))).toBe(false)
      // Atomic rollback: failed enact after symlink check must leave ZERO orphan records on disk
      expect(readdirSync(join(workspace, '.dsh-company', 'cultivation', 'records'))).toHaveLength(0)
    })
  })

  it('保留原 adopt 多人分权角色闸与模型侧零直立写权（守住 rejected/2026-09-24 护栏）', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const reg = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      // Model-side tool surface has ONLY cultivation_propose (zero enact/adopt/revoke tools!)
      expect(reg.proposal.name).toBe('cultivation_propose')

      // Original adopt role gate MUST still block CEO from adopting a suggestion targeting CFO
      const suggested = await invokeCultivation(reg.command, 'ceo', workspace, 'suggest cfo 每次报价附敏感性分析 :: 列出三档情景')
      expect(suggested).toMatchObject({ kind: 'success' })
      const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
      const recordId = readdirSync(recordsDir).find(f => f.endsWith('.md'))!.replace(/\.md$/, '')
      const adoptCrossRole = await invokeCultivation(reg.command, 'ceo', workspace, `adopt ${recordId}`)
      expect(adoptCrossRole).toMatchObject({ kind: 'error' })
      expect(String((adoptCrossRole as { text: string }).text)).toContain('仅建议权')

      // Duplicate explicit --slug refused without overwriting existing SKILL.md AND without leaving orphan record
      const first = await invokeCultivation(reg.command, 'ceo', workspace, 'enact cfo --slug=margin-rule 首条规矩 :: 做法一')
      expect(first).toMatchObject({ kind: 'success' })
      const countAfterFirst = readdirSync(recordsDir).filter(f => f.endsWith('.md')).length
      const dup = await invokeCultivation(reg.command, 'ceo', workspace, 'enact cfo --slug=margin-rule 覆盖尝试 :: 做法二')
      expect(dup).toMatchObject({ kind: 'error' })
      expect(readFileSync(join(methods, 'cfo', 'margin-rule', 'SKILL.md'), 'utf8')).toContain('做法一')
      expect(readdirSync(recordsDir).filter(f => f.endsWith('.md')).length).toBe(countAfterFirst)
    })
  })

  it('V6.5 复审回归：-- 终结符防 flag 注入、>500 字给出明确字数报错、revoke/verify 拒绝未知 flag', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      // 1. Expectation starting with --slug= behind `--` is treated as literal expectation text, not a flag
      const escaped = await invokeCultivation(command, 'ceo', workspace, 'enact cfo -- --slug=fake 不要把参数当成标志')
      expect(escaped).toMatchObject({ kind: 'success' })
      expect(existsSync(join(methods, 'cfo', 'fake', 'SKILL.md'))).toBe(false)
      const slugMatch = /\/cultivation revoke --role=cfo ([a-z0-9-]+)/.exec(String(escaped.text ?? ''))
      expect(slugMatch).not.toBeNull()
      expect(readFileSync(join(methods, 'cfo', slugMatch![1]!, 'SKILL.md'), 'utf8')).toContain('--slug=fake 不要把参数当成标志')

      // 2. Expectation > 500 chars returns max-length error instead of "cannot be empty"
      const tooLong = await invokeCultivation(command, 'ceo', workspace, `enact cfo ${'a'.repeat(505)}`)
      expect(tooLong).toMatchObject({ kind: 'error' })
      expect(String(tooLong.text ?? '')).toContain('500')

      // 3. Unknown flags on revoke/verify fail closed
      const badRevoke = await invokeCultivation(command, 'ceo', workspace, `revoke --role=cfo ${slugMatch![1]!} --orpan`)
      expect(badRevoke).toMatchObject({ kind: 'error' })
      expect(existsSync(join(methods, 'cfo', slugMatch![1]!, 'SKILL.md'))).toBe(true)

      const badVerify = await invokeCultivation(command, 'ceo', workspace, 'verify r1 pass --bogus :: 依据')
      expect(badVerify).toMatchObject({ kind: 'error' })
    })
  })
})
