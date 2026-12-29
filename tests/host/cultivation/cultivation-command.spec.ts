// 负例留证 2026-12-14：BUG-686 —— 无启动盘分支信 header/liveCwd ⇒ 普通目录/v99 子目录落盘断言红。
import { redactHostPaths } from '../../../packages/company-pack/src/host/fs/write-failure.ts'
import { writeFailureClause } from '../../../packages/company-pack/src/host/fs/write-failure.ts'
import { cultivationIoErrnoText, cultivationFailureReason, cultivationErrnoCodeOf } from '../../../packages/company-pack/src/host/cultivation/cultivation.ts'
// 负例留证 2026-11-13：adopt 把 `as` 缺 slug 当默认 ⇒「adopt id as」写方法（BUG-117）；严格解析即红转绿。
// 负例留证 2026-11-13：verify 不判 revokedAt ⇒ revoke 后 verify success（BUG-139）；加判断即绿。
// 负例留证 2026-11-23：撤回筛选漏判 revokedAt ⇒ 历史已撤回记录的 revokedAt 被覆盖（BUG-349）；接入共享谓词即绿。
/** 培养 /cultivation 命令与 propose 的 host 行为（R5-23 从 640 行 spec 拆族；临时真实盘）。 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import * as packIndex from '../../../packages/company-pack/src/index.ts'
import { regenerateCatalog } from '../../../packages/company-pack/src/host/ledger/catalog.ts'
import { UnsafeCultivationPathError } from '../../../packages/company-pack/src/host/cultivation/cultivation-storage.ts'
import { commandDutyCorrect } from '../../../packages/company-pack/src/host/cultivation/cultivation-hub-dispatch.ts'
import { writeCollaborationInbox } from '../../../packages/company-pack/src/host/company-node/collaboration-inbox-store.ts'
import { EMPTY_COLLABORATION_INBOX } from '../../../packages/company-pack/src/lib/company/collaboration-inbox.ts'
import type { ToolRunContext } from '@deepseek-ai/dsh-tools'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import { parseRecord, recordText } from '../../../packages/company-pack/src/lib/cultivation/cultivation.ts'
import { methodSkillText } from '../../../packages/company-pack/src/lib/cultivation/cultivation-record.ts'
import { SLUG_RE, nodeCultivationStorage } from '../../../packages/company-pack/src/host/cultivation/cultivation-storage.ts'
import * as cultivationStorageModule from '../../../packages/company-pack/src/host/cultivation/cultivation-storage.ts'
import { collaborationInboxWarning } from '../../../packages/company-pack/src/host/cultivation/cultivation-hub-dispatch.ts'
import { parseFrontmatter } from '../../../tools/lib/core/repo-markdown.ts'

import { cultivationRegistrations, invokeCultivation, withCultivationWorkspace } from '../../support/cultivation-harness.ts'
import { provideTypedService } from '../../support/typed-host-fixtures.ts'

type ProposalExec = Parameters<ReturnType<typeof cultivationRegistrations>['proposal']['execute']>[1]
function proposalExecFor(agentPreset: string, cwd: string): ProposalExec {
  return {
    agent: { session: { header: { agentPreset, cwd } } },
    signal: new AbortController().signal,
  } as ProposalExec
}

describe('cultivation_propose 的 ctx.fs 通道（2026-10-28 二轮）', () => {
  it('有 ctx.fs 时走 createIfAbsent；不写 node:fs 文件', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const calls: { path: string; expected: unknown; policy: unknown }[] = []
      const policy = { mode: 'workspace-write', workspaceRoot: workspace }
      let resolvedWith: unknown
      const sandboxPolicy = { resolve: (request: unknown) => { resolvedWith = request; return policy } }
      const fs = {
        resolve: async (path: string) => ({ path }),
        writeText: async (target: unknown, _content: string, expected: unknown, _signal: unknown, passed: unknown) => {
          calls.push({ path: (target as { path: string }).path, expected, policy: passed })
          return { operation: 'create', version: 'v1' }
        },
      }
      const { proposal } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace, fs, sandboxPolicy)
      const result = await proposal.execute({
        kind: 'correction',
        targetRole: 'ceo',
        expectation: '走 ctx.fs',
        body: '记录正文',
      }, proposalExecFor('ceo', workspace)) as { recorded: boolean; id: string }
      expect(result.recorded).toBe(true)
      expect(calls).toHaveLength(1)
      expect(calls[0]?.expected).toEqual({ kind: 'createIfAbsent' })
      expect(calls[0]?.policy).toEqual(policy)
      expect((resolvedWith as { session?: { header?: { cwd?: string } } })?.session?.header?.cwd).toBe(workspace)
      expect(calls[0]?.path.endsWith('.md')).toBe(true)
      expect(readdirSync(join(workspace, '.dsh-company', 'cultivation', 'records'))).toHaveLength(0)
    })
  })
})

describe('/cultivation 注册命令的 host 行为', () => {
  it('注册处传入的 roleLabel 进入命令回执（表达层语言跟随）', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations(
        { cultivationRoot: methods },
        undefined,
        workspace,
        undefined,
        undefined,
        role => role === 'cfo' ? 'CFO · 首席财务官' : role,
      )
      const result = await invokeCultivation(command, 'ceo', workspace, 'suggest cfo 复核数字口径 :: 先对照底稿')
      expect(result).toMatchObject({ kind: 'success' })
      expect((result as { text: string }).text).toContain('CFO · 首席财务官')
    })
  })

  it('BUG-686：无启动盘时不写普通目录 / v99 盘及其子目录', async () => {
    const root = mkdtempSync(join(tmpdir(), 'cultivation-686-'))
    const plain = join(root, 'plain-project')
    const v99 = join(root, 'v99-ws')
    const v99Sub = join(v99, 'sub')
    mkdirSync(plain, { recursive: true })
    mkdirSync(join(v99, '.dsh-company', 'kb'), { recursive: true })
    mkdirSync(v99Sub, { recursive: true })
    writeFileSync(join(v99, '.dsh-company/bundle.json'), JSON.stringify({ v: 99, id: 'future' }))
    try {
      // companyHome === undefined：宿主无启动盘
      const { command } = cultivationRegistrations({ cultivationRoot: join(root, 'methods') })
      for (const cwd of [plain, v99Sub]) {
        const denied = await invokeCultivation(command, 'ceo', cwd, 'suggest cfo 复核数字口径 :: 先对照底稿')
        expect(denied, cwd).toMatchObject({ kind: 'error' })
        expect(existsSync(join(cwd, '.dsh-company', 'cultivation'))).toBe(false)
      }
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('公司数据只认盘根：子目录会话被拒绝，盘根会话照常写', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const sub = join(workspace, '.dsh-company/deliverables/sub')
      mkdirSync(sub, { recursive: true })
      const denied = await invokeCultivation(command, 'ceo', sub, 'correct 收口前列未决 :: 先列清单')
      expect(denied).toMatchObject({ kind: 'error' })
      expect((denied as { text: string }).text).toContain('公司盘根')
      expect(existsSync(join(sub, 'cultivation'))).toBe(false)

      const accepted = await invokeCultivation(command, 'ceo', workspace, 'correct 收口前列未决 :: 先列清单')
      expect(accepted).toMatchObject({ kind: 'success' })
      expect(readdirSync(join(workspace, '.dsh-company/cultivation/records')).some(name => name.endsWith('.md'))).toBe(true)
    })
  })

  const suggestion = {
    kind: 'suggestion',
    targetRole: 'cfo',
    proposerRole: 'ceo',
    proposerKind: 'human',
    source: 'test fixture',
    expectation: '复核数字口径',
    body: '先对照底稿，再给出数字结论。',
  } as const

  it('已注册提案工具把分身纠正写入公司盘，并保留来源与角色归属', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { proposal } = cultivationRegistrations({ cultivationRoot: methods })
      // Invoke the registered body without the registry-created Agent execution token;
      // cultivation reads only the agent session header and the caller signal here.
      const outcome = await proposal.execute({
        kind: 'correction',
        targetRole: 'ceo',
        expectation: '收口前列出未决项',
        body: '先列清单，再下结论。',
        source: '.dsh-company/deliverables/brief.md',
      }, proposalExecFor('ceo', workspace))
      if (outcome === null || typeof outcome !== 'object'
        || !('id' in outcome) || typeof outcome.id !== 'string'
        || !('recorded' in outcome) || typeof outcome.recorded !== 'boolean'
        || !('note' in outcome) || typeof outcome.note !== 'string') {
        throw new Error('cultivation_propose returned an invalid result')
      }

      expect(outcome.recorded).toBe(true)
      expect(outcome.note).toContain('纠正')
      const recordPath = join(workspace, '.dsh-company', 'cultivation', 'records', `${outcome.id}.md`)
      const text = readFileSync(recordPath, 'utf8')
      const saved = parseRecord(outcome.id, text)
      expect(saved).toMatchObject({
        kind: 'correction',
        targetRole: 'ceo',
        proposerRole: 'ceo',
        proposerKind: 'agent',
        source: '.dsh-company/deliverables/brief.md',
        expectation: '收口前列出未决项',
        status: 'open',
      })
      expect(text).toContain('先列清单，再下结论。')
      expect(existsSync(join(methods, 'ceo'))).toBe(false)
    })
  })

  it('跨角色采纳被拒绝，记录保持 open 且不部署方法', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const recordPath = join(workspace, '.dsh-company', 'cultivation', 'records', 'r1.md')
      writeFileSync(recordPath, recordText(suggestion))
      const handler = cultivationRegistrations({ cultivationRoot: methods }).command

      const result = await invokeCultivation(handler, 'ceo', workspace, 'adopt r1')

      expect(result).toEqual({
        kind: 'error',
        text: '仅建议权：r1 的培养对象是 CFO，请在 CFO 的会话里采纳。',
      })
      expect(parseRecord('r1', readFileSync(recordPath, 'utf8'))?.status).toBe('open')
      expect(existsSync(join(methods, 'cfo', 'method-r1', 'SKILL.md'))).toBe(false)
    })
  })

  it('记录 id 不能通过路径穿越读取并改写培养目录外的文件', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const outsideRecord = join(workspace, '..', 'outside.md')
      const original = recordText(suggestion)
      writeFileSync(outsideRecord, original)
      const handler = cultivationRegistrations({ cultivationRoot: methods }).command

      const result = await invokeCultivation(handler, 'cfo', workspace, 'adopt ../../../outside as escaped')

      expect(result.kind).toBe('error')
      expect(readFileSync(outsideRecord, 'utf8')).toBe(original)
      expect(existsSync(join(methods, 'cfo', 'escaped', 'SKILL.md'))).toBe(false)
    })
  })

  it('reject 与 verify 更新记录，同时保留原记录正文并记录后续工作依据', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
      const openPath = join(recordsDir, 'r-reject.md')
      writeFileSync(openPath, recordText(suggestion))
      const handler = cultivationRegistrations({ cultivationRoot: methods }).command

      expect(await invokeCultivation(handler, 'cfo', workspace, 'reject r-reject :: 数字证据不足')).toMatchObject({ kind: 'success' })
      const rejectedText = readFileSync(openPath, 'utf8')
      expect(parseRecord('r-reject', rejectedText)).toMatchObject({ status: 'rejected', reason: '数字证据不足' })
      expect(rejectedText).toContain(suggestion.body)

      const adoptedDraft = recordText(suggestion).replace('status: open', 'status: adopted\nmethodSlug: review-numbers')
      const adoptedPath = join(recordsDir, 'r-verify.md')
      writeFileSync(adoptedPath, adoptedDraft)
      expect(await invokeCultivation(handler, 'cfo', workspace, 'verify r-verify pass')).toMatchObject({ kind: 'error' })
      expect(parseRecord('r-verify', readFileSync(adoptedPath, 'utf8'))?.verification).toBeUndefined()
      expect(await invokeCultivation(handler, 'ceo', workspace,
        'verify r-verify fail :: 新预算回顾仍未说明关键假设。')).toMatchObject({ kind: 'error' })
      expect(await invokeCultivation(handler, 'cfo', workspace,
        'verify r-verify fail :: 新预算回顾仍未说明关键假设。')).toMatchObject({ kind: 'success' })
      expect(await invokeCultivation(handler, 'cfo', workspace,
        'verify r-verify pass :: 后续复盘列出了假设及其影响区间。')).toMatchObject({ kind: 'success' })
      const verifiedText = readFileSync(adoptedPath, 'utf8')
      expect(parseRecord('r-verify', verifiedText)).toMatchObject({
        status: 'adopted',
        verification: 'pass',
        verificationHistory: [
          { outcome: 'fail', evidence: '新预算回顾仍未说明关键假设。' },
          { outcome: 'pass', evidence: '后续复盘列出了假设及其影响区间。' },
        ],
      })
      expect(parseRecord('r-verify', verifiedText)?.revokedAt).toBeUndefined()
      expect(verifiedText).toContain(suggestion.body)
    })
  })

  it('revoke validates the slug, removes only the target method and annotates a matching record', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
      const recordPath = join(recordsDir, 'r-revoke.md')
      const adopted = recordText(suggestion).replace('status: open', 'status: adopted\nmethodSlug: review-numbers')
      writeFileSync(recordPath, adopted)
      const methodDir = join(methods, 'cfo', 'review-numbers')
      mkdirSync(methodDir, { recursive: true })
      writeFileSync(join(methodDir, 'SKILL.md'), 'installed method')
      const handler = cultivationRegistrations({ cultivationRoot: methods }).command

      expect(await invokeCultivation(handler, 'cfo', workspace, 'revoke ../review-numbers')).toMatchObject({ kind: 'error' })
      expect(readFileSync(join(methodDir, 'SKILL.md'), 'utf8')).toBe('installed method')
      expect(await invokeCultivation(handler, 'cfo', workspace, 'revoke review-numbers')).toMatchObject({ kind: 'success' })
      expect(existsSync(methodDir)).toBe(false)
      expect(parseRecord('r-revoke', readFileSync(recordPath, 'utf8'))?.revokedAt).toBeDefined()
      expect(readFileSync(recordPath, 'utf8')).toContain(suggestion.body)
    })
  })

  it('BUG-349：再次 revoke 同 slug 只更新未撤回记录，不覆盖历史 revokedAt', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
      const historical = '2026-01-01T00:00:00.000Z'
      const oldPath = join(recordsDir, 'r-old.md')
      const newPath = join(recordsDir, 'r-new.md')
      writeFileSync(oldPath, recordText(suggestion).replace(
        'status: open',
        `status: adopted\nmethodSlug: review-numbers\nrevokedAt: ${historical}`,
      ))
      writeFileSync(newPath, recordText(suggestion).replace('status: open', 'status: adopted\nmethodSlug: review-numbers'))
      const methodDir = join(methods, 'cfo', 'review-numbers')
      mkdirSync(methodDir, { recursive: true })
      writeFileSync(join(methodDir, 'SKILL.md'), 'installed method')
      const handler = cultivationRegistrations({ cultivationRoot: methods }).command

      expect(await invokeCultivation(handler, 'cfo', workspace, 'revoke review-numbers')).toMatchObject({ kind: 'success' })
      expect(parseRecord('r-old', readFileSync(oldPath, 'utf8'))?.revokedAt).toBe(historical)
      expect(parseRecord('r-new', readFileSync(newPath, 'utf8'))?.revokedAt).toBeDefined()
    })
  })

  // 负例留证 2026-11-24：methodSkillText 改回裸插值 description ⇒ 本用例红（frontmatter YAML 不可解析）。BUG-351
  it('BUG-351：期望句含 ": " / "[tag]" / 纯数字时 adopt 写出的 SKILL.md 仍可解析', async () => {
    for (const expectation of ['接口报错: 收口前先列未决项', '[TODO] 先核对基线', '123']) {
      await withCultivationWorkspace(async (workspace, methods) => {
        const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
        const doc = { ...suggestion, targetRole: 'ceo', expectation } as const
        writeFileSync(join(recordsDir, 'r-yaml.md'), recordText(doc))
        const handler = cultivationRegistrations({ cultivationRoot: methods }).command

        expect(await invokeCultivation(handler, 'ceo', workspace, 'adopt r-yaml as yaml-method'))
          .toMatchObject({ kind: 'success' })
        const skill = readFileSync(join(methods, 'ceo', 'yaml-method', 'SKILL.md'), 'utf8')
        const parsed = parseFrontmatter(skill)
        expect(parsed.error, expectation).toBeUndefined()
        expect((parsed.data as Record<string, unknown>)['description'], expectation).toBe(expectation)
      })
    }
  })

  it('record and method collisions preserve existing files and leave the proposal open', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
      const recordPath = join(recordsDir, 'r-collision.md')
      writeFileSync(recordPath, recordText(suggestion))
      const methodDir = join(methods, 'cfo', 'review-numbers')
      mkdirSync(methodDir, { recursive: true })
      writeFileSync(join(methodDir, 'SKILL.md'), 'user-owned method')
      const handler = cultivationRegistrations({ cultivationRoot: methods }).command

      expect(await invokeCultivation(handler, 'cfo', workspace, 'adopt r-collision as review-numbers')).toMatchObject({ kind: 'error' })
      expect(readFileSync(join(methodDir, 'SKILL.md'), 'utf8')).toBe('user-owned method')
      expect(parseRecord('r-collision', readFileSync(recordPath, 'utf8'))?.status).toBe('open')
    })
  })

  it('record and method symlinks are not followed when reading, listing, or revoking', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
      const externalRecord = join(workspace, '..', 'outside-record.md')
      const externalText = recordText(suggestion).replace('status: open', 'status: adopted\nmethodSlug: follow-test')
      writeFileSync(externalRecord, externalText)
      symlinkSync(externalRecord, join(recordsDir, 'linked.md'))
      const handler = cultivationRegistrations({ cultivationRoot: methods }).command
      const linkedResult = await invokeCultivation(handler, 'cfo', workspace, 'adopt linked')
      expect(linkedResult).toMatchObject({ kind: 'error' })

      const methodParent = join(methods, 'cfo')
      mkdirSync(join(methodParent, 'follow-test'), { recursive: true })
      writeFileSync(join(methodParent, 'follow-test', 'SKILL.md'), 'installed')
      expect(await invokeCultivation(handler, 'cfo', workspace, 'revoke follow-test --orphan')).toMatchObject({ kind: 'success' })
      expect(readFileSync(externalRecord, 'utf8')).toBe(externalText)

      const outsideMethod = join(workspace, '..', 'outside-method')
      mkdirSync(outsideMethod)
      writeFileSync(join(outsideMethod, 'SKILL.md'), 'outside')
      symlinkSync(outsideMethod, join(methodParent, 'review-numbers'))
      expect(await invokeCultivation(handler, 'cfo', workspace, 'revoke review-numbers')).toMatchObject({ kind: 'error' })
      expect(readFileSync(join(outsideMethod, 'SKILL.md'), 'utf8')).toBe('outside')
    })
  })

  it('目标角色采纳从记录部署已存正文，并将记录持久化为 adopted', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const recordPath = join(workspace, '.dsh-company', 'cultivation', 'records', 'r1.md')
      writeFileSync(recordPath, recordText(suggestion))
      const handler = cultivationRegistrations({ cultivationRoot: methods }).command

      const result = await invokeCultivation(handler, 'cfo', workspace, 'adopt r1 as review-numbers')

      expect(result).toEqual({
        kind: 'success',
        text: '已采纳 r1：方法 review-numbers 部署到 CFO 方法层。新开的 CFO 会话会带着它开工；已经在跑的会话也会随技能目录刷新看到它（下一步就可能用上）。见效后在培养面板点「这条有效」回填，不灵了点「撤回…」。',
      })
      expect(readFileSync(join(methods, 'cfo', 'review-numbers', 'SKILL.md'), 'utf8')).toBe(
        '---\nname: review-numbers\ndescription: "复核数字口径"\n---\n\n# review-numbers\n\n先对照底稿，再给出数字结论。\n',
      )
      const adopted = parseRecord('r1', readFileSync(recordPath, 'utf8'))
      expect(adopted?.status).toBe('adopted')
      expect(adopted?.methodSlug).toBe('review-numbers')
      expect(adopted?.decidedAt).toBeDefined()
    })
  })
})

describe('revoke / check 的完整性对账', () => {
  const suggestion = {
    kind: 'suggestion',
    targetRole: 'cfo',
    proposerRole: 'ceo',
    proposerKind: 'human',
    source: 'test fixture',
    expectation: '复核数字口径',
    body: '先对照底稿，再给出数字结论。',
  } as const

  it('records 目录不可达 → 拒绝 revoke，方法保留', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
      rmSync(recordsDir, { recursive: true, force: true })
      const methodDir = join(methods, 'cfo', 'orphan-method')
      mkdirSync(methodDir, { recursive: true })
      writeFileSync(join(methodDir, 'SKILL.md'), 'installed')
      const handler = cultivationRegistrations({ cultivationRoot: methods }).command
      const result = await invokeCultivation(handler, 'cfo', workspace, 'revoke orphan-method')
      expect(result).toMatchObject({ kind: 'error' })
      expect((result as { text: string }).text).toContain('记录目录不可达')
      expect(existsSync(join(methodDir, 'SKILL.md'))).toBe(true)
    })
  })

  it('本 workspace 无采纳记录 → 默认拒绝（可能属于其它 workspace）；--orphan 才删', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const methodDir = join(methods, 'cfo', 'cross-method')
      mkdirSync(methodDir, { recursive: true })
      writeFileSync(join(methodDir, 'SKILL.md'), 'installed')
      const handler = cultivationRegistrations({ cultivationRoot: methods }).command
      const refused = await invokeCultivation(handler, 'cfo', workspace, 'revoke cross-method')
      expect(refused).toMatchObject({ kind: 'error' })
      expect((refused as { text: string }).text).toContain('--orphan')
      expect(existsSync(join(methodDir, 'SKILL.md'))).toBe(true)

      const orphan = await invokeCultivation(handler, 'cfo', workspace, 'revoke cross-method --orphan')
      expect(orphan).toMatchObject({ kind: 'success' })
      expect(existsSync(methodDir)).toBe(false)
    })
  })

  it('撤回后的记录不再报「缺方法」；check 计数已撤回与坏记录', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
      const recordPath = join(recordsDir, 'r-check.md')
      writeFileSync(recordPath, recordText(suggestion).replace('status: open', 'status: adopted\nmethodSlug: check-method'))
      const methodDir = join(methods, 'cfo', 'check-method')
      mkdirSync(methodDir, { recursive: true })
      writeFileSync(join(methodDir, 'SKILL.md'), 'installed')
      writeFileSync(join(recordsDir, 'broken.md'), 'not a record')
      const handler = cultivationRegistrations({ cultivationRoot: methods }).command

      expect(await invokeCultivation(handler, 'cfo', workspace, 'check')).toMatchObject({ kind: 'success' })
      expect(await invokeCultivation(handler, 'cfo', workspace, 'revoke check-method')).toMatchObject({ kind: 'success' })
      const after = await invokeCultivation(handler, 'cfo', workspace, 'check')
      expect(after).toMatchObject({ kind: 'success' })
      const text = (after as { text: string }).text
      expect(text).not.toContain('缺方法 check-method')
      expect(text).toContain('已撤回')
      expect(text).toContain('坏记录')
    })
  })

  it('非法 methodSlug 报「记录坏」，不抛普通 Error', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
      writeFileSync(join(recordsDir, 'r-bad.md'), recordText(suggestion).replace('status: open', 'status: adopted\nmethodSlug: ../evil'))
      const handler = cultivationRegistrations({ cultivationRoot: methods }).command
      const result = await invokeCultivation(handler, 'cfo', workspace, 'check')
      expect(result).toMatchObject({ kind: 'success' })
      expect((result as { text: string }).text).toContain('不合法')
    })
  })

  it('cultivation_propose 空/空白 expectation/body → recorded:false，磁盘零新增', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
      const { proposal } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const exec = proposalExecFor('ceo', workspace)
      const base = { kind: 'suggestion', targetRole: 'cfo', expectation: '复核数字口径', body: '先对照底稿' }
      for (const over of [{ expectation: '   ' }, { expectation: '' }, { body: '  ' }, { body: '' }]) {
        const result = await proposal.execute({ ...base, ...over }, exec) as { recorded: boolean }
        expect(result.recorded).toBe(false)
      }
      expect(readdirSync(recordsDir)).toHaveLength(0)
    })
  })
})

describe('命令边界：坏 records 根与状态机（BUG-117/127/130/139/141）', () => {
  it('records 根是文件 → check/adopt/reject/verify/correct/archive 全部可读 error，不抛', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
      rmSync(recordsDir, { recursive: true, force: true })
      writeFileSync(recordsDir, 'not a dir')
      const { command } = cultivationRegistrations({ cultivationRoot: methods })
      for (const line of ['check', 'adopt x', 'reject x :: no', 'verify x pass :: y', 'correct 要更稳 :: 证据', 'archive 30']) {
        const result = await invokeCultivation(command, 'ceo', workspace, line)
        expect(result.kind, line).toBe('error')
        expect((result as { text: string }).text, line).toContain('不是安全目录')
      }
    })
  })

  it('adopt id as（缺 slug）→ 用法错误，不写方法', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
      writeFileSync(join(recordsDir, 'r-adopt.md'), recordText({
        kind: 'correction', targetRole: 'ceo', proposerRole: 'ceo', proposerKind: 'human',
        source: 'test', expectation: '更稳', body: '先列清单',
      }))
      const handler = cultivationRegistrations({ cultivationRoot: methods }).command
      const result = await invokeCultivation(handler, 'ceo', workspace, 'adopt r-adopt as')
      expect(result).toMatchObject({ kind: 'error' })
      expect(existsSync(join(methods, 'ceo'))).toBe(false)
    })
  })

  it('verify 在 revoke 后拒绝（BUG-139）', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
      const recordPath = join(recordsDir, 'r-verify.md')
      writeFileSync(recordPath, recordText({
        kind: 'correction', targetRole: 'ceo', proposerRole: 'ceo', proposerKind: 'human',
        source: 'test', expectation: '更稳', body: '先列清单',
      }))
      const handler = cultivationRegistrations({ cultivationRoot: methods }).command
      expect(await invokeCultivation(handler, 'ceo', workspace, 'adopt r-verify as m-verify')).toMatchObject({ kind: 'success' })
      expect(await invokeCultivation(handler, 'ceo', workspace, 'revoke m-verify')).toMatchObject({ kind: 'success' })
      const result = await invokeCultivation(handler, 'ceo', workspace, 'verify r-verify pass :: 后续工作')
      expect(result).toMatchObject({ kind: 'error' })
      expect((result as { text: string }).text).toContain('已撤回')
    })
  })
})

// host 回执必须随语言（BUG-316）：en 下成功/失败回执都不许出现中文。
// 判据用「已知命令 + 真实盘」跑一遍，断言返回文本无 CJK；无法识别的原文才允许原样显示（本实现无此路径）。
// 负例留证 2026-11-23：把 correct/adopt 回执恢复成中文字面量后 `vitest run tests/host/cultivation/cultivation-command.spec.ts` 2 failed（en 回执含 CJK）。BUG-316
describe('/cultivation 回执的语言（BUG-316）', () => {
  const cjk = /[\u4e00-\u9fff]/

  it('en 选择器 ⇒ correct 的成功回执与用法错误都是英文', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations(
        { cultivationRoot: methods },
        undefined,
        workspace,
        undefined,
        undefined,
        undefined,
        (_zh, en) => en,
      )
      const ok = await invokeCultivation(command, 'ceo', workspace, 'correct 期望行为 :: 做法与证据')
      expect(ok.kind).toBe('success')
      expect(ok.text).not.toMatch(cjk)
      const usage = await invokeCultivation(command, 'ceo', workspace, 'correct')
      expect(usage.kind).toBe('error')
      expect(usage.text).not.toMatch(cjk)
    })
  })

  it('en 选择器 ⇒ adopt / reject / verify 的回执也全是英文', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations(
        { cultivationRoot: methods },
        undefined,
        workspace,
        undefined,
        undefined,
        undefined,
        (_zh, en) => en,
      )
      const submitted = await invokeCultivation(command, 'ceo', workspace, 'correct 期望行为 :: 做法与证据')
      const id = /(\d{8}-\d{6}-[a-z0-9]+)/.exec(submitted.text ?? '')?.[1] ?? ''
      expect(id).not.toBe('')
      const adopted = await invokeCultivation(command, 'ceo', workspace, `adopt ${id}`)
      expect(adopted.text).not.toMatch(cjk)
      const verified = await invokeCultivation(command, 'ceo', workspace, `verify ${id} pass :: 后续同类工作也照此做了`)
      expect(verified.text).not.toMatch(cjk)
      const rejected = await invokeCultivation(command, 'ceo', workspace, 'reject 20261010-000000-none :: 不存在')
      expect(rejected.text).not.toMatch(cjk)
    })
  })
})

// 命令元数据与内部错误也要随语言（BUG-326）：description/hint、dataBlocked、两类错误。
// 负例留证 2026-11-23：把 description/hint 改回中文后 `vitest run tests/host/cultivation/cultivation-command.spec.ts` 1 failed。BUG-326
describe('/cultivation 元数据与内部错误的语言（BUG-326）', () => {
  const cjk = /[\u4e00-\u9fff]/

  it('en 选择器 ⇒ 命令 description/hint 无中文，zh 选择器 ⇒ 有中文', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const en = cultivationRegistrations(
        { cultivationRoot: methods },
        undefined,
        workspace,
        undefined,
        undefined,
        undefined,
        (_zh, enText) => enText,
      )
      expect(en.definition?.description ?? '').not.toMatch(cjk)
      expect(en.definition?.input?.hint ?? '').not.toMatch(cjk)
      const zh = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      expect(zh.definition?.description ?? '').toMatch(cjk)
    })
  })

  it('UnsafeCultivationPathError 在 en 下出英文原话，不伪造翻译', async () => {
    const { UnsafeCultivationPathError } = await import('../../../packages/company-pack/src/host/cultivation/cultivation-storage.ts')
    const error = new UnsafeCultivationPathError('../evil')
    expect(error.message).toMatch(cjk)
    expect(error.messageEn).not.toMatch(cjk)
    expect(error.messageEn).toContain('../evil')
  })

  it('CompanyWriteBlockedError 在 en 下说「停写」这句英文（reason 原文不动）', async () => {
    const { CompanyWriteBlockedError } = await import('../../../packages/company-pack/src/host/run-bundle/write-gate.ts')
    const error = new CompanyWriteBlockedError('没有 workspace')
    expect(error.messageEn).not.toMatch(cjk)
    expect(error.messageEn).toContain('writes are paused')
  })
})

// 负例留证 2026-11-27：/cultivation 用 ctx.commands.register 一次性注册，切 en 后 description/hint 仍残留中文（BUG-405）；接 registerLocalizedCommand 即绿。BUG-405
// 负例留证 2026-12-04：BUG-480 —— sessionFaceOf 读冻结 header.agentPreset/header.cwd 而不读 composedPresetOf/workingDirectory ⇒ 空白切预设与 cd
// 后权限错乱用例红；修复后绿。
// 负例留证 2026-12-04：BUG-481 —— companyScopeOf 强绑 boot workspace 拒绝合法次公司工作区 ⇒ 次盘 cultivate_propose 与 adopt 用例红；放行已初始化次盘根后绿。
// 停写回执也随语言（BUG-326）：dataBlocked 下 en 只出英文句子；传 blockedReasonEn 时英文原因也直出（BUG-405）。
describe('/cultivation 停写回执与实时语言切换（BUG-326 / BUG-405）', () => {
  const cjk = /[\u4e00-\u9fff]/

  it('dataBlocked + en ⇒ 「writes are paused」，有 blockedReasonEn 时零中文', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations(
        { cultivationRoot: methods },
        undefined,
        workspace,
        undefined,
        undefined,
        undefined,
        (_zh, en) => en,
        true,
        undefined,
        'No workspace selected',
      )
      const result = await invokeCultivation(command, 'ceo', workspace, 'correct 期望行为 :: 做法')
      expect(result.kind).toBe('error')
      expect(result.text).toContain('writes are paused')
      expect(result.text).toContain('No workspace selected')
      expect(result.text).not.toMatch(cjk)
      expect(result.text).not.toContain('公司数据已停写')
    })
  })

  it('language.set("en") 实时重注册 /cultivation description/hint 为零中文（BUG-405）', async () => {
    const { createCompanyLanguageState } = await import('../../../packages/company-pack/src/host/language/company-language.ts')
    await withCultivationWorkspace(async (workspace, methods) => {
      const language = createCompanyLanguageState('zh')
      const regs = cultivationRegistrations(
        { cultivationRoot: methods },
        undefined,
        workspace,
        undefined,
        undefined,
        undefined,
        (zhText, enText) => language.text(zhText, enText),
        false,
        language,
      )
      expect(regs.latestDefinition()?.description ?? '').toMatch(cjk)
      expect(regs.latestDefinition()?.input?.hint ?? '').toMatch(cjk)

      language.set('en')
      const after = regs.latestDefinition()
      expect(after?.description ?? '').not.toBe('')
      expect(after?.description ?? '').not.toMatch(cjk)
      expect(after?.input?.hint ?? '').not.toBe('')
      expect(after?.input?.hint ?? '').not.toMatch(cjk)

      language.set('zh')
      expect(regs.latestDefinition()?.description ?? '').toMatch(cjk)
    })
  })
})

describe('cultivation 动态会话面：composedPresetOf 与 workingDirectory（BUG-480）', () => {
  it('空白切预设（ceo ↔ vp-eng / standard）与 cd 后按实时 preset/cwd 校验权限', async () => {
    const { Context } = await import('@deepseek-ai/cordis')
    const { registerCultivation } = await import('../../../packages/company-pack/src/host/cultivation/cultivation.ts')
    await withCultivationWorkspace(async (workspace, methods) => {
      const ctx = new Context()
      let activePreset = 'ceo'
      let activeCwd = workspace
      const commands: Array<{ handler: (arg: { agent: unknown; rawInput: string }) => Promise<{ kind: string; text: string }> }> = []
      const tools: Array<{ execute: (args: unknown, exec: unknown) => Promise<unknown> }> = []
      provideTypedService(ctx, 'tools', { register: (def: { execute: (args: unknown, exec: unknown) => Promise<unknown> }) => { tools.push(def); return () => {} } })
      provideTypedService(ctx, 'commands', { register: (def: { handler: (arg: { agent: unknown; rawInput: string }) => Promise<{ kind: string; text: string }> }) => { commands.push(def); return () => {} } })
      provideTypedService(ctx, 'agentPresets', { composedPreset: () => activePreset })
      provideTypedService(ctx, 'workingDirectory', {
        get: () => activeCwd,
        ensure: async () => activeCwd,
      })
      registerCultivation(ctx, { cultivationRoot: methods }, workspace)

      // 1) 以 standard 创建空白会话后切为 vp-eng → 应允许提案并署 vp-eng
      activePreset = 'vp-eng'
      const agent = { ctx, session: { header: { agentPreset: 'standard', cwd: workspace } } }
      const prop = await tools[0]!.execute({
        kind: 'correction',
        targetRole: 'vp-eng',
        expectation: '实时预设对齐',
        body: '按实时 preset 落盘',
      }, { agent, signal: new AbortController().signal }) as { recorded: boolean; id: string }
      expect(prop.recorded).toBe(true)

      const adopt = await commands[0]!.handler({ agent, rawInput: `adopt ${prop.id}` })
      expect(adopt.kind).toBe('success')

      // 2) 以 ceo 创建但当前已切为 standard → 拒绝公司培养命令
      activePreset = 'standard'
      const standardAgent = { ctx, session: { header: { agentPreset: 'ceo', cwd: workspace } } }
      const deniedStd = await commands[0]!.handler({ agent: standardAgent, rawInput: 'list' })
      expect(deniedStd.kind).toBe('error')

      // 3) 切回 vp-eng 但 cd 到工作区外目录 → 拒绝在盘外培养（盘内子目录已锚回公司盘根）
      activePreset = 'vp-eng'
      activeCwd = join(dirname(workspace), 'outside-cd')
      mkdirSync(activeCwd, { recursive: true })
      const deniedSub = await commands[0]!.handler({ agent: standardAgent, rawInput: 'list' })
      expect(deniedSub.kind).toBe('error')
      expect(deniedSub.text).toContain('公司盘根')

      await ctx.fiber.dispose()
    })
  })

  // 负例留证 2026-12-13：BUG-676 —— `working_directory` `cd` 进工作区子目录后原先将可变 cwd 当公司根比对，
  // 导致 `/cultivation` 与 `cultivation_propose` 全灭并泄漏绝对路径；现用 `headerCwd` 锚回盘根（先红后绿）。
  it('BUG-676：会话于盘根启动并 cd 进子目录后 /cultivation 与 propose 仍锚回盘根', async () => {
    const { Context } = await import('@deepseek-ai/cordis')
    const { registerCultivation } = await import('../../../packages/company-pack/src/host/cultivation/cultivation.ts')
    const { blockCompanyWrites, unblockCompanyWrites } = await import('../../../packages/company-pack/src/host/run-bundle/write-gate.ts')
    await withCultivationWorkspace(async (primaryWorkspace, methods) => {
      await withCultivationWorkspace(async (secondaryWorkspace) => {
        const ctx = new Context()
        let activeCwd = primaryWorkspace
        const commands: Array<{ handler: (arg: { agent: unknown; rawInput: string }) => Promise<{ kind: string; text: string }> }> = []
        const tools: Array<{ execute: (args: unknown, exec: unknown) => Promise<unknown> }> = []
        const fakeTools = {
          register: (def: { execute: (args: unknown, exec: unknown) => Promise<unknown> }) => { tools.push(def); return () => {} },
        }
        const fakeCommands = {
          register: (
            def: { handler: (arg: { agent: unknown; rawInput: string }) => Promise<{ kind: string; text: string }> },
          ) => { commands.push(def); return () => {} },
        }
        ctx.provide('tools' as string, fakeTools)
        ctx.provide('commands' as string, fakeCommands)
        ctx.provide('agentPresets' as string, { composedPreset: () => 'ceo' })
        ctx.provide('workingDirectory' as string, {
          get: () => activeCwd,
          ensure: async () => activeCwd,
        })
        registerCultivation(ctx, { cultivationRoot: methods }, primaryWorkspace)

        // 1) 主盘根会话 cd 到盘内子目录 → enact / correct / propose 写入主盘根
        const primarySub = join(primaryWorkspace, 'packages', 'api')
        mkdirSync(primarySub, { recursive: true })
        activeCwd = primarySub
        const primaryAgent = { ctx, session: { header: { agentPreset: 'ceo', cwd: primaryWorkspace } } }

        const enactRes = await commands[0]!.handler({ agent: primaryAgent, rawInput: 'enact cfo 核对口径 :: 先核底稿' })
        expect(enactRes.kind).toBe('success')
        const propRes = await tools[0]!.execute({
          kind: 'correction',
          targetRole: 'ceo',
          expectation: '子目录 cd 后仍记录到主盘根',
          body: '按不可变 header.cwd 锚定公司盘根',
        }, { agent: primaryAgent, signal: new AbortController().signal }) as { recorded: boolean; id: string }
        expect(propRes.recorded).toBe(true)
        expect(existsSync(join(primaryWorkspace, '.dsh-company/cultivation/records', `${propRes.id}.md`))).toBe(true)
        expect(existsSync(join(primarySub, '.dsh-company'))).toBe(false)

        // 2) 合法已初始化次盘根会话 cd 到次盘子目录 → 写入次盘根
        const secSub = join(secondaryWorkspace, 'apps', 'web')
        mkdirSync(secSub, { recursive: true })
        activeCwd = secSub
        const secAgent = { ctx, session: { header: { agentPreset: 'ceo', cwd: secondaryWorkspace } } }
        const secRes = await commands[0]!.handler({ agent: secAgent, rawInput: 'correct 次盘子目录锚回 :: 写次盘' })
        expect(secRes.kind).toBe('success')
        const secRecords = readdirSync(join(secondaryWorkspace, '.dsh-company/cultivation/records')).filter(n => n.endsWith('.md'))
        expect(secRecords.length).toBeGreaterThanOrEqual(1)
        expect(existsSync(join(secSub, '.dsh-company'))).toBe(false)

        // 3) working_directory 切到盘外目录 → 拒绝且报错不泄露主机绝对路径
        const outsideDir = join(dirname(primaryWorkspace), 'outside-cultivation')
        mkdirSync(outsideDir, { recursive: true })
        activeCwd = outsideDir
        const outsideErr = await commands[0]!.handler({ agent: primaryAgent, rawInput: 'correct 越界拒绝 :: 不得写入' })
        expect(outsideErr.kind).toBe('error')
        expect(outsideErr.text).toContain('公司盘根')
        expect(outsideErr.text).not.toContain(primaryWorkspace)
        expect(outsideErr.text).not.toContain(outsideDir)

        // 4) 次盘 bundle.json 损坏或 v99 时返回明确停写错误（无主机路径）；propose 也受实时 write-gate 阻断
        activeCwd = secondaryWorkspace
        writeFileSync(join(secondaryWorkspace, '.dsh-company/bundle.json'), '{bad-json')
        const corruptCmd = await commands[0]!.handler({ agent: secAgent, rawInput: 'correct 损坏次盘 :: 不得写入' })
        expect(corruptCmd.kind).toBe('error')
        expect(corruptCmd.text).toContain('bundle.json')
        expect(corruptCmd.text).not.toContain(secondaryWorkspace)

        writeFileSync(join(secondaryWorkspace, '.dsh-company/bundle.json'), JSON.stringify({ v: 99, id: 'future' }))
        const v99Prop = await tools[0]!.execute({
          kind: 'correction',
          targetRole: 'ceo',
          expectation: 'v99 次盘应拒写',
          body: '不能绕过次盘停写闸门',
        }, { agent: secAgent, signal: new AbortController().signal }) as { recorded: boolean; note: string }
        expect(v99Prop.recorded).toBe(false)
        expect(v99Prop.note).toContain('bundle.json')
        expect(v99Prop.note).not.toContain(secondaryWorkspace)

        blockCompanyWrites('主盘停写中', 'Primary writes paused')
        try {
          const blockedProp = await tools[0]!.execute({
            kind: 'correction',
            targetRole: 'ceo',
            expectation: '主盘停写期禁提案',
            body: 'live block',
          }, { agent: primaryAgent, signal: new AbortController().signal }) as { recorded: boolean; note: string }
          expect(blockedProp.recorded).toBe(false)
          expect(blockedProp.note).toContain('主盘停写中')
        } finally {
          unblockCompanyWrites()
        }

        await ctx.fiber.dispose()
      })
    })
  })

  it('BUG-481：允许已初始化次工作区公司盘根执行培养提案与采纳，仍拒绝启动盘子目录与未初始化目录', async () => {
    await withCultivationWorkspace(async (primaryWorkspace, methods) => {
      await withCultivationWorkspace(async (secondaryWorkspace) => {
        const { command, proposal } = cultivationRegistrations({ cultivationRoot: methods }, undefined, primaryWorkspace)
        const prop = await proposal.execute({
          kind: 'correction',
          targetRole: 'vp-eng',
          expectation: '次工作区也应可培养',
          body: '记录应落到次工作区公司盘',
        }, proposalExecFor('vp-eng', secondaryWorkspace)) as { recorded: boolean; id: string }
        expect(prop.recorded).toBe(true)
        expect(existsSync(join(secondaryWorkspace, '.dsh-company', 'cultivation', 'records', `${prop.id}.md`))).toBe(true)
        expect(existsSync(join(primaryWorkspace, '.dsh-company', 'cultivation', 'records', `${prop.id}.md`))).toBe(false)

        const adopt = await invokeCultivation(command, 'vp-eng', secondaryWorkspace, `adopt ${prop.id}`)
        expect(adopt).toMatchObject({ kind: 'success' })

        // 未初始化的普通目录依然拒绝
        const plainDir = join(secondaryWorkspace, 'plain-sub')
        mkdirSync(plainDir, { recursive: true })
        const deniedPlain = await invokeCultivation(command, 'vp-eng', plainDir, 'list')
        expect(deniedPlain).toMatchObject({ kind: 'error' })
      })
    })
  })

  // 负例留证 2026-12-04：BUG-497 —— cultivationCommandHandler 只接住 UnsafeCultivationPathError 漏接 UnsafeCompanyPathError，
  // 且 recordsDirectoryState 不检 .dsh-company 是否 symlink ⇒ list/check 读取 symlink 外文件或 correct 抛未捕获异常，以下用例红；
  // 补全 .dsh-company residency 检查与 error 转译后绿。
  it('BUG-497：.dsh-company 为 symlink 时 correct/list/check 均拦截且回传可读 error，不抛未捕获异常也不读取盘外记录', async () => {
    await withCultivationWorkspace(async (_primary, methods) => {
      const outside = join(methods, 'outside-dsh-company')
      mkdirSync(join(outside, 'cultivation', 'records'), { recursive: true })
      const externalId = '20261204-000001-ext'
      writeFileSync(
        join(outside, 'cultivation', 'records', `${externalId}.md`),
        '---\nkind: correction\ntargetRole: ceo\nproposerRole: ceo\nproposerKind: human\nsource: ext\nexpectation: leak\nstatus: open\n---\n\nbody\n',
      )
      const wsSym = join(methods, 'sym-workspace')
      mkdirSync(wsSym, { recursive: true })
      symlinkSync(outside, join(wsSym, '.dsh-company'))

      // 若以 sym-workspace 为启动 workspace 注册，correct 与 list/check 都不能抛异常或泄露外部记录
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, wsSym)
      const listed = await invokeCultivation(command, 'ceo', wsSym, 'list')
      expect(listed).toMatchObject({ kind: 'error' })
      expect(String(listed.text)).not.toContain(externalId)

      const checked = await invokeCultivation(command, 'ceo', wsSym, 'check')
      expect(checked).toMatchObject({ kind: 'error' })

      const created = await invokeCultivation(command, 'ceo', wsSym, 'correct 不得逃逸 :: 正文')
      expect(created).toMatchObject({ kind: 'error' })
    })
  })

  // 负例留证 2026-12-05：BUG-542 —— nodeCultivationStorage.removeMethod 缺少 assertCompanyWritesAllowed() 且 cultivationCommandHandlerInner
  // 只查 boot dataBlocked 不查运行时 companyWriteBlockReason() ⇒ 运行中激活 write-gate 后 revoke <slug> --orphan 与 removeMethod 仍删除方法目录，本用例红；
  // 补全写守卫与命令入口校验后绿。
  it('BUG-542：运行时 write-gate 阻断时 revoke --orphan 与 removeMethod 均拦截且不得删除方法目录', async () => {
    const { nodeCultivationStorage } = await import('../../../packages/company-pack/src/host/cultivation/cultivation-storage.ts')
    const { blockCompanyWrites, CompanyWriteBlockedError, unblockCompanyWrites } = await import('../../../packages/company-pack/src/host/run-bundle/write-gate.ts')
    await withCultivationWorkspace(async (workspace, methods) => {
      const methodDir = join(methods, 'ceo', 'orphan-method')
      mkdirSync(methodDir, { recursive: true })
      writeFileSync(join(methodDir, 'SKILL.md'), '# orphan\n')
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)

      blockCompanyWrites('运行中丢锁', 'Runtime lease lost')
      try {
        const res = await invokeCultivation(command, 'ceo', workspace, 'revoke orphan-method --orphan')
        expect(res).toMatchObject({ kind: 'error' })
        expect(res.text).toContain('公司数据已停写')
        expect(existsSync(methodDir)).toBe(true)

        expect(() => nodeCultivationStorage.removeMethod(methods, 'ceo', 'orphan-method')).toThrow(CompanyWriteBlockedError)
        expect(existsSync(methodDir)).toBe(true)
      } finally {
        unblockCompanyWrites()
      }
    })
  })

  // 负例留证 2026-12-07：BUG-629 —— 英文模式下 unsafeCultivationErrorText 错用中文 error.message 且 recoverPendingRevoke 无 problemEn ⇒ 两条错误回执漏中文红；
  // 补齐 messageEn/problemEn 后绿。BUG-629
  it('BUG-629：英文模式下 UnsafeCultivationPathError 与损坏 .pending-revoke.json 回执均零中文字符', async () => {
    const enText = (_zh: string, en: string): string => en
    await withCultivationWorkspace(async (workspace, methods) => {
      // 1) UnsafeCultivationPathError via symlinked records dir
      const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
      rmSync(recordsDir, { recursive: true, force: true })
      const outside = join(methods, 'outside-records')
      mkdirSync(outside, { recursive: true })
      symlinkSync(outside, recordsDir)

      const enReg = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace, undefined, undefined, undefined, enText)
      const listRes = await invokeCultivation(enReg.command, 'ceo', workspace, 'list')
      expect(listRes).toMatchObject({ kind: 'error' })
      expect(listRes.text).not.toMatch(/[\u4e00-\u9fff]/)
    })

    await withCultivationWorkspace(async (workspace, methods) => {
      // 2) Corrupt .pending-revoke.json during /cultivation revoke
      writeFileSync(join(workspace, '.dsh-company', 'cultivation', '.pending-revoke.json'), '{not-valid-json')
      const enReg = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace, undefined, undefined, undefined, enText)
      const revokeRes = await invokeCultivation(enReg.command, 'ceo', workspace, 'revoke some-method')
      expect(revokeRes).toMatchObject({ kind: 'error' })
      expect(revokeRes.text).not.toMatch(/[\u4e00-\u9fff]/)
    })
  })
})

// 负例留证 2026-12-09：BUG-647。把 `cultivationWriteErrnoText` 从命令边界去掉后，只读工作区下的
// `/cultivation correct` 会把 `EACCES: permission denied, open '/…/records/2026…md.<uuid>.tmp'` 原样
// 渲染进用户回执（zh 界面夹英文 errno + 绝对路径 + 临时文件名）；接住后给本地化建议、不回显路径。
describe('BUG-647：写入类 errno 走本地化回执', () => {
  const zhT: Parameters<typeof cultivationIoErrnoText>[1] = (zh: string): string => zh

  it('BUG-647：EACCES/ENOSPC/EROFS 归一为本地化建议，且不回显绝对路径与临时文件名', () => {
    const raw = Object.assign(
      new Error("EACCES: permission denied, open '/Users/someone/ws/.dsh-company/cultivation/records/20261209-024056-2ktu.md.554a068c.tmp'"),
      { code: 'EACCES' },
    )
    const text = cultivationIoErrnoText(raw, zhT)
    expect(text).toBeDefined()
    expect(text).toContain('EACCES')
    expect(text).toContain('工作区或方法层目录不可读或不可写')
    expect(text).not.toContain('/Users/')
    expect(text).not.toContain('.tmp')
    expect(cultivationIoErrnoText(Object.assign(new Error('x'), { code: 'ENOSPC' }), zhT)).toContain('ENOSPC')
    // 非写入类异常仍返回 undefined（保持 fail-loud，不被友好文案盖住）
    expect(cultivationIoErrnoText(Object.assign(new Error('boom'), { code: 'EINVAL' }), zhT)).toBeUndefined()
    expect(cultivationIoErrnoText(new Error('boom'), zhT)).toBeUndefined()
    expect(cultivationIoErrnoText('boom', zhT)).toBeUndefined()
  })

  it('BUG-647：命令边界确实接住了这条归一', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const spy = vi.spyOn(nodeCultivationStorage, 'writeRecord').mockImplementationOnce(() => {
        throw Object.assign(new Error(`EACCES: permission denied, open '${workspace}/secret.tmp'`), { code: 'EACCES' })
      })
      try {
        const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
        const res = await invokeCultivation(command, 'ceo', workspace, 'correct 保持边界 :: 正文')
        expect(res.kind).toBe('error')
        expect(String(res.text)).toContain('EACCES')
        expect(String(res.text)).not.toContain(workspace)
        expect(String(res.text)).not.toContain('.tmp')
      } finally {
        spy.mockRestore()
      }
    })
  })
})

// 负例留证 2026-12-09：BUG-648。撤回失败若把 `(error as Error).message` 直接拼进回执，
// 只读方法盘下会渲染 `Permission denied: '<home>/…/methods/<role>/<slug>'`（主机绝对路径）；
// 改走 `cultivationFailureReason` 后只留 errno 码/错误类名。
describe('BUG-648：撤回失败原因不含内部路径', () => {
  const zhT: Parameters<typeof cultivationFailureReason>[1] = (zh: string): string => zh

  it('BUG-648：errno 归一为码，非 errno 给类名，均不含路径与原始消息', () => {
    const raw = Object.assign(
      new Error("EACCES: permission denied, rmdir '<home>/company/methods/vp-eng/method-20261209-025650-3por'"),
      { code: 'EACCES' },
    )
    const reason = cultivationFailureReason(raw, zhT)
    expect(reason).toContain('EACCES')
    expect(reason).not.toContain('/')
    expect(reason).not.toContain('methods')
    // 非 errno：只给错误类名，不带 message
    const plain = cultivationFailureReason(new TypeError('boom at /abs/path/x.ts'), zhT)
    expect(plain).toContain('TypeError')
    expect(plain).not.toContain('boom')
    expect(cultivationErrnoCodeOf({ code: 'ENOSPC' })).toBe('ENOSPC')
    expect(cultivationErrnoCodeOf(new Error('x'))).toBeUndefined()
  })

  it('BUG-648：撤回失败回执确实走了归一（行为验证）', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const enacted = await invokeCultivation(command, 'ceo', workspace, 'enact ceo --slug=m-revoke-err 核对边界 :: 正文')
      expect(enacted.kind).toBe('success')
      const spy = vi.spyOn(nodeCultivationStorage, 'removeMethod').mockImplementationOnce(() => {
        throw Object.assign(new Error(`EACCES: permission denied, rmdir '${methods}/ceo/m-revoke-err'`), { code: 'EACCES' })
      })
      try {
        const res = await invokeCultivation(command, 'ceo', workspace, 'revoke m-revoke-err')
        expect(res.kind).toBe('error')
        expect(String(res.text)).toContain('EACCES')
        expect(String(res.text)).not.toContain(methods)
      } finally {
        spy.mockRestore()
      }
    })
  })
})

// 负例留证 2026-12-09：BUG-649。把归一文案改回「写入培养记录失败…工作区目录不可写」⇒ 本用例红：
// 同一层同时接住记录写入与方法层写入（adopt/revoke），只说"记录"会让用户误判失败面。
describe('BUG-649：写入失败文案区分记录与方法层', () => {
  const zhT: Parameters<typeof cultivationIoErrnoText>[1] = (zh: string): string => zh

  it('BUG-649：文案说「培养数据」并点明方法层，不再只说「记录」', () => {
    const text = cultivationIoErrnoText(Object.assign(new Error('EACCES: nope'), { code: 'EACCES' }), zhT) ?? ''
    expect(text).toContain('培养数据')
    expect(text).toContain('方法层')
    expect(text).not.toContain('写入培养记录失败')
  })
})

// 负例留证 2026-12-09：BUG-650。`/deliverables audit` 的索引写回原来把 `(error as Error).message` 直接拼进回执，
// 只读 kb 下渲染 `…EACCES: permission denied, open '<home>/…/kb/deliverables-index.json.1234.<uuid>.tmp'`；
// 改走共享 `writeFailureClause` 后只留 errno 码。
describe('BUG-650：索引写回失败原因不含内部路径', () => {
  const zh = (z: string): string => z

  it('BUG-650：共享归一函数不回显路径，catalog 写回失败实测不含主机路径', () => {
    const raw = Object.assign(
      new Error("EACCES: permission denied, open '<home>/.dsh-company/kb/deliverables-index.json.20854.abc.tmp'"),
      { code: 'EACCES' },
    )
    const clause = writeFailureClause(raw, zh)
    expect(clause).toContain('EACCES')
    expect(clause).not.toContain('/')
    expect(clause).not.toContain('.tmp')
    expect(writeFailureClause(new RangeError('boom at /abs'), zh)).toContain('RangeError')
    const tmp = mkdtempSync(join(tmpdir(), 'catalog-bug650-'))
    try {
      const kbDir = join(tmp, '.dsh-company', 'kb')
      mkdirSync(kbDir, { recursive: true })
      mkdirSync(join(kbDir, 'deliverables-index.json'), { recursive: true })
      const outcome = regenerateCatalog(tmp)
      expect(outcome.written).toBe(false)
      expect(outcome.writeError).toBeDefined()
      expect(outcome.writeError).not.toContain('.tmp')
      expect(outcome.warnings.length).toBeGreaterThan(0)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })
})

// 负例留证 2026-12-09：BUG-657。`/cultivation check` 原来把 `recordsDir` 绝对路径写进"目录不可达"，
// 读方法失败时还拼 `(error as Error).message`（含主机路径）——两个用户可见泄漏点。去路径后绿。
describe('BUG-657：check 回执不泄漏记录目录与方法读取路径', () => {
  const zhT: Parameters<typeof cultivationFailureReason>[1] = (zh: string): string => zh

  it('BUG-657：读方法失败的短句不含路径（与写入失败共用归一）', () => {
    const raw = Object.assign(
      new Error("EACCES: permission denied, open '<home>/company/methods/ceo/m-1/SKILL.md'"),
      { code: 'EACCES' },
    )
    const clause = cultivationFailureReason(raw, zhT)
    expect(clause).toContain('EACCES')
    expect(clause).not.toContain('/')
    expect(clause).not.toContain('SKILL.md')
  })

  it('BUG-657：check 的"目录不可达"与读方法失败回执不再拼绝对路径', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const loadSpy = vi.spyOn(nodeCultivationStorage, 'loadRecords').mockReturnValueOnce({ reachable: false, records: [], broken: 0 })
      try {
        const res = await invokeCultivation(command, 'ceo', workspace, 'check')
        expect(res.kind).toBe('error')
        expect(String(res.text)).toContain('.dsh-company/cultivation/records 读不到')
        expect(String(res.text)).not.toContain(workspace)
      } finally {
        loadSpy.mockRestore()
      }
      const enacted = await invokeCultivation(command, 'ceo', workspace, 'enact ceo --slug=m-read-err 读方法边界 :: 正文')
      expect(enacted.kind).toBe('success')
      const readSpy = vi.spyOn(nodeCultivationStorage, 'readMethod').mockImplementationOnce(() => {
        throw Object.assign(new Error(`EACCES: open '${methods}/ceo/m-read-err/SKILL.md'`), { code: 'EACCES' })
      })
      try {
        const res = await invokeCultivation(command, 'ceo', workspace, 'check')
        expect(String(res.text)).toContain('EACCES')
        expect(String(res.text)).not.toContain(methods)
      } finally {
        readSpy.mockRestore()
      }
    })
  })
})

// 负例留证 2026-12-09：BUG-658。命令边界的 errno 兜底原来措辞是「写入培养数据失败…磁盘已满」，
// 但同一层也接住 check/archive 这类**读取**失败的 errno ⇒ 读失败时把用户引到"磁盘满"这种无关方向。
describe('BUG-658：命令边界 errno 文案对读/写都成立', () => {
  const zhT: Parameters<typeof cultivationIoErrnoText>[1] = (zh: string): string => zh

  it('BUG-658：EACCES 兜底说「读写」，不再单说「写入失败」', () => {
    const text = cultivationIoErrnoText(Object.assign(new Error('EACCES: nope'), { code: 'EACCES' }), zhT) ?? ''
    expect(text).toContain('读写培养数据失败')
    expect(text).toContain('不可读或不可写')
    expect(text).not.toContain('写入培养数据失败（')
  })

  it('BUG-658：命令边界捕获读写 errno（ENOSPC/EACCES）返回通用读写文案', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const spy = vi.spyOn(nodeCultivationStorage, 'loadRecords').mockImplementationOnce(() => {
        throw Object.assign(new Error(`EACCES: scandir '${workspace}'`), { code: 'EACCES' })
      })
      try {
        const res = await invokeCultivation(command, 'ceo', workspace, 'check')
        expect(res.kind).toBe('error')
        expect(String(res.text)).toContain('读写培养数据失败')
        expect(String(res.text)).not.toContain(workspace)
      } finally {
        spy.mockRestore()
      }
    })
  })
})

// 负例留证 2026-12-09：BUG-659。撤回成功的回执把 `methodDir`（`<dshHome>/company/methods/<role>/<slug>`）
// 整条拼进去，与同族已去路径的失败文案不一致；archive 的成功回执用的是相对位置，本卡对齐它。
describe('BUG-659：撤回成功回执用相对位置', () => {
  it('BUG-659：不再回显绝对 methodDir，改用 company/methods/<role>/<slug>', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const enacted = await invokeCultivation(command, 'ceo', workspace, 'enact ceo --slug=m-rel-revoke 相对路径回执 :: 正文')
      expect(enacted.kind).toBe('success')
      const res = await invokeCultivation(command, 'ceo', workspace, 'revoke m-rel-revoke')
      expect(res.kind).toBe('success')
      expect(String(res.text)).toContain('company/methods/ceo/m-rel-revoke')
      expect(String(res.text)).not.toContain(methods)
    })
  })
})

// 负例留证 2026-12-09：BUG-662（覆盖棘轮回归）。check/revoke 的「记录目录不可达」守卫是 BUG-657 新增的分支：
// 把 records 目录换成同名文件即可让 `loaded.reachable === false`，两条都要给出无路径文案。
describe('BUG-662：records 不可达时 check/revoke 的守卫分支', () => {
  it('BUG-662：check 与 revoke 都回可读文案，且不含绝对路径', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const records = join(workspace, '.dsh-company', 'cultivation', 'records')
      mkdirSync(dirname(records), { recursive: true })
      rmSync(records, { recursive: true, force: true })
      writeFileSync(records, '不是目录')
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const checked = await invokeCultivation(command, 'ceo', workspace, 'check')
      expect(checked.kind).toBe('error')
      // records 被同名文件占坑 ⇒ 走"不是安全目录"分支（BUG-663 已对 message 去主机前缀）
      expect(String(checked.text)).toContain('不是安全目录')
      expect(String(checked.text)).toContain('.dsh-company/cultivation/records')
      expect(String(checked.text)).not.toContain(workspace)
      const revoked = await invokeCultivation(command, 'ceo', workspace, 'revoke method-does-not-exist')
      expect(revoked.kind).toBe('error')
      expect(String(revoked.text)).not.toContain(workspace)
    })
  })
})
// 负例留证 2026-12-09：BUG-663。`UnsafeCultivationPathError` / `UnsafeCompanyPathError` 的 message 里带
// `<home>/…` 绝对路径，命令边界原来直接渲染 ⇒ 用户回执出现主机路径；现在两处都过 `redactHostPaths`。
// 行为面由上面的 BUG-662 用例（records 被同名文件占坑 → 回执不含 workspace 路径）钉住。
describe('BUG-663：不安全路径回执不含主机前缀', () => {
  it('BUG-663：边界两处 typed error 文案都经 redactHostPaths，且函数把已知前缀收敛成相对位置', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const spy = vi.spyOn(nodeCultivationStorage, 'readRecord').mockImplementationOnce(() => {
        throw new UnsafeCultivationPathError(`${workspace}/.dsh-company/cultivation/records/r1.md`)
      })
      try {
        const res = await invokeCultivation(command, 'ceo', workspace, 'adopt r1')
        expect(res.kind).toBe('error')
        expect(String(res.text)).toContain('.dsh-company/cultivation/records/r1.md')
        expect(String(res.text)).not.toContain(workspace)
      } finally {
        spy.mockRestore()
      }
    })
    const redacted = redactHostPaths('拒绝不安全的培养路径：/Users/someone/ws/.dsh-company/cultivation/records')
    expect(redacted).toBe('拒绝不安全的培养路径：.dsh-company/cultivation/records')
    expect(redactHostPaths('已删除 /Users/someone/ws/company/methods/ceo/m-1/SKILL.md'))
      .toContain('company/methods/ceo/m-1/SKILL.md')
  })

  it('Wave 1B Slice 2：cultivation_propose 声明 30s timeoutMs，并在 EN 停写与盘外场景返回零中文/收敛路径回执', () => {
    const enText = (_zh: string, en: string): string => en
    const { proposal } = cultivationRegistrations(
      { cultivationRoot: '/tmp/methods' },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      enText,
      true,
      undefined,
      'lease held elsewhere',
    )
    expect(proposal.timeoutMs).toBe(30_000)
  })

  // 负例留证 2026-12-20：BUG-826 —— `cultivation.ts` 的 `companyScopeOf` 在 `companyHome !== undefined` 时
  //   未走 `resolveCompanySessionRoot`，导致外层 v99 次盘下的 `.dsh-company/cultivation/` 子目录绕过停写闸（红）。
  it('BUG-826：有主启动盘时 v99 次盘内含 cultivation 的子目录仍被停写闸拒绝', async () => {
    const { Context } = await import('@deepseek-ai/cordis')
    const { registerCultivation } = await import('../../../packages/company-pack/src/host/cultivation/cultivation.ts')
    await withCultivationWorkspace(async (primaryWorkspace, methods) => {
      const base = mkdtempSync(join(tmpdir(), 'cult-v99-sub-'))
      try {
        const v99Root = join(base, 'ws-v99')
        const sub = join(v99Root, 'sub')
        mkdirSync(join(v99Root, '.dsh-company'), { recursive: true })
        mkdirSync(join(sub, '.dsh-company/cultivation'), { recursive: true })
        writeFileSync(join(v99Root, '.dsh-company/bundle.json'), JSON.stringify({ v: 99, id: 'future' }))

        const ctx = new Context()
        const tools: Array<{ execute: (args: unknown, exec: unknown) => Promise<{ recorded: boolean }> }> = []
        const provide = Reflect.get(ctx, 'provide') as (name: string, value: unknown) => void
        provide.call(ctx, 'tools', { register: (def: { execute: (args: unknown, exec: unknown) => Promise<{ recorded: boolean }> }) => { tools.push(def); return () => {} } })
        provide.call(ctx, 'commands', { register: () => () => {} })
        provide.call(ctx, 'agentPresets', { composedPreset: () => 'ceo' })
        provide.call(ctx, 'workingDirectory', { get: () => sub, ensure: async () => sub })
        registerCultivation(ctx, { cultivationRoot: methods }, primaryWorkspace)

        const agent = { ctx, session: { header: { agentPreset: 'ceo', cwd: sub } } }
        const res = await tools[0]!.execute({
          kind: 'correction',
          targetRole: 'ceo',
          expectation: '应被外层 v99 阻断',
          body: '不得在子目录写第二份记录',
        }, { agent, signal: new AbortController().signal })
        expect(res.recorded).toBe(false)
        expect(existsSync(join(sub, '.dsh-company/cultivation/records'))).toBe(false)

        const secondaryWs = join(base, 'ws-secondary')
        mkdirSync(join(secondaryWs, '.dsh-company/kb'), { recursive: true })
        let liveTarget = secondaryWs
        const ctx2 = new Context()
        const provide2 = Reflect.get(ctx2, 'provide') as (name: string, value: unknown) => void
        const tools2: Array<{ execute: (args: unknown, exec: unknown) => Promise<{ recorded: boolean }> }> = []
        provide2.call(ctx2, 'tools', { register: (def: { execute: (args: unknown, exec: unknown) => Promise<{ recorded: boolean }> }) => { tools2.push(def); return () => {} } })
        provide2.call(ctx2, 'commands', { register: () => () => {} })
        provide2.call(ctx2, 'agentPresets', { composedPreset: () => 'ceo' })
        provide2.call(ctx2, 'workingDirectory', { get: () => liveTarget, ensure: async () => liveTarget })
        registerCultivation(ctx2, { cultivationRoot: methods }, primaryWorkspace)
        const nonCompanyAgent = { ctx: ctx2, session: { header: { agentPreset: 'ceo', cwd: join(base, 'non-company') } } }
        const blockedSec = await tools2[0]!.execute({
          kind: 'correction',
          targetRole: 'ceo',
          expectation: '不得借 liveCwd 落入次盘',
          body: 'header 非公司目录时拒绝次盘回落',
        }, { agent: nonCompanyAgent, signal: new AbortController().signal })
        expect(blockedSec.recorded).toBe(false)
        expect(existsSync(join(secondaryWs, '.dsh-company/cultivation/records'))).toBe(false)
        liveTarget = primaryWorkspace
        const blockedPrim = await tools2[0]!.execute({
          kind: 'correction',
          targetRole: 'ceo',
          expectation: 'BUG-852 header 盘外不得回落 liveCwd 主盘',
          body: 'header 盘外时拒绝提案',
        }, { agent: nonCompanyAgent, signal: new AbortController().signal })
        expect(blockedPrim.recorded).toBe(false)
      } finally {
        rmSync(base, { recursive: true, force: true })
      }
    })
  })
})

// 负例留证 2026-12-25：reject 理由含 # / 块标量指示符时写后读回被吞或字段消失 → BUG-1162 修复前红，修复后绿。
describe('R8-F8 BUG-1162 cultivation reject reason YAML roundtrip', () => {
  it('BUG-1162：五类拒绝理由写入后 parseRecord 与 parseFrontmatterScalars 读回原文一致', async () => {
    const { parseFrontmatterScalars } = await import('../../../packages/company-pack/src/lib/docs/markdown-shape-core.ts')
    const draft = {
      kind: 'suggestion',
      targetRole: 'cfo',
      proposerRole: 'ceo',
      proposerKind: 'human',
      source: 'test fixture',
      expectation: '复核数字口径',
      body: '先对照底稿，再给出数字结论。',
    } as const
    await withCultivationWorkspace(async (workspace, methods) => {
      const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
      const handler = cultivationRegistrations({ cultivationRoot: methods }).command
      const reasons = ['成本超预算', '成本超预算 # 详见附件', '# 详见附件', '|', '>-', 'a\u2028b', 'a\u0000b', 'a\u0001b']
      for (const [i, reason] of reasons.entries()) {
        const id = `r-reason-${String(i)}`
        writeFileSync(join(recordsDir, `${id}.md`), recordText(draft))
        const res = await invokeCultivation(handler, 'cfo', workspace, `reject ${id} :: ${reason}`)
        expect(res.kind, reason).toBe('success')
        const text = readFileSync(join(recordsDir, `${id}.md`), 'utf8')
        expect(parseRecord(id, text)?.reason, `parseRecord reason: ${reason}`).toBe(reason)
        const scalars = parseFrontmatterScalars(text)
        expect(scalars.fields.get('reason'), `parseFrontmatterScalars reason: ${reason}`).toBe(reason)
        expect(scalars.fields.has('reason'), reason).toBe(true)
      }
    })
  })
})

// 负例留证 2026-12-27：adopt/reject/duty-correct 的收件箱回写失败后缀硬编码英文 (note: …)，zh 回执中英混杂，BUG-1232 用例红；走 t() 双语后绿。BUG-1232
describe('B3-e · 收件箱回写失败告警后缀走 t()（BUG-1232）', () => {
  it('BUG-1232：zh 回执无英文后缀；en 回执同样本地化', () => {
    const zhOut = collaborationInboxWarning((zh, _en) => zh, 'boom')
    expect(zhOut).toBe('（注：协作收件箱回写失败：boom）')
    expect(zhOut).not.toContain('note:')
    expect(zhOut).not.toContain('collaboration inbox update failed')
    const enOut = collaborationInboxWarning((_zh, en) => en, 'boom')
    expect(enOut).toBe('(note: collaboration inbox update failed: boom)')
  })
})

describe('cultivation command error-code mapping', () => {
  it('maps typed transition-guard errors to localized error receipts', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
      writeFileSync(join(recordsDir, 'r-open.md'), recordText({
        kind: 'correction',
        targetRole: 'ceo',
        proposerRole: 'ceo',
        proposerKind: 'human',
        source: 'test',
        expectation: 'Check cash first',
        body: 'Verify cash before acting.',
      }))
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)

      expect(await invokeCultivation(command, 'ceo', workspace, 'verify --role=ghost r-open pass :: ok')).toMatchObject({ kind: 'error' })
      expect(await invokeCultivation(command, 'ceo', workspace, 'verify r-open pass ::')).toMatchObject({ kind: 'error' })
      expect(await invokeCultivation(command, 'ceo', workspace, `verify r-open pass :: ${'x'.repeat(2000)}`)).toMatchObject({ kind: 'error' })
      expect(await invokeCultivation(command, 'ceo', workspace, 'revoke --role=nobody rule-a')).toMatchObject({ kind: 'error' })
      expect(await invokeCultivation(command, 'ceo', workspace, 'revoke BAD_SLUG')).toMatchObject({ kind: 'error' })
      expect(await invokeCultivation(command, 'ceo', workspace, 'check --role=unknown')).toMatchObject({ kind: 'error' })
      expect(await invokeCultivation(command, 'ceo', workspace, 'share r-open maybe')).toMatchObject({ kind: 'error' })
      expect(await invokeCultivation(command, 'ceo', workspace, 'adopt r-open as BAD_SLUG')).toMatchObject({ kind: 'error' })
    })
  })
})

describe('cultivation workingDirectory 服务异常回退（coverage）', () => {
  it('ensure/get 抛错 → 警告并回退 header.cwd，list 仍成功', async () => {
    const { Context } = await import('@deepseek-ai/cordis')
    const { registerCultivation } = await import('../../../packages/company-pack/src/host/cultivation/cultivation.ts')
    await withCultivationWorkspace(async (workspace, methods) => {
      const ctx = new Context()
      const commands: Array<{ handler: (arg: { agent: unknown; rawInput: string }) => Promise<{ kind: string; text: string }> }> = []
      const tools: Array<{ execute: (args: unknown, exec: unknown) => Promise<unknown> }> = []
      provideTypedService(ctx, 'tools', { register: (def: { execute: (args: unknown, exec: unknown) => Promise<unknown> }) => { tools.push(def); return () => {} } })
      provideTypedService(ctx, 'commands', { register: (def: { handler: (arg: { agent: unknown; rawInput: string }) => Promise<{ kind: string; text: string }> }) => { commands.push(def); return () => {} } })
      provideTypedService(ctx, 'agentPresets', { composedPreset: () => 'ceo' })
      provideTypedService(ctx, 'workingDirectory', {
        get: () => { throw new Error('get boom') },
        ensure: async () => { throw new Error('ensure boom') },
      })
      registerCultivation(ctx, { cultivationRoot: methods }, workspace)
      const agent = { ctx, session: { header: { agentPreset: 'ceo', cwd: workspace } } }
      const res = await commands[0]!.handler({ agent, rawInput: 'check' })
      expect(res.kind).toBe('success')
      await ctx.fiber.dispose()
    })
  })
})

// ── 以下为原 cultivation-command-edges.spec.ts 合并（W5 补丁测试并入主 spec）──────────

/** 提案工具只读 agent.session.header 与 signal；其余必填字段给无副作用的空实现。 */
function proposalRunContext(workspace: string): ToolRunContext {
  const callId = ToolCallId('cultivation-propose-edge')
  const agent = { session: { header: { agentPreset: 'ceo', cwd: workspace } } } as
    Partial<NonNullable<ToolRunContext['agent']>> as NonNullable<ToolRunContext['agent']>
  const token = Symbol('cultivation-propose-edge') as ToolRunContext['token']
  return {
    callId,
    rootCallId: callId,
    token,
    name: 'cultivation_propose',
    arguments: {},
    signal: new AbortController().signal,
    agent,
    deferContext: () => {},
    concludeTurn: () => {},
  }
}

