import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { run } from '../../checks/gates/cordis-health.ts'
import {
  UPSTREAM_CLIENT_SEAMS,
  UPSTREAM_DOM_ANCHORS,
} from '../../packages/company-pack/src/client/contract/dom-anchors.ts'

type GateCtx = Parameters<typeof run>[0]

const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) rmSync(dir, { recursive: true, force: true })
  }
})

function writeFixtureFile(root: string, rel: string, content: string): void {
  const abs = join(root, rel)
  mkdirSync(dirname(abs), { recursive: true })
  writeFileSync(abs, content, 'utf8')
}

function createHealthyFixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'cordis-health-'))
  tempDirs.push(root)

  writeFixtureFile(
    root,
    'packages/company-pack/package.json',
    JSON.stringify({
      name: 'dsh-company-pack',
      dsh: { bundle: { patch: ['./cordis.patch.yml', './presets/ceo/agent.cordis.yml'] } },
    }),
  )
  writeFixtureFile(
    root,
    'packages/company-pack/cordis.patch.yml',
    [
      '- id: tool-web',
      '  disabled: true',
      '- insert:',
      '    - id: company-host-service',
      "      name: '@company/host-service'",
      '      config:',
      '        cultivationRoot: !!js "baseUrl.href"',
    ].join('\n'),
  )
  writeFixtureFile(
    root,
    'tools/dev/overlays/company.overlay.yml',
    '- id: agent-preset-registry\n  name: "@deepseek-ai/dsh-agent-preset-registry"\n',
  )
  writeFixtureFile(
    root,
    'packages/company-pack/presets/ceo/agent.cordis.yml',
    [
      '- insert:',
      '    - id: preset-ceo',
      "      name: '@deepseek-ai/dsh-agent-preset'",
      '      config:',
      '        id: ceo',
      '        plugins:',
      '          - id: tool-web',
      "            name: '@deepseek-ai/dsh-tool-fs'",
      '          - id: preset-tool',
      "            name: '@deepseek-ai/dsh-tool-fs'",
      '            disabled: !!js "process.env.OFF === \'1\' // comment"',
      '          - id: compaction-basic',
      "            name: '@deepseek-ai/dsh-compaction-basic'",
      '          - id: compaction-pruner',
      "            name: '@deepseek-ai/dsh-compaction-tool-result-pruner'",
      '          - id: browser-use-playwright',
      "            name: '@deepseek-ai/dsh-experimental-browser-use-playwright-mcp'",
      '            config:',
      '              toolCallTimeoutMs: 60000',
    ].join('\n'),
  )
  writeFixtureFile(
    root,
    'packages/company-pack/src/client/slots.tsx',
    [
      "declare module '@deepseek-ai/dsh-client-ui-slots' {",
      '  interface SlotMap {',
      "    'company.test.slot': { kind: 'single' }",
      '  }',
      '}',
      "registerCompanySlot(slots, { name: 'company.test.slot' }, () => null)",
      "scoped.slots.register({ name: 'company.test.slot' }, () => null)",
    ].join('\n'),
  )
  writeFixtureFile(
    root,
    'packages/company-pack/src/host/sample-tool.ts',
    [
      'export function register(ctx: { tools: { register: (t: unknown) => void } }) {',
      "  ctx.tools.register(defineTool({ name: 'sample_tool', timeoutMs: 15_000 }))",
      '}',
    ].join('\n'),
  )
  writeFixtureFile(root, 'packages/company-pack/src/client/placeholder.ts', 'export const placeholder = 1\n')
  const seamTokensByFile = new Map<string, Set<string>>()
  for (const seam of UPSTREAM_CLIENT_SEAMS) {
    for (const anchor of seam.anchors) {
      const tokens = seamTokensByFile.get(anchor.file) ?? new Set<string>()
      for (const token of anchor.tokens) tokens.add(token)
      seamTokensByFile.set(anchor.file, tokens)
    }
  }
  for (const [file, tokens] of seamTokensByFile) {
    writeFixtureFile(root, file, [...tokens].join('\n'))
  }
  // The synthetic vendor root exists now, so cordis-slot-walk needs at least one real
  // SlotMap declaration from that tree (otherwise it correctly fails before reaching the
  // registration-count assertion).
  writeFixtureFile(
    root,
    'vendor/dsh/packages/client/ui-slots/src/index.ts',
    [
      "declare module '@deepseek-ai/dsh-client-ui-slots' {",
      '  interface SlotMap {',
      "    'fixture.vendor.slot': { kind: 'single' }",
      '  }',
      '}',
    ].join('\n'),
  )
  return root
}

