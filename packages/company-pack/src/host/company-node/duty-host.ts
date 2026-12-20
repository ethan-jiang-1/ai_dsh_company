/**
 * Host composition for the S1 company-node consult route: requires the
 * independent duty projection disk, then registers the Bearer route when the
 * DSH duty services are active.
 */
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import type { SessionId } from '@deepseek-ai/dsh-session'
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
import { flushHubNoticeOutbox, postHubNoticeDurably, probeHubNoticeContinuity, startHubDutyWorker } from './hub-duty.ts'
import { startHubDocsBridge } from './hub-docs.ts'
import { refreshCompanyPulseIfEnabled } from './hub-pulse-sync.ts'
import { startOwnerAnswerRelay } from './owner-answer-relay.ts'
import { markNoticeSeenMigrationComplete, readCollaborationInboxState, updateCollaborationInbox } from './collaboration-inbox-store.ts'
import { deliverPendingOwnerAnswers, routeIncomingHubNotice } from './notice-router.ts'
import { encodeHubNoticePayload, upsertDutyAnsweredEntry } from '../../lib/company/collaboration-inbox.ts'
import { COMPANY_HUB_TOKEN_ENV, COMPANY_NODE_TOKEN_ENV } from './provider.ts'
import type { HubMessageView } from '../hub/hub-store.ts'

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
      const hub = options.hub
      const hubToken = hub === undefined ? '' : options.hubToken ?? process.env[COMPANY_HUB_TOKEN_ENV] ?? ''
      if (hub !== undefined && hubToken.trim() === '') {
        companyLogger(ctx, 'company-node').warn(
          'company-node: collaboration hub is configured but COMPANY_HUB_TOKEN is missing; duty worker not started',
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
        ...(hub === undefined ? {} : {
          onOwnerAnswer: async (answer) => {
            const text = answer.text ?? answer.diagnostic ?? 'owner answered without text'
            if (options.ownerWorkspace !== '') {
              try {
                updateCollaborationInbox(options.ownerWorkspace, (current) => {
                  const prev = current.dutyAnswered.find(item => item.consultId === answer.consultId)
                  return upsertDutyAnsweredEntry(current, {
                    consultId: answer.consultId,
                    dutySessionId: answer.sessionId,
                    fromSeat: answer.from,
                    threadKey: answer.threadKey,
                    promptSummary: prev?.promptSummary ?? '',
                    replySummary: text.slice(0, 240),
                    status: 'owner-answered',
                    updatedAt: new Date().toISOString(),
                  })
                })
              } catch (error: unknown) {
                companyLogger(ctx, 'company-node').warn(`company-node: inbox owner-answer update failed: ${String(error)}`)
              }
            }
            try {
              await postHubNoticeDurably({
                workspace: options.ownerWorkspace,
                hubUrl: hub.url,
                token: hubToken,
                to: answer.from,
                threadKey: answer.threadKey,
                body: encodeHubNoticePayload({
                  kind: 'owner-answer',
                  text: `[${self} duty follow-up - owner answered]\n${text}`,
                  consultId: answer.consultId,
                  dutySessionId: answer.sessionId,
                }),
                parentId: answer.consultId,
                ...(answer.questionCallId === undefined
                  ? {}
                  : { dedupKey: `owner-answer:${answer.consultId}:${answer.questionCallId}` }),
              })
            } catch (error: unknown) {
              companyLogger(ctx, 'company-node').warn(`company-node: owner-answer notice failed: ${String(error)}`)
            }
          },
        }),
      })
      if (hub !== undefined) {
        let lastInboxProblem = ''
        let legacyNoticeContinuity: boolean | undefined
        scope.effect(() => {
          const worker = startHubDutyWorker({
            seat: self,
            hubUrl: hub.url,
            token: hubToken,
            consult: async (input) => {
              const reply = await shell.consult(input)
              if (options.ownerWorkspace !== '' && reply.sessionId !== undefined) {
                try {
                  updateCollaborationInbox(options.ownerWorkspace, current => upsertDutyAnsweredEntry(current, {
                    consultId: input.consultId,
                    dutySessionId: reply.sessionId as string,
                    fromSeat: input.from,
                    threadKey: input.threadKey,
                    promptSummary: input.prompt.replace(/[\r\n]+/g, ' ').trim().slice(0, 160),
                    replySummary: (reply.text ?? reply.diagnostic ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, 240),
                    status: reply.needsOwner === true ? 'needs-owner' : 'tier1-answered',
                    updatedAt: new Date().toISOString(),
                  }))
                } catch (error: unknown) {
                  companyLogger(ctx, 'company-node').warn(`company-node: inbox duty summary failed: ${String(error)}`)
                }
              }
              return reply
            },
            noticeBatchDone: (cursor) => {
              markNoticeSeenMigrationComplete(options.ownerWorkspace, cursor)
            },
            notice: async (message) => {
              if (legacyNoticeContinuity === undefined) {
                const state = readCollaborationInboxState(options.ownerWorkspace)
                if (state.kind === 'ok' && !state.snapshot.seenNoticeIdsSeeded && state.snapshot.lastNoticeSeq > 0) {
                  try {
                    legacyNoticeContinuity = await probeHubNoticeContinuity({
                      hubUrl: hub.url,
                      hubToken,
                      seat: self,
                      lastNoticeSeq: state.snapshot.lastNoticeSeq,
                    })
                  } catch {
                    return false
                  }
                  if (!legacyNoticeContinuity) {
                    updateCollaborationInbox(options.ownerWorkspace, current => current.seenNoticeIdsSeeded
                      ? current
                      : { ...current, lastNoticeSeq: 0, seenNoticeIdsSeeded: true })
                  }
                } else {
                  legacyNoticeContinuity = true
                }
              }
              return routeIncomingHubNotice({
                workspace: options.ownerWorkspace,
                self,
                message,
                deliverOwnerAnswer: (msg, text) => deliverOwnerAnswerNotice(ctx, services, msg, text),
                ...(legacyNoticeContinuity ? { legacyNoticeContinuity: true } : {}),
                onInboxProblem: (reason: string) => {
                  if (reason === lastInboxProblem) return
                  lastInboxProblem = reason
                  companyLogger(ctx, 'company-node').warn(`company-node: collaboration inbox unreadable (${reason}); notice processing paused`)
                },
              })
            },
            onError: (error: unknown) => {
              companyLogger(ctx, 'company-node').warn(`company-node: hub duty worker error: ${String(error)}`)
            },
          })
          return () => { void worker.stop() }
        }, 'company-node: hub duty worker')
        scope.effect(() => startOwnerAnswerRelay({
          subscribe: (listener) => {
            const stop = scope.on('session/event', (session, event) => { listener(session, event) })
            return () => { stop() }
          },
          seat: self,
          hubUrl: hub.url,
          token: hubToken,
          workspace: options.ownerWorkspace,
          onError: (error: unknown) => {
            companyLogger(ctx, 'company-node').warn(`company-node: owner-answer relay failed: ${String(error)}`)
          },
        }), 'company-node: owner-answer relay')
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
        scope.effect(() => {
          const controller = new AbortController()
          const tick = (): void => {
            void refreshCompanyPulseIfEnabled({
              workspace: options.ownerWorkspace,
              hubUrl: hub.url,
              hubToken,
              signal: controller.signal,
            }).catch((error: unknown) => {
              if (!controller.signal.aborted) {
                companyLogger(ctx, 'company-node').warn(`company-node: pulse refresh failed: ${String(error)}`)
              }
            })
          }
          tick()
          const timer = setInterval(tick, 5000)
          return () => {
            controller.abort()
            clearInterval(timer)
          }
        }, 'company-node: hub pulse refresh')
        scope.effect(() => {
          const flush = (): void => {
            try {
              deliverPendingOwnerAnswers({
                workspace: options.ownerWorkspace,
                deliverOwnerAnswer: (msg, text) => deliverOwnerAnswerNotice(ctx, services, msg, text),
              })
            } catch (error: unknown) {
              companyLogger(ctx, 'company-node').warn(`company-node: pending owner-answer retry failed: ${String(error)}`)
            }
          }
          flush()
          const timer = setInterval(flush, 3000)
          return () => { clearInterval(timer) }
        }, 'company-node: pending owner-answer retry')
        scope.effect(() => {
          let flushing = false
          const flush = (): void => {
            if (flushing) return
            flushing = true
            void flushHubNoticeOutbox({
              workspace: options.ownerWorkspace,
              hubUrl: hub.url,
              hubToken,
            }).then(() => { flushing = false }).catch((error: unknown) => {
              flushing = false
              companyLogger(ctx, 'company-node').warn(`company-node: hub notice outbox flush failed: ${String(error)}`)
            })
          }
          flush()
          const timer = setInterval(flush, 5000)
          return () => { clearInterval(timer) }
        }, 'company-node: hub notice outbox')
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

function deliverOwnerAnswerNotice(
  ctx: Context,
  services: DutyAgentServices,
  message: HubMessageView,
  text = message.body,
): boolean {
  const agent = services.agents.get(message.threadKey as SessionId)
  if (agent === undefined) {
    companyLogger(ctx, 'company-node').warn(
      `company-node: owner-answer notice ${message.id} has no live requester session; queued for retry`,
    )
    return false
  }
  agent.followup(createUserMessage({
    content: [{ type: 'text', text }],
    source: {
      kind: 'company-owner-answer',
      from: message.fromSeat,
      form: 'notice',
      summary: 'owner answered a duty question',
    },
  }))
  return true
}