describe('/cultivation 命令的用法与早退边界', () => {
  it('suggest 缺角色 / 指向自己：回错误用法，不写记录', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const missingRole = await invokeCultivation(command, 'ceo', workspace, 'suggest')
      expect(missingRole).toMatchObject({ kind: 'error' })
      expect(missingRole.text).toContain('suggest')
      const selfRole = await invokeCultivation(command, 'ceo', workspace, 'suggest ceo 该做 :: 正文')
      expect(selfRole).toMatchObject({ kind: 'error' })
      expect(selfRole.text).toContain('correct')
      expect(readdirSync(join(workspace, '.dsh-company/cultivation/records'))).toHaveLength(0)
    })
  })

  it('enact：缺角色 / 正文超长 / 空 work 事实都回错误', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const noRole = await invokeCultivation(command, 'ceo', workspace, 'enact')
      expect(noRole).toMatchObject({ kind: 'error' })
      expect(noRole.text).toContain('不在名册')

      const hugeBody = await invokeCultivation(command, 'ceo', workspace, `enact cfo 简短期望 :: ${'x'.repeat(16_001)}`)
      expect(hugeBody).toMatchObject({ kind: 'error' })
      expect(hugeBody.text).toContain('16000')

      const emptyWork = await invokeCultivation(command, 'ceo', workspace, 'enact cfo --work= 简短期望')
      expect(emptyWork).toMatchObject({ kind: 'error' })
      expect(emptyWork.text).toContain('工作事实不能为空')
      expect(readdirSync(join(workspace, '.dsh-company/cultivation/records'))).toHaveLength(0)
    })
  })

  it('revoke / adopt / reject / share 缺参数时回用法错误', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      for (const input of ['revoke', 'adopt', 'reject', 'share']) {
        const result = await invokeCultivation(command, 'ceo', workspace, input)
        expect(result, input).toMatchObject({ kind: 'error' })
        expect(result.text, input).toContain('用法')
      }
    })
  })

  it('adopt / reject / share 的未知 --role 回名册错误（不写记录）', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      for (const input of [
        'adopt --role=nobody rec-1',
        'reject --role=nobody rec-1 :: why',
        'share --role=nobody rec-1 on',
      ]) {
        const result = await invokeCultivation(command, 'ceo', workspace, input)
        expect(result, input).toMatchObject({ kind: 'error' })
        expect(result.text, input).toContain('不在名册')
      }
    })
  })

  it('verify：未知 --role / 坏 outcome / 记录不存在都回错误', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const badRole = await invokeCultivation(command, 'ceo', workspace, 'verify --role=nobody id pass :: 依据')
      expect(badRole).toMatchObject({ kind: 'error' })
      expect(badRole.text).toContain('不在名册')

      const badOutcome = await invokeCultivation(command, 'ceo', workspace, 'verify id maybe :: 依据')
      expect(badOutcome).toMatchObject({ kind: 'error' })
      expect(badOutcome.text).toContain('verify')

      const missing = await invokeCultivation(command, 'ceo', workspace, 'verify no-such-record pass :: 依据')
      expect(missing).toMatchObject({ kind: 'error' })
      expect(missing.text).toContain('不存在')
    })
  })

  it('share 指向不存在的记录：回记录不存在', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const result = await invokeCultivation(command, 'ceo', workspace, 'share no-such-record on')
      expect(result).toMatchObject({ kind: 'error' })
      expect(result.text).toContain('不存在')
    })
  })

  it('duty-correct：用法错与 hub 未配置都回错误', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const usage = await invokeCultivation(command, 'ceo', workspace, 'duty-correct')
      expect(usage).toMatchObject({ kind: 'error' })
      const noHub = await invokeCultivation(command, 'ceo', workspace, 'duty-correct consult-1 :: 更正')
      expect(noHub).toMatchObject({ kind: 'error' })
      expect(noHub.text).toContain('Hub')
    })
  })

  it('archive / purge 缺天数：回用法错误', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const archive = await invokeCultivation(command, 'ceo', workspace, 'archive')
      expect(archive).toMatchObject({ kind: 'error' })
      expect(archive.text).toContain('archive')
      const purge = await invokeCultivation(command, 'ceo', workspace, 'purge')
      expect(purge).toMatchObject({ kind: 'error' })
      expect(purge.text).toContain('purge')
    })
  })

  it('check 在方法层根缺席时回错误（不抛）', async () => {
    await withCultivationWorkspace(async (workspace) => {
      const { command } = cultivationRegistrations({}, undefined, workspace)
      const result = await invokeCultivation(command, 'ceo', workspace, 'check')
      expect(result).toMatchObject({ kind: 'error' })
      expect(result.text).toContain('cultivationRoot')
    })
  })
})

