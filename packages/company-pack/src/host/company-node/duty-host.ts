/**
 * Host composition for the S1 company-node consult route: requires the
 * independent duty projection disk, then registers the Bearer route when the
 * DSH duty services are active.
 */
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { companyLogger } from '../logging/host-observability.ts'
import { companyDiskIndependenceProblem } from '../workspace/company-disk-independence.ts'
import { companyPresetIsolationProblem } from '../../lib/company/viewer-seats.ts'
import type { CollaborationHubConfig } from '../../lib/company/collaboration-seats.ts'
import { registerCompanyNodeConsultRoute, type ConsultWebServer } from './consult-http.ts'
import {
  createDutyAgentPort,
  type DutyAgentDefaultModelService,
  type DutyAgentPresetsService,
  type DutyAgentServices,
  type DutyAgentsService,
  type DutyApprovalService,
  type DutySessionPersistenceService,
  type DutySessionTitleService,
  type DutyWorkspaceRegistryService,
} from './duty-agent.ts'
import { DutyShell } from './duty-shell.ts'
import { DUTY_WORKSPACE_DIRNAME } from './duty-sessions.ts'
import { startHubDutyWorker } from './hub-duty.ts'
import { startHubDocsBridge } from './hub-docs.ts'
import { COMPANY_HUB_TOKEN_ENV, COMPANY_NODE_TOKEN_ENV } from './provider.ts'

/** The node-local duty projection disk lives outside the owner company disk. */
export function dutyWorkspacePath(dshHome: string): string {
  return join(dshHome, DUTY_WORKSPACE_DIRNAME)
}

export interface RegisterDutyConsultHostOptions {
  readonly self: string | undefined
  readonly dshHome: string
  readonly ownerWorkspace: string
  readonly hub?: CollaborationHubConfig
  readonly hubToken?: string
  readonly tier1Scope?: 'consult-only' | 'draft'
}

export function registerDutyConsultHost(ctx: Context, options: RegisterDutyConsultHostOptions): void {
  const self = options.self
  if (self === undefined) return
  const dutyWorkspace = dutyWorkspacePath(options.dshHome)
  const problem = companyDiskIndependenceProblem({
    disk: dutyWorkspace,
    ...(options.ownerWorkspace.trim() === '' ? {} : { bootWorkspace: options.ownerWorkspace }),
  })
  if (problem !== undefined) {
    companyLogger(ctx, 'company-node').warn(
      `company-node: duty projection disk unavailable (${problem.code}); consult route not registered`,
    )
    return
  }
  ctx.inject([
    'webServer',
    'agents',
    'agentPresets',
    'sessionPersistence',
    'workspaceRegistry',
    'approval',
    'agentDefaultModel',
    'sessionTitle',
  ], (scope) => {
    const webServer = scope.get('webServer') as ConsultWebServer | undefined
    const services = readDutyAgentServices(scope)
    if (webServer === undefined) return
    if (services === undefined) return
    void (async () => {
      let roster: readonly { readonly id?: unknown; readonly broken?: unknown }[]
      try {
        roster = await services.agentPresets.list()
      } catch {
        companyLogger(ctx, 'company-node').warn('company-node: company preset roster unavailable; consult route not registered')
        return
      }
      const isolation = companyPresetIsolationProblem(self, roster, services.agentPresets.defaultId)
      if (isolation !== undefined) {
        companyLogger(ctx, 'company-node').warn(
          `company-node: company preset isolation failed (${isolation}); consult route not registered`,
        )
        return
      }
      const shell = new DutyShell({
        self,
        agentPort: createDutyAgentPort(services, {
          dutyWorkspace,
          ...(options.tier1Scope === undefined ? {} : { tier1Scope: options.tier1Scope }),
        }),
        archivedIds: () => services.workspaceRegistry.archivedSessionIds ?? [],
        ...(options.hub === undefined ? {} : { timeoutMs: 30 * 60 * 1000 }),
      })
      const hub = options.hub
      if (hub !== undefined) {
        const hubToken = options.hubToken ?? process.env[COMPANY_HUB_TOKEN_ENV] ?? ''
        if (hubToken.trim() === '') {
          companyLogger(ctx, 'company-node').warn(
            'company-node: collaboration hub is configured but COMPANY_HUB_TOKEN is missing; duty worker not started',
          )
          return
        }
        scope.effect(() => {
          const worker = startHubDutyWorker({
            seat: self,
            hubUrl: hub.url,
            token: hubToken,
            consult: input => shell.consult(input),
            onError: (error: unknown) => {
              companyLogger(ctx, 'company-node').warn(`company-node: hub duty worker error: ${String(error)}`)
            },
          })
          return () => { void worker.stop() }
        }, 'company-node: hub duty worker')
        const roots = [options.ownerWorkspace, dutyWorkspace].filter(root => root !== '')
        scope.effect(() => {
          const bridge = startHubDocsBridge({
            seat: self,
            hubUrl: hub.url,
            token: hubToken,
            roots,
            onError: (error: unknown) => {
              companyLogger(ctx, 'company-node').warn(`company-node: hub docs bridge error: ${String(error)}`)
            },
          })
          return () => { void bridge.stop() }
        }, 'company-node: hub docs bridge')
        return
      }
      scope.effect(
        () => registerCompanyNodeConsultRoute(webServer, {
          token: process.env[COMPANY_NODE_TOKEN_ENV],
          consult: input => shell.consult(input),
        }),
        'company-node: consult route',
      )
    })().catch((error: unknown) => {
      companyLogger(ctx, 'company-node').warn(`company-node: consult route registration failed: ${String(error)}`)
    })
  })
}

function readDutyAgentServices(scope: Context): DutyAgentServices | undefined {
  const agents = scope.get('agents') as DutyAgentsService | undefined
  const agentPresets = scope.get('agentPresets') as DutyAgentPresetsService | undefined
  const sessionPersistence = scope.get('sessionPersistence') as DutySessionPersistenceService | undefined
  const workspaceRegistry = scope.get('workspaceRegistry') as DutyWorkspaceRegistryService | undefined
  const approval = scope.get('approval') as DutyApprovalService | undefined
  const agentDefaultModel = scope.get('agentDefaultModel') as DutyAgentDefaultModelService | undefined
  const sessionTitle = scope.get('sessionTitle') as DutySessionTitleService | undefined
  if (agents === undefined) return undefined
  if (agentPresets === undefined) return undefined
  if (sessionPersistence === undefined) return undefined
  if (workspaceRegistry === undefined) return undefined
  if (approval === undefined) return undefined
  if (agentDefaultModel === undefined) return undefined
  if (sessionTitle === undefined) return undefined
  return { agents, agentPresets, sessionPersistence, workspaceRegistry, approval, agentDefaultModel, sessionTitle }
}
