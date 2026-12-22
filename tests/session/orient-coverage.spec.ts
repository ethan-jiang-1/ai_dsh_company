import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  CREDENTIALS_FILE,
  DEEPSEEK_CREDENTIAL,
  credentialsState,
  fourPieceState,
  homeStatus,
  orientState,
  parseSessionHead,
  readSnapshotFields,
  renderOrient,
  renderRunBundle,
  renderSessionView,
  runBundleView,
} from '../../probes/lib/orient.ts'

const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

function scratch(name: string): string {
  const root = mkdtempSync(join(tmpdir(), `orient-cov-${name}-`))
  roots.push(root)
  return root
}

// 覆盖率补测 2026-12-22：非 session 头行、daily/unset 渲染、无场景四件套、run bundle 目录/渲染。
describe('orient 补测：渲染与 run bundle 的剩余分支', () => {
  it('parseSessionHead 跳过合法 JSON 的非 session 行，再找到 session 头', () => {
    const text = `${JSON.stringify({ type: 'permission/preset' })}\n${JSON.stringify({ type: 'session', agentPreset: 'ceo' })}`
    expect(parseSessionHead(text)).toEqual({ preset: 'ceo', createdAt: null, cwd: null })
  })

  it('fourPieceState：无 workspace / 无场景时如实回退', () => {
    const root = scratch('empty-root')
    const state = fourPieceState({ home: homeStatus({}), profiles: [], workspaceRoot: undefined, root })
    expect(state.sessionCwd).toContain('（未指定）')
    expect(state.runState).not.toContain('profiles:')
    expect(state.evidence).toBe('snapshots/ 共 0 场景')
  })

  it('orientState 接受缺省 dailyHome 与显式 root，空 home 不谎报', () => {
    const root = scratch('state-root')
    const state = orientState({ env: {}, root })
    expect(state.home.kind).toBe('unset')
    expect(state.profiles).toEqual([])
    expect(state.sessions.total).toBe(0)
    expect(state.fourPiece.evidence).toContain('共 0 场景')
  })

  it('renderOrient 在 daily 重叠态给出专门提示', () => {
    const daily = scratch('daily')
    const state = orientState({ env: { DSH_HOME: join(daily, 'nested') }, dailyHome: daily })
    expect(renderOrient(state)).toContain('与日用 home 重叠')
  })

  it('凭据库有其它键但无 DEEPSEEK 时渲染 ✗（不谎报 ✓）', () => {
    const home = scratch('cred-home')
    const daily = scratch('cred-daily')
    const otherKey = 'OTHER_API' + '_KEY'
    writeFileSync(
      join(home, CREDENTIALS_FILE),
      ['version: 1', 'refs:', `  ${otherKey}: placeholder`, 'records: {}', ''].join('\n'),
    )
    expect(credentialsState(home).keys).toEqual([otherKey])
    const text = renderOrient(orientState({ env: { DSH_HOME: home }, dailyHome: daily }))
    expect(text).toContain(`${DEEPSEEK_CREDENTIAL} ✗`)
  })

  it('readSnapshotFields 忽略空嵌套值；run bundle 目录 children 计数并渲染在场/缺失两态', () => {
    const root = scratch('scene')
    const scene = join(root, 'snapshots/replay/mini')
    mkdirSync(join(scene, 'sessions'), { recursive: true })
    writeFileSync(join(scene, 'snapshot.yml'), [
      'scenario: mini',
      'session:',
      '  lead: sessions/lead.jsonl',
      '  children: sessions/',
      '  note:   ',
      'workspace:',
      '  expected: workspace.expected/',
    ].join('\n'))
    writeFileSync(join(scene, 'sessions/a.jsonl'), '{}\n')
    writeFileSync(join(scene, 'sessions/b.jsonl'), '{}\n')

    const fields = readSnapshotFields(scene)
    expect(fields['session.note']).toBeUndefined()
    expect(fields['session.children']).toBe('sessions/')

    const missingView = runBundleView(root, 'replay/mini')
    expect(missingView.refs.sessionChildrenCount).toBe(2)
    expect(missingView.refs.sessionLeadExists).toBe(false)
    expect(missingView.refs.workspaceExpectedExists).toBe(false)
    const missingRendered = renderRunBundle(missingView)
    expect(missingRendered).toContain('lead=sessions/lead.jsonl（缺失）')
    expect(missingRendered).toContain('expected=workspace.expected/（缺失）')
    expect(missingRendered).toContain('（未记）')

    writeFileSync(join(scene, 'sessions/lead.jsonl'), '{}\n')
    mkdirSync(join(scene, 'workspace.expected'), { recursive: true })
    const presentView = runBundleView(root, 'mini')
    expect(presentView.refs.sessionLeadExists).toBe(true)
    expect(presentView.refs.workspaceExpectedExists).toBe(true)
    const presentRendered = renderRunBundle(presentView)
    expect(presentRendered).toContain('lead=sessions/lead.jsonl（在场）')
    expect(presentRendered).toContain('expected=workspace.expected/（在场）')
  })

  it('runBundleView 对同名跨 kind 场景 fail-loud（ambiguous）', () => {
    const root = scratch('ambiguous')
    mkdirSync(join(root, 'snapshots/replay/dup'), { recursive: true })
    mkdirSync(join(root, 'snapshots/visual/dup'), { recursive: true })
    expect(() => runBundleView(root, 'dup')).toThrow('ambiguous; use kind/name')
  })

  it('renderSessionView 缺省 total 时不显示总数', () => {
    expect(renderSessionView('slug', [])).toContain('显示 0）')
  })
})