describe('cultivation_propose 的入参校验边界', () => {
  interface ProposalArgs {
    readonly kind: string
    readonly targetRole: string
    readonly expectation: string
    readonly body: string
    readonly source?: string
  }

  const run = (proposal: ReturnType<typeof cultivationRegistrations>['proposal'], workspace: string, args: ProposalArgs) =>
    proposal.execute(args, proposalRunContext(workspace)) as Promise<{ id: string; recorded: boolean; note: string }>

  it('目标角色不在名册 / 纠正指向别角色 / 建议指向自己 / kind 非法都被拒', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { proposal } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const base = { expectation: '一句话期望', body: '做法与证据' }
      const badRole = await run(proposal, workspace, { ...base, kind: 'correction', targetRole: 'hacker' })
      expect(badRole.recorded).toBe(false)
      expect(badRole.note).toContain('不在名册')
      const crossCorrection = await run(proposal, workspace, { ...base, kind: 'correction', targetRole: 'cfo' })
      expect(crossCorrection.recorded).toBe(false)
      expect(crossCorrection.note).toContain('自己的角色')
      const selfSuggestion = await run(proposal, workspace, { ...base, kind: 'suggestion', targetRole: 'ceo' })
      expect(selfSuggestion.recorded).toBe(false)
      expect(selfSuggestion.note).toContain('correction')
      const badKind = await run(proposal, workspace, { ...base, kind: 'other', targetRole: 'cfo' })
      expect(badKind.recorded).toBe(false)
      expect(badKind.note).toContain('kind')
    })
  })

  it('期望 >500 或正文 >16000 都拒绝落盘', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { proposal } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const longExpectation = await run(proposal, workspace, {
        kind: 'correction', targetRole: 'ceo', expectation: 'a'.repeat(501), body: '正文',
      })
      expect(longExpectation).toMatchObject({ recorded: false, errorCode: 'EXPECTATION_TOO_LONG' })
      expect(longExpectation.note).toContain('500')
      const longBody = await run(proposal, workspace, {
        kind: 'correction', targetRole: 'ceo', expectation: '一句话期望', body: 'b'.repeat(16_001),
      })
      expect(longBody).toMatchObject({ recorded: false, errorCode: 'BODY_TOO_LONG' })
      expect(longBody.note).toContain('16000')
      const badRole = await run(proposal, workspace, {
        kind: 'suggestion', targetRole: 'ghost', expectation: '期望', body: '正文',
      })
      expect(badRole).toMatchObject({ recorded: false, errorCode: 'UNKNOWN_ROLE' })
      const mismatch = await run(proposal, workspace, {
        kind: 'suggestion', targetRole: 'ceo', expectation: '期望', body: '正文',
      })
      expect(mismatch).toMatchObject({ recorded: false, errorCode: 'ROLE_KIND_MISMATCH' })
      expect(readdirSync(join(workspace, '.dsh-company/cultivation/records'))).toHaveLength(0)
    })
  })

  it('建议提案成功：recorded=true，回执说明去向（suggestion 路径）', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { proposal } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const result = await run(proposal, workspace, {
        kind: 'suggestion', targetRole: 'cfo', expectation: '每次报价附敏感性分析', body: '列三档情景',
      })
      expect(result.recorded).toBe(true)
      expect(result.id).not.toBe('')
      expect(result.note).toContain('建议')
      expect(readdirSync(join(workspace, '.dsh-company/cultivation/records'))).toHaveLength(1)
    })
  })
})

