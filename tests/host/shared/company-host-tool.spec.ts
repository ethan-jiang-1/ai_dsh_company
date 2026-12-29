import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { defineTool, type ToolDefinition } from '@deepseek-ai/dsh-tools'
import { afterEach, describe, expect, it } from 'vitest'
import {
  HOST_TOOL_TIERS,
  defineCompanyHostTool,
  deniedCompanyToolsForPreset,
  hostToolWriteBlockReason,
  resolveHostToolWorkspace,
} from '../../../packages/company-pack/src/host/shared/company-host-tool.ts'
import { provideTypedService } from '../../support/typed-host-fixtures.ts'

const dirs: string[] = []
afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true })
})

describe('company-host-tool unified factory and tier registry', () => {
  it('derives denied tools solely from HOST_TOOL_TIERS across role tiers', () => {
    expect(deniedCompanyToolsForPreset(undefined)).toEqual([])
    expect(deniedCompanyToolsForPreset('ceo')).toEqual([])
    expect(deniedCompanyToolsForPreset('vp-eng')).toEqual(['init_motion'])
    expect(deniedCompanyToolsForPreset('cmo')).toEqual(
      Object.entries(HOST_TOOL_TIERS)
        .filter(([, tier]) => tier === 'ceo-only' || tier === 'eng-and-ceo')
        .map(([name]) => name),
    )
    expect(deniedCompanyToolsForPreset('worker-researcher')).toEqual(Object.keys(HOST_TOOL_TIERS))
    expect(deniedCompanyToolsForPreset('custom-unknown')).toEqual([])
  })

  it('resolves live cwd, initialized workspace, uninitialized fallback, and dangerous roots', () => {
    const ws = mkdtempSync(join(tmpdir(), 'host-tool-ws-'))
    const live = mkdtempSync(join(tmpdir(), 'host-tool-live-'))
    dirs.push(ws, live)
    const ctx = new Context()
    provideTypedService(ctx, 'workingDirectory', {
      get: () => live,
    })

    // Uninitialized directory rejected when allowUninitializedFallback is omitted
    const uninit = resolveHostToolWorkspace(ctx, { agent: { session: { header: { cwd: ws } } } })
    expect(uninit).toEqual({ anchorRoot: undefined, liveCwd: live, dangerous: false })

    // Uninitialized directory allowed only when flag is true
    const allowed = resolveHostToolWorkspace(
      ctx,
      { agent: { session: { header: { cwd: ws } } } },
      undefined,
      { allowUninitializedFallback: true },
    )
    expect(allowed.dangerous).toBe(false)
    expect(allowed.anchorRoot).toBeDefined()
    expect(allowed.liveCwd).toBe(live)

    // Dangerous root `/` rejected even with fallback
    const rootRes = resolveHostToolWorkspace(ctx, { agent: { session: { header: { cwd: '/' } } } }, undefined, {
      allowUninitializedFallback: true,
    })
    expect(rootRes.dangerous).toBe(true)
    expect(rootRes.anchorRoot).toBeUndefined()

    // Initialized `.dsh-company/` resolves directly; blank live cwd is ignored
    mkdirSync(join(ws, '.dsh-company'), { recursive: true })
    const blankWdCtx = new Context()
    provideTypedService(blankWdCtx, 'workingDirectory', { get: () => '   ' })
    const initRes = resolveHostToolWorkspace(blankWdCtx, { agent: { session: { header: {} } } }, ws)
    expect(initRes.dangerous).toBe(false)
    expect(initRes.liveCwd).toBeUndefined()
    expect(initRes.anchorRoot).toBeDefined()

    // Configured whitespace is ignored when no session cwd exists
    const emptyRes = resolveHostToolWorkspace(new Context(), {}, '   ')
    expect(emptyRes).toEqual({ anchorRoot: undefined, liveCwd: undefined, dangerous: false })

    // Agent ctx without get() falls back safely to host ctx
    const nonObjRes = resolveHostToolWorkspace(new Context(), { agent: { ctx: null } }, ws)
    expect(nonObjRes.anchorRoot).toBeDefined()

    // Dangerous root via configured workspace fallback with allowUninitializedFallback
    const cfgDanger = resolveHostToolWorkspace(new Context(), {}, '/', { allowUninitializedFallback: true })
    expect(cfgDanger.dangerous).toBe(true)
  })

  it('enforces read-only sandbox, dataBlocked, and corrupt secondary bundle write blocks', () => {
    const ws = mkdtempSync(join(tmpdir(), 'host-tool-gate-'))
    dirs.push(ws)
    mkdirSync(join(ws, '.dsh-company'), { recursive: true })

    // Allowed cleanly when writable
    expect(hostToolWriteBlockReason(new Context(), {}, ws)).toBeNull()

    // dataBlocked option returns WRITE_PAUSED with English reason
    const paused = hostToolWriteBlockReason(new Context(), {}, ws, {
      dataBlocked: true,
      blockedReasonEn: 'maintenance pause',
    })
    expect(paused).toEqual({
      errorCode: 'WRITE_PAUSED',
      reason: 'Company data writes are paused (maintenance pause).',
    })

    // Default paused message when no reason string provided
    expect(hostToolWriteBlockReason(new Context(), {}, ws, { dataBlocked: true })?.reason).toContain('workspace writes paused')

    // Read-only sandbox takes precedence
    const roCtx = new Context()
    provideTypedService(roCtx, 'sandboxPolicy', { resolve: () => ({ mode: 'read-only' }) })
    expect(hostToolWriteBlockReason(roCtx, {}, ws)?.errorCode).toBe('READ_ONLY_SANDBOX')

    // Corrupt bundle.json on target workspace blocks writes
    writeFileSync(join(ws, '.dsh-company/bundle.json'), '{bad-json')
    expect(hostToolWriteBlockReason(new Context(), {}, ws)?.errorCode).toBe('WRITE_PAUSED')
  })

  it('validates tool registration and tier match in defineCompanyHostTool and preserves existing finalizeContent', () => {
    const output = {
      schema: {
        type: 'object' as const,
        additionalProperties: false as const,
        properties: { ok: { type: 'boolean' as const, required: true as const } },
      },
      render: (_args: unknown, value: { ok: boolean }) => [{ type: 'text' as const, text: JSON.stringify(value) }],
    }
    const unregistered = defineTool({
      name: 'unregistered_shadow_tool',
      description: 'unregistered test tool',
      parameters: {},
      timeoutMs: 1000,
      output,
      execute: () => Promise.resolve({ ok: true }),
    })
    expect(() => defineCompanyHostTool({ tier: 'ceo-only', mutating: false }, unregistered)).toThrow(/HOST_TOOL_TIERS/)

    const mismatched = defineTool({
      name: 'init_motion',
      description: 'tier mismatch test tool',
      parameters: {},
      timeoutMs: 1000,
      output,
      execute: () => Promise.resolve({ ok: true }),
    })
    expect(() => defineCompanyHostTool({ tier: 'all-company-roles', mutating: true }, mismatched)).toThrow(/tier mismatch/)

    const validDefault = defineCompanyHostTool({ tier: 'ceo-only', mutating: true }, mismatched)
    expect(typeof validDefault.finalizeContent).toBe('function')

    const customFinalize: NonNullable<ToolDefinition['finalizeContent']> = (_exec, result) => result.content
    const withCustom = defineCompanyHostTool({ tier: 'ceo-only', mutating: true }, {
      ...mismatched,
      finalizeContent: customFinalize,
    })
    expect(Reflect.get(withCustom, 'finalizeContent')).toBe(customFinalize)
  })
})