function runGate(root: string): string[] {
  const failures: string[] = []
  const ctx: GateCtx = {
    root,
    ok: () => {},
    fail: (name, detail) => failures.push(`${name}: ${detail}`),
    warn: () => {},
  }
  run(ctx)
  return failures
}

describe('checks/gates/cordis-health', () => {
  it('passes cleanly on the real repository and minimal healthy fixture', () => {
    expect(runGate(process.cwd())).toEqual([])
    expect(runGate(createHealthyFixture())).toEqual([])
  })

  it('cordis-meta rejects !!js in id/inject/nested-disabled and invalid !!js syntax in disabled', () => {
    const root = createHealthyFixture()
    writeFixtureFile(
      root,
      'tools/dev/overlays/bad.overlay.yml',
      [
        '- insert:',
        '    - id: !!js "\'bad-id\'"',
        '      inject: [!!js "\'svc\'"]',
        '      disabled: !!js "((("',
      ].join('\n'),
    )
    const failures = runGate(root)
    expect(failures.some(m => m.includes('cordis-meta:') && m.includes('.id'))).toBe(true)
    expect(failures.some(m => m.includes('cordis-meta:') && m.includes('.inject'))).toBe(true)
    expect(failures.some(m => m.includes('cordis-meta:') && m.includes('.disabled !!js 语法非法'))).toBe(true)

    const rootNested = createHealthyFixture()
    writeFixtureFile(
      rootNested,
      'tools/dev/overlays/nested.overlay.yml',
      '- id: x\n  disabled:\n    inner: !!js "\'nested\'"\n',
    )
    const nestedFailures = runGate(rootNested)
    expect(nestedFailures.some(m => m.includes('非顶层表达式内不允许嵌套 !!js'))).toBe(true)
  })

  it('cordis-plane rejects preset rows colliding with active host rows (allows disabled host rows, catches disabled: false without name & top-level groups)', () => {
    const root = createHealthyFixture()
    writeFixtureFile(
      root,
      'packages/company-pack/presets/ceo/agent.cordis.yml',
      [
        '- insert:',
        '    - id: preset-ceo',
        "      name: '@deepseek-ai/dsh-agent-preset'",
        '      config:',
        '        id: ceo',
        '        plugins:',
        '          - id: tool-web',
        "            name: '@deepseek-ai/dsh-tool-fs'",
        '          - id: company-host-service',
        "            name: '@deepseek-ai/dsh-tool-fs'",
        '          - id: compaction-basic',
        "            name: '@deepseek-ai/dsh-compaction-basic'",
        '          - id: compaction-pruner',
        "            name: '@deepseek-ai/dsh-compaction-tool-result-pruner'",
      ].join('\n'),
    )
    const failures = runGate(root)
    expect(failures.some(m => m.includes('id=tool-web'))).toBe(false)
    expect(failures).toEqual([
      expect.stringContaining('id=company-host-service'),
    ])

    // Re-enabling a previously disabled host row via `disabled: false` without repeating `name` must collide
    const reEnabledRoot = createHealthyFixture()
    writeFixtureFile(
      reEnabledRoot,
      'vendor/dsh/packages/bundle/base/cordis.patch.yml',
      [
        '- insert:',
        '    - id: fs-observation-policy',
        "      name: '@deepseek-ai/dsh-fs-observation-policy'",
        '      disabled: true',
        '- id: host-top-group',
        '  group: true',
        '  config:',
        '    - id: grouped-host-row',
        "      name: '@deepseek-ai/dsh-grouped'",
      ].join('\n'),
    )
    writeFixtureFile(
      reEnabledRoot,
      'packages/company-pack/cordis.patch.yml',
      '- id: fs-observation-policy\n  disabled: false\n',
    )
    writeFixtureFile(
      reEnabledRoot,
      'packages/company-pack/presets/ceo/agent.cordis.yml',
      [
        '- insert:',
        '    - id: preset-ceo',
        "      name: '@deepseek-ai/dsh-agent-preset'",
        '      config:',
        '        id: ceo',
        '        plugins:',
        '          - id: fs-observation-policy',
        "            name: '@deepseek-ai/dsh-fs-observation-policy'",
        '          - id: grouped-host-row',
        "            name: '@deepseek-ai/dsh-grouped'",
        '          - id: compaction-basic',
        "            name: '@deepseek-ai/dsh-compaction-basic'",
        '          - id: compaction-pruner',
        "            name: '@deepseek-ai/dsh-compaction-tool-result-pruner'",
      ].join('\n'),
    )
    const reEnabledFailures = runGate(reEnabledRoot)
    expect(reEnabledFailures.some(m => m.includes('id=fs-observation-policy'))).toBe(true)
    expect(reEnabledFailures.some(m => m.includes('id=grouped-host-row'))).toBe(true)
  })

  it('cordis-preset-config enforces compaction pair and playwright positive integer toolCallTimeoutMs', () => {
    const root = createHealthyFixture()
    writeFixtureFile(
      root,
      'packages/company-pack/presets/ceo/agent.cordis.yml',
      [
        '- insert:',
        '    - id: preset-ceo',
        "      name: '@deepseek-ai/dsh-agent-preset'",
        '      config:',
        '        id: ceo',
        '        plugins:',
        '          - id: compaction-basic',
        "            name: '@deepseek-ai/dsh-compaction-basic'",
        '            disabled: true',
        '          - id: browser-use-playwright',
        "            name: '@deepseek-ai/dsh-experimental-browser-use-playwright-mcp'",
        '            config:',
        '              toolCallTimeoutMs: 1.5',
      ].join('\n'),
    )
    const failures = runGate(root)
    expect(failures.some(m => m.includes('cordis-preset-config:') && m.includes('compaction'))).toBe(true)
    expect(failures.some(m => m.includes('cordis-preset-config:') && m.includes('toolCallTimeoutMs'))).toBe(true)
  })

  it('cordis-client-seams fails when a pinned-vendor token/file disappears, and discovers unregistered data seams', () => {
    const root = createHealthyFixture()
    const dockFile = join(root, 'vendor/dsh/packages/client/ui-dockkit/src/client/components/TabPanel.tsx')
    writeFileSync(
      dockFile,
      readFileSync(dockFile, 'utf8').replaceAll(UPSTREAM_DOM_ANCHORS.dockStripTabs, 'removed'),
      'utf8',
    )
    const failures = runGate(root)
    expect(failures.some(m => m.includes('cordis-client-seams') && m.includes(UPSTREAM_DOM_ANCHORS.dockStripTabs))).toBe(true)

    const missingFileRoot = createHealthyFixture()
    rmSync(join(missingFileRoot, 'vendor/dsh/packages/client/ui-dockkit'), { recursive: true, force: true })
    const packageFailures = runGate(missingFileRoot)
    expect(packageFailures.some(m => m.includes('cordis-client-seams') && m.includes('声明的上游文件缺失'))).toBe(true)

    const discoveryRoot = createHealthyFixture()
    writeFixtureFile(
      discoveryRoot,
      'packages/company-pack/src/client/unregistered-seam.ts',
      "export const selector = '[data-unregistered-seam]'",
    )
    writeFixtureFile(
      discoveryRoot,
      'vendor/dsh/packages/client/ui-workspace/src/client/unregistered-seam.ts',
      "export const attribute = 'data-unregistered-seam'",
    )
    const discoveryFailures = runGate(discoveryRoot)
    expect(discoveryFailures.some(m => m.includes('cordis-client-seams') && m.includes('data-unregistered-seam'))).toBe(true)

    const slotRoot = createHealthyFixture()
    writeFixtureFile(
      slotRoot,
      'packages/company-pack/src/client/unregistered-slot.css',
      "[data-slot='unregistered.slot'] { display: none; }",
    )
    const slotFailures = runGate(slotRoot)
    expect(slotFailures.some(m => m.includes('cordis-client-seams') && m.includes("data-slot 'unregistered.slot'"))).toBe(true)
  })

  it('cordis-slot-walk validates const & loop array slot names, rejects dynamic/undeclared names, and fails on 0 registrations', () => {
    const root = createHealthyFixture()
    writeFixtureFile(
      root,
      'packages/company-pack/src/client/slots-ok.tsx',
      [
        "declare module '@deepseek-ai/dsh-client-ui-slots' {",
        '  interface SlotMap {',
        "    'company.const.slot': { kind: 'single' }",
        "    'company.loop.slot': { kind: 'single' }",
        '  }',
        '}',
        "export const CONST_SLOT = 'company.const.slot' as const",
        "export const LOOP_ITEMS = [{ slot: 'company.loop.slot' }] as const",
        'for (const item of LOOP_ITEMS) {',
        '  registerCompanySlot(slots, { name: item.slot }, () => null)',
        '}',
        'scoped.slots.register({ name: CONST_SLOT }, () => null)',
      ].join('\n'),
    )
    expect(runGate(root)).toEqual([])

    writeFixtureFile(
      root,
      'packages/company-pack/src/client/slots.tsx',
      [
        "declare module '@deepseek-ai/dsh-client-ui-slots' {",
        '  interface SlotMap {',
        "    'company.test.slot': { kind: 'single' }",
        '  }',
        '}',
        "const UNDECLARED_SLOT = 'company.undeclared.slot' as const",
        'scoped.slots.register({ name: UNDECLARED_SLOT }, () => null)',
        'scoped.slots.register({ name: dynamicName() }, () => null)',
      ].join('\n'),
    )
    const badSlotFailures = runGate(root)
    expect(badSlotFailures.some(m => m.includes("未在 SlotMap 声明的槽位 'company.undeclared.slot'"))).toBe(true)
    expect(badSlotFailures.some(m => m.includes('无法静态解析为字面量'))).toBe(true)

    const emptyRoot = createHealthyFixture()
    rmSync(join(emptyRoot, 'packages/company-pack/src/client/slots.tsx'))
    const emptySlotFailures = runGate(emptyRoot)
    expect(emptySlotFailures).toEqual([
      expect.stringContaining('cordis-slot-walk: packages/company-pack/src 未扫描到任何静态槽位注册调用'),
    ])
  })

  it('cordis-tool-timeout fails when a non-exempt host tool omits timeoutMs or sets invalid literals', () => {
    const root = createHealthyFixture()
    writeFixtureFile(
      root,
      'packages/company-pack/src/host/sample-tool.ts',
      [
        'export function register(ctx: { tools: { register: (t: unknown) => void } }) {',
        "  ctx.tools.register(defineTool({ name: 'no_timeout_tool' }))",
        "  ctx.tools.register(defineTool({ name: 'bad_timeout_tool', timeoutMs: -1 }))",
        "  ctx.tools.register(defineTool({ name: 'str_timeout_tool', timeoutMs: '1000' }))",
        '}',
      ].join('\n'),
    )
    const failures = runGate(root)
    expect(failures.some(m => m.includes("工具 'no_timeout_tool' 缺少显式 timeoutMs"))).toBe(true)
    expect(failures.some(m => m.includes("工具 'bad_timeout_tool' 缺少显式 timeoutMs"))).toBe(true)
    expect(failures.some(m => m.includes("工具 'str_timeout_tool' 缺少显式 timeoutMs"))).toBe(true)

    const exemptOnly = createHealthyFixture()
    rmSync(join(exemptOnly, 'packages/company-pack/src/host/sample-tool.ts'))
    writeFixtureFile(
      exemptOnly,
      'packages/company-pack/src/host/commands/signoff-tool.ts',
      "export function register() { return defineTool({ name: 'request_signoff' }) }",
    )
    const emptyToolsFailures = runGate(exemptOnly)
    expect(emptyToolsFailures).toEqual([
      expect.stringContaining('cordis-tool-timeout: packages/company-pack/src/host 未扫描到任何工具定义'),
    ])
  })

  it('破壁 1 收口：拒绝非对象字面量 defineTool / 不可追溯 tools.register / 非字面量槽位描述符，放行同文件 const 与 defineTool 工厂', () => {
    const okRoot = createHealthyFixture()
    writeFixtureFile(
      okRoot,
      'packages/company-pack/src/client/slots.tsx',
      [
        "declare module '@deepseek-ai/dsh-client-ui-slots' {",
        '  interface SlotMap {',
        "    'company.test.slot': { kind: 'single' }",
        '  }',
        '}',
        "const DESC = { name: 'company.test.slot' }",
        'registerCompanySlot(slots, DESC, () => null)',
      ].join('\n'),
    )
    writeFixtureFile(
      okRoot,
      'packages/company-pack/src/host/sample-tool.ts',
      [
        'function makeTool() {',
        "  return defineTool({ name: 'factory_tool', timeoutMs: 5000 })",
        '}',
        'export function register(ctx: { tools: { register: (t: unknown) => void } }) {',
        '  ctx.tools.register(makeTool())',
        '}',
      ].join('\n'),
    )
    expect(runGate(okRoot)).toEqual([])

    const badRoot = createHealthyFixture()
    writeFixtureFile(
      badRoot,
      'packages/company-pack/src/client/slots.tsx',
      [
        "declare module '@deepseek-ai/dsh-client-ui-slots' {",
        '  interface SlotMap {',
        "    'company.test.slot': { kind: 'single' }",
        '  }',
        '}',
        'registerCompanySlot(slots, buildDesc(), () => null)',
        'registerCompanySlotEntry(slots, importedDesc, () => null)',
      ].join('\n'),
    )
    writeFixtureFile(
      badRoot,
      'packages/company-pack/src/host/sample-tool.ts',
      [
        'export function register(ctx: { tools: { register: (t: unknown) => void } }) {',
        '  defineTool(makeSpec())',
        '  ctx.tools.register(importedTool)',
        '}',
      ].join('\n'),
    )
    writeFixtureFile(
      badRoot,
      'packages/company-pack/src/index.ts',
      [
        'export function apply(ctx: { tools: { register: (t: unknown) => void } }) {',
        "  ctx.tools.register(defineTool({ name: 'index_no_timeout' }))",
        '}',
      ].join('\n'),
    )
    const failures = runGate(badRoot)
    expect(failures.some(m => m.includes('cordis-slot-walk:') && m.includes('buildDesc()'))).toBe(true)
    expect(failures.some(m => m.includes('cordis-slot-walk:') && m.includes('importedDesc'))).toBe(true)
    expect(failures.some(m => m.includes('cordis-tool-timeout:') && m.includes('makeSpec()'))).toBe(true)
    expect(failures.some(m => m.includes('cordis-tool-timeout:') && m.includes('importedTool'))).toBe(true)
    expect(failures.some(m => m.includes('cordis-tool-timeout:') && m.includes('index_no_timeout'))).toBe(true)
  })

  it('cordis-slot-walk only exempts buildCompanySlotRecord inside registerCompanySlotEntry, not the whole company-slot-register.ts file', () => {
    const wrapperRoot = createHealthyFixture()
    writeFixtureFile(
      wrapperRoot,
      'packages/company-pack/src/client/contract/company-slot-register.ts',
      [
        'function buildCompanySlotRecord(def: unknown) { return def }',
        'export function registerCompanySlotEntry(slots: { register: (d: unknown, c: unknown) => void }, def: unknown, cmp: unknown) {',
        '  return slots.register(buildCompanySlotRecord(def), cmp)',
        '}',
        'export function registerCompanySlot(slots: { inject: (n: string, cb: () => void) => void; register: (d: unknown, c: unknown) => void }, definition: { name: string }, cmp: unknown) {',
        '  slots.inject(definition.name, () => registerCompanySlotEntry(slots, definition, cmp))',
        '}',
        'export function rogue(slots: { register: (d: unknown, c: unknown) => void }, cmp: unknown) {',
        "  return slots.register({ name: 'rogue.undeclared.slot' }, cmp)",
        '}',
      ].join('\n'),
    )
    const failures = runGate(wrapperRoot)
    expect(failures.some(m => m.includes('cordis-slot-walk:') && m.includes('rogue.undeclared.slot'))).toBe(true)
    expect(failures.some(m => m.includes('buildCompanySlotRecord'))).toBe(false)
    expect(failures.some(m => m.includes("描述符 'definition'"))).toBe(false)
  })
})