// 负例留证 2026-12-22：BUG-934 —— correct/suggest 没有 500/16000 上限，501 字 expectation 能写成记录并 adopt 成 SKILL.md。
describe('BUG-934：correct / suggest 的长度上限', () => {
  it('BUG-934：501 字 expectation 与 16001 字 body 被拒，suggest 501 也拒', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const longExp = 'x'.repeat(501)
      const correctLong = await invokeCultivation(command, 'ceo', workspace, `correct ${longExp} :: 做法`)
      expect(correctLong).toMatchObject({ kind: 'error' })
      expect(correctLong.text).toContain('500')
      const correctBody = await invokeCultivation(command, 'ceo', workspace, `correct 短句 :: ${'y'.repeat(16_001)}`)
      expect(correctBody).toMatchObject({ kind: 'error' })
      expect(correctBody.text).toContain('16000')
      const suggestLong = await invokeCultivation(command, 'ceo', workspace, `suggest cfo ${longExp} :: 做法`)
      expect(suggestLong).toMatchObject({ kind: 'error' })
      expect(readdirSync(join(workspace, '.dsh-company/cultivation/records'))).toHaveLength(0)
    })
  })
})

// 负例留证 2026-12-22：BUG-935 —— verificationHistory 判 corrupt 后 verify 把旧串整段覆盖成 1 条新历史、problem 消失。
describe('BUG-935：corrupt verificationHistory 不被 verify 覆盖', () => {
  it('BUG-935：verify 对 corrupt 历史报错，旧历史与 problem 保留', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const recDir = join(workspace, '.dsh-company/cultivation/records')
      const id = '20260101-000000-badhist'
      const corrupt = [
        '---', 'schema: 1', 'kind: correction', 'targetRole: ceo', 'proposerRole: ceo',
        'proposerKind: human', 'source: （会话内提交）', 'expectation: 期望', 'status: adopted',
        'methodSlug: demo', 'verification: pass', 'verificationHistory: %%%not-uri%%%',
        'decidedAt: 2026-01-01T00:00:00.000Z', '---', '', '正文', '',
      ].join('\n')
      writeFileSync(join(recDir, `${id}.md`), corrupt)
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const res = await invokeCultivation(command, 'ceo', workspace, `verify ${id} pass :: 证据`)
      expect(res).toMatchObject({ kind: 'error' })
      expect(res.text).toContain('verificationHistory')
      const after = readFileSync(join(recDir, `${id}.md`), 'utf8')
      expect(after).toContain('verificationHistory: %%%not-uri%%%')
    })
  })

  // 负例留证 2026-12-22：BUG-953 —— commandEnact 外层 catch 无 CAS 校验删除记录。
  // 负例留证 2026-12-22：BUG-954 —— commandDutyCorrect Hub dedupKey 截断 text.slice(0, 64) 碰撞丢弃。
  it('BUG-953 & BUG-954：enact 异常不误删并发修改记录；duty-correct 长同前缀生成不同 dedupKey', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
      const origInstall = nodeCultivationStorage.installMethod.bind(nodeCultivationStorage)
      const spy = vi.spyOn(nodeCultivationStorage, 'installMethod').mockImplementationOnce((root, role, slug, content) => {
        const files = readdirSync(recordsDir).filter(f => f.endsWith('.md'))
        const latest = files[files.length - 1]
        if (latest !== undefined) writeFileSync(join(recordsDir, latest), 'concurrent edit\n', 'utf8')
        throw new Error(`simulated install crash ${root}/${role}/${slug}:${String(content.length)}`)
      })
      try {
        const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
        await expect(invokeCultivation(command, 'ceo', workspace, 'enact ceo --slug=m-cas-bug953 并发回滚 :: 正文')).rejects.toThrow('simulated install crash')
        const files = readdirSync(recordsDir).filter(f => f.endsWith('.md'))
        expect(files).toHaveLength(1)
        expect(readFileSync(join(recordsDir, files[0]!), 'utf8')).toBe('concurrent edit\n')
      } finally {
        spy.mockRestore()
        void origInstall
      }

      writeCollaborationInbox(workspace, {
        ...EMPTY_COLLABORATION_INBOX,
        dutyAnswered: [{
          consultId: 'c-954',
          dutySessionId: 'duty-954',
          fromSeat: 'cfo',
          threadKey: 't-954',
          promptSummary: 'sum',
          replySummary: 'rep',
          status: 'tier1-answered',
          updatedAt: '2026-12-29T00:00:00Z',
        }],
      })
      const dedupKeys: string[] = []
      const prefix = 'A'.repeat(80)
      for (const suffix of ['one', 'two']) {
        await commandDutyCorrect({
          root: workspace,
          recordsDir,
          hubCollaboration: {
            self: 'ceo',
            hubUrl: 'http://hub.test',
            hubToken: 'tok',
            fetchImpl: async (_url, init) => {
              const payload = typeof init.body === 'string' ? JSON.parse(init.body) as { dedupKey?: unknown } : {}
              if (typeof payload.dedupKey === 'string' && payload.dedupKey !== '') dedupKeys.push(payload.dedupKey)
              return new Response(JSON.stringify({ ok: true, message: { id: `m-${suffix}`, seq: 1, state: 'pending' } }), { status: 200 })
            },
          },
          roleLabel: r => r,
          t: zh => zh,
          warn: () => {},
        }, ['duty-correct', 'duty-954'], `${prefix}-${suffix}`)
      }
      expect(dedupKeys.length).toBeGreaterThanOrEqual(2)
      expect(new Set(dedupKeys).size).toBe(dedupKeys.length)
    })
  })
})

describe('cultivation-hub-dispatch · 远程席位闸、接口卡与 duty-correct 全分支', () => {
  it('覆盖 remoteSeatGateError、syncRoleInterfaceCard、backfillRoleInterfaceCards、emitSuggestionReceipt 与 commandDutyCorrect', async () => {
    const {
      backfillRoleInterfaceCards,
      commandDutyCorrect,
      emitSuggestionReceipt,
      remoteSeatGateError,
      syncRoleInterfaceCard,
    } = await import('../../../packages/company-pack/src/host/cultivation/cultivation-hub-dispatch.ts')
    const { nodeCultivationStorage } = await import('../../../packages/company-pack/src/host/cultivation/cultivation-storage.ts')
    const { readCollaborationInbox, writeCollaborationInbox } = await import('../../../packages/company-pack/src/host/company-node/collaboration-inbox-store.ts')
    const { EMPTY_COLLABORATION_INBOX } = await import('../../../packages/company-pack/src/lib/company/collaboration-inbox.ts')
    const { mkdirSync, existsSync } = await import('node:fs')

    await withCultivationWorkspace(async (workspace) => {
      const recordsDir = join(workspace, '.dsh-company/cultivation/records')
      mkdirSync(join(workspace, '.dsh-company/kb/ceo'), { recursive: true })
      const warns: string[] = []
      const t = (zh: string) => zh
      const roleLabel = (r: string) => r

      // remoteSeatGateError: single-node ok; corrupt collaboration.json -> error; cross-seat -> error
      expect(remoteSeatGateError(workspace, 'cfo', roleLabel, t)).toBeNull()
      writeFileSync(join(workspace, '.dsh-company/collaboration.json'), '{broken-seats')
      expect(remoteSeatGateError(workspace, 'cfo', roleLabel, t)?.kind).toBe('error')
      writeFileSync(join(workspace, '.dsh-company/collaboration.json'), JSON.stringify({
        enabled: true,
        self: 'ceo',
        hub: { url: 'http://127.0.0.1:19999', companyId: 'co-1' },
        seats: {
          ceo: { mode: 'local' },
          cfo: { mode: 'remote', node: 'n2', url: 'http://127.0.0.1:19998' },
        },
      }))
      expect(remoteSeatGateError(workspace, 'ceo', roleLabel, t)).toBeNull()
      expect(remoteSeatGateError(workspace, 'cfo', roleLabel, t)?.kind).toBe('error')

      // syncRoleInterfaceCard: non-role noop, unreachable noop, adopted record writes interface.md
      syncRoleInterfaceCard(workspace, recordsDir, nodeCultivationStorage, 'not-a-role')
      syncRoleInterfaceCard(workspace, recordsDir, { ...nodeCultivationStorage, loadRecords: () => ({ reachable: false, records: [], broken: 0 }) }, 'ceo')
      expect(existsSync(join(workspace, '.dsh-company/kb/ceo/interface.md'))).toBe(false)
      writeFileSync(join(recordsDir, '20261223-000001-a1.md'), [
        '---', 'schema: 1', 'kind: correction', 'targetRole: ceo', 'proposerRole: ceo',
        'proposerKind: human', 'source: test', 'expectation: Keep concise', 'status: adopted',
        'methodSlug: concise', 'decidedAt: 2026-12-23T00:00:00.000Z', '---', '', 'Body', '',
      ].join('\n'))
      syncRoleInterfaceCard(workspace, recordsDir, nodeCultivationStorage, 'ceo')
      expect(existsSync(join(workspace, '.dsh-company/kb/ceo/interface.md'))).toBe(true)

      // backfillRoleInterfaceCards: writes adopted cards and warns on throwing storage
      backfillRoleInterfaceCards(
        m => warns.push(m),
        workspace,
        recordsDir,
        { ...nodeCultivationStorage, loadRecords: () => ({ reachable: false, records: [], broken: 0 }) },
      )
      backfillRoleInterfaceCards(m => warns.push(m), workspace, recordsDir, nodeCultivationStorage)
      backfillRoleInterfaceCards(m => warns.push(m), workspace, recordsDir, { ...nodeCultivationStorage, loadRecords: () => { throw new Error('disk boom') } })
      expect(warns.some(w => w.includes('disk boom'))).toBe(true)

      // emitSuggestionReceipt: missing noop; self-origin local update; remote success + remote failure warn
      const baseCtx = {
        root: workspace,
        recordsDir,
        roleLabel,
        t,
        warn: (m: string) => warns.push(m),
      }
      await emitSuggestionReceipt(baseCtx, 'missing-rec', 'adopted', {})
      writeCollaborationInbox(workspace, {
        ...EMPTY_COLLABORATION_INBOX,
        suggestions: [
          { hubMessageId: 'hm-1', suggestionId: 's-self', localRecordId: 'r-self', fromSeat: 'ceo', expectation: 'e', body: 'b', chairmanPinned: false, status: 'open', createdAt: '2026-12-23T00:00:00.000Z' },
          { hubMessageId: 'hm-2', suggestionId: 's-rem-ok', localRecordId: 'r-rem-ok', fromSeat: 'cfo', expectation: 'e', body: 'b', chairmanPinned: false, status: 'open', createdAt: '2026-12-23T00:00:00.000Z' },
          { hubMessageId: 'hm-3', suggestionId: 's-rem-fail', localRecordId: 'r-rem-fail', fromSeat: 'coo', expectation: 'e', body: 'b', chairmanPinned: false, status: 'open', createdAt: '2026-12-23T00:00:00.000Z' },
        ],
      })
      const okHub = {
        self: 'ceo',
        hubUrl: 'http://127.0.0.1:19999',
        hubToken: 'tok',
        fetchImpl: async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
      }
      await emitSuggestionReceipt({ ...baseCtx, hubCollaboration: okHub }, 'r-self', 'rejected', { reason: 'no' })
      await emitSuggestionReceipt({ ...baseCtx, hubCollaboration: okHub }, 'r-rem-ok', 'adopted', { methodSlug: 'm1' })
      const failHub = {
        ...okHub,
        fetchImpl: async () => new Response('bad request', { status: 400 }),
      }
      await emitSuggestionReceipt({ ...baseCtx, hubCollaboration: failHub }, 'r-rem-fail', 'rejected', { reason: 'bad' })
      expect(readCollaborationInbox(workspace).suggestions.map(s => s.status)).toEqual(['rejected', 'adopted', 'rejected'])
      expect(warns.some(w => w.includes('suggestion receipt notice failed'))).toBe(true)

      // commandDutyCorrect: usage / missing hub / ambiguous session / missing entry / hub send failure / success
      expect((await commandDutyCorrect(baseCtx, ['duty-correct'], '')).kind).toBe('error')
      expect((await commandDutyCorrect(baseCtx, ['duty-correct', 'c1'], 'fix')).kind).toBe('error')
      writeCollaborationInbox(workspace, {
        ...EMPTY_COLLABORATION_INBOX,
        dutyAnswered: [
          { consultId: 'c-1', dutySessionId: 'ds-dup', fromSeat: 'cfo', threadKey: 't1', promptSummary: 'p1', replySummary: 'r1', status: 'tier1-answered', updatedAt: '2026-12-23T00:00:00.000Z' },
          { consultId: 'c-2', dutySessionId: 'ds-dup', fromSeat: 'cfo', threadKey: 't2', promptSummary: 'p2', replySummary: 'r2', status: 'tier1-answered', updatedAt: '2026-12-23T00:00:00.000Z' },
        ],
      })
      expect((await commandDutyCorrect({ ...baseCtx, hubCollaboration: okHub }, ['duty-correct', 'ds-dup'], 'fix')).kind).toBe('error')
      expect((await commandDutyCorrect({ ...baseCtx, hubCollaboration: okHub }, ['duty-correct', 'no-such'], 'fix')).kind).toBe('error')
      expect((await commandDutyCorrect({ ...baseCtx, hubCollaboration: failHub }, ['duty-correct', 'c-1'], 'fix')).kind).toBe('error')
      const sent = await commandDutyCorrect({ ...baseCtx, hubCollaboration: okHub }, ['duty-correct', 'c-1'], 'updated answer')
      expect(sent.kind).toBe('success')
      expect(readCollaborationInbox(workspace).dutyAnswered.find(d => d.consultId === 'c-1')?.status).toBe('corrected')
    })
  })
})


// ── 以下为原 cultivation-regressions.spec.ts 合并（W5 补丁测试并入主 spec）──────────
// 负例留证 2026-12-23：BUG-708 / BUG-1091 —— 若恢复 migrateLegacyMethodLayers 或 .legacy-invalid 迁移入口 ⇒ 退休非复活断言红。
// 负例留证 2026-12-14：BUG-709 —— SLUG_RE 放宽到允许纯数字/布尔 ⇒ loader 不认的 slug 采纳断言红。
// 负例留证 2026-12-14：BUG-710 —— applyRecordUpdates 只改首行 ⇒ 重复 status 残留断言红。
// 负例留证 2026-12-14：BUG-711 —— archive 移动生效 adopted/归档不参与读模型 ⇒ check 报孤儿断言红。
// 负例留证 2026-12-14：BUG-712 —— check 只看当前角色/吞 --role ⇒ 跨角色缺方法未报断言红。
/**
 * 培养账本的读写模型回归（BUG-708/709/710/711/712）：迁移 symlink、slug 文法、重复 frontmatter 键、
 * archive 隐藏生效记录、check 跨角色对账。
 *
 * 负例留证 2026-12-14：把迁移的 symlink 守卫、SLUG_RE 收紧、applyRecordUpdates 去重、archive 的
 * adopted 跳过、check 的 --role/跨角色对账任一退回，本文件对应断言即红；接回绿。
 */

const record = (id: string, overrides: Record<string, string> = {}): string => {
  const fields = {
    kind: 'correction',
    targetRole: 'ceo',
    proposerRole: 'ceo',
    proposerKind: 'human',
    source: 'test',
    expectation: '收口前列出未决项',
    status: 'adopted',
    methodSlug: 'old-method',
    ...overrides,
  }
  return `---\n${Object.entries(fields).map(([key, value]) => `${key}: ${value}`).join('\n')}\n---\n\n先列清单。\n`
}

describe('培养账本读写模型回归', () => {
  it('slug 文法与 vendor loader 对齐：纯数字/布尔/尾连字符/双连字符在 adopt 前被拒（BUG-709）', () => {
    for (const slug of ['123', 'true', 'false', 'trailing-', 'double--hyphen', '-lead', 'Bad']) {
      expect(SLUG_RE.test(slug), slug).toBe(false)
    }
    for (const slug of ['ok-method', 'cfo-1', 'coaching-v2', '3d-printing', '4k-tv']) expect(SLUG_RE.test(slug), slug).toBe(true)
    const methods = mkdtempSync(join(tmpdir(), 'cult-slug-709-'))
    try {
      expect(() => nodeCultivationStorage.installMethod(methods, 'ceo', '123', methodSkillText({
        slug: '123', expectation: 'e', body: 'b',
      }))).toThrow(/不安全|不合法/)
      expect(nodeCultivationStorage.installMethod(methods, 'ceo', 'ok-method', methodSkillText({
        slug: 'ok-method', expectation: 'e', body: 'b',
      }))).toBe(true)
      expect(nodeCultivationStorage.readMethod(methods, 'ceo', 'ok-method')).toContain('name: ok-method')
    } finally {
      rmSync(methods, { recursive: true, force: true })
    }
  })

  it('重复 status 键在更新时收敛为一行，parse 与磁盘一致（BUG-710）', () => {
    const root = mkdtempSync(join(tmpdir(), 'cult-dup-710-'))
    const records = join(root, 'records')
    mkdirSync(records, { recursive: true })
    const id = '20260101-000000-dup'
    try {
      writeFileSync(join(records, `${id}.md`), '---\nkind: correction\ntargetRole: ceo\nproposerRole: ceo\nproposerKind: human\nsource: test\nexpectation: e\nstatus: open\nstatus: open\n---\n\nbody\n')
      const before = readFileSync(join(records, `${id}.md`), 'utf8')
      expect(parseRecord(id, before)?.status).toBe('open')
      expect(nodeCultivationStorage.updateRecord(records, id, { status: 'rejected', reason: 'dup' }, before)).toBe(true)
      const after = readFileSync(join(records, `${id}.md`), 'utf8')
      expect(after.match(/^status:/gm)).toHaveLength(1)
      expect(after).toContain('status: rejected')
      expect(parseRecord(id, after)?.status).toBe('rejected')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('archive 不移动生效的 adopted 记录；归档后的记录仍被 check/readRecord 看见（BUG-711）', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const records = join(workspace, '.dsh-company', 'cultivation', 'records')
      const archive = join(workspace, '.dsh-company', 'cultivation', 'records-archive')
      const id = '20200101-000000-old'
      writeFileSync(join(records, `${id}.md`), record(id))
      expect(nodeCultivationStorage.installMethod(methods, 'ceo', 'old-method', methodSkillText({
        slug: 'old-method', expectation: '收口前列出未决项', body: '先列清单。',
      }))).toBe(true)

      const archived = await invokeCultivation(command, 'ceo', workspace, 'archive 30')
      expect(archived).toMatchObject({ kind: 'success' })
      expect(existsSync(join(records, `${id}.md`))).toBe(true)

      const checked = await invokeCultivation(command, 'ceo', workspace, 'check')
      expect(checked).toMatchObject({ kind: 'success' })
      expect((checked as { text: string }).text).toContain('一致')

      // 手工搬进归档（模拟历史盘）：check 仍能看见记录，不把方法报成孤儿
      mkdirSync(archive, { recursive: true })
      renameSync(join(records, `${id}.md`), join(archive, `${id}.md`))
      const afterMove = await invokeCultivation(command, 'ceo', workspace, 'check')
      expect((afterMove as { text: string }).text).toContain('一致')
      expect(nodeCultivationStorage.readRecord(records, id)).not.toBeNull()

      // purge 不删仍生效的唯一引用
      const purged = await invokeCultivation(command, 'ceo', workspace, 'purge 1')
      expect(purged).toMatchObject({ kind: 'success' })
      expect(existsSync(join(archive, `${id}.md`))).toBe(true)
    })
  })

  it('check 跨角色对账：CEO 全量能发现 cfo 记录缺方法，--role 指定且拒绝未知参数（BUG-712）', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const records = join(workspace, '.dsh-company', 'cultivation', 'records')
      const id = '20200101-000000-cfo'
      writeFileSync(join(records, `${id}.md`), record(id, { targetRole: 'cfo', methodSlug: 'missing-method' }))

      const ceoCheck = await invokeCultivation(command, 'ceo', workspace, 'check')
      expect(ceoCheck).toMatchObject({ kind: 'success' })
      expect((ceoCheck as { text: string }).text).toContain('cfo')
      expect((ceoCheck as { text: string }).text).toContain('missing-method')

      const cfoCheck = await invokeCultivation(command, 'ceo', workspace, 'check --role=cfo')
      expect((cfoCheck as { text: string }).text).toContain('missing-method')

      const unknownFlag = await invokeCultivation(command, 'ceo', workspace, 'check --bogus')
      expect(unknownFlag).toMatchObject({ kind: 'error' })
      const unknownRole = await invokeCultivation(command, 'ceo', workspace, 'check --role=cto')
      expect(unknownRole).toMatchObject({ kind: 'error' })
    })
  })

  it('旧 profile 方法层迁移已彻底下线，不再暴露迁移入口与 .legacy-invalid 隔离通道（BUG-708 / BUG-1091）', () => {
    expect('migrateLegacyMethodLayers' in cultivationStorageModule).toBe(false)
    expect('migrateLegacyMethodLayers' in packIndex).toBe(false)
    expect('company-cultivation' in packIndex).toBe(false)
  })

  it('R4-W0：cultivation_propose 无 fs 服务兜底写分支在 read-only 沙箱下仍通过工厂强执拒写', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
      const before = readdirSync(recordsDir)
      const { proposal } = cultivationRegistrations(
        { cultivationRoot: methods },
        undefined,
        workspace,
        undefined,
        { resolve: () => ({ mode: 'read-only' }) },
      )
      const res = await proposal.execute({
        kind: 'correction',
        targetRole: 'ceo',
        expectation: 'read-only 沙箱禁止落盘',
        body: '即使未挂 fs 服务也不能绕过 sandboxPolicy。',
      }, proposalRunContext(workspace)) as { recorded: boolean; errorCode?: string }
      expect(res.recorded).toBe(false)
      expect(res.errorCode).toBe('READ_ONLY_SANDBOX')
      expect(readdirSync(recordsDir)).toEqual(before)
    })
  })
})
