/** Host half of the company pack: signoff, workspace doors, cultivation, run bundle, catalog/ledger. */
import { isRelativeEscape } from './lib/shared/path-sanitize.ts'
import { sessionHeaderCwd } from './lib/shared/session-header.ts'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-user-approval'
import type {} from '@deepseek-ai/dsh-api-session-controller/types'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import { pathExists, readHostTextStrict } from './host/fs/safe-file.ts'
import { isAbsolute, join, relative } from 'node:path'
import { registerSignoffTool } from './host/commands/signoff-tool.ts'
import { registerVerdictHashTool } from './host/commands/verdict-hash-tool.ts'
import { registerWorkspaceDoors } from './host/workspace/workspace-doors.ts'
import {
  applyBootstrap,
  backfillWorkspaceRoles,
  planBootstrap,
  resolveContentDir,
} from './host/run-bundle/bootstrap.ts'
import {
  appendUpgradeLog,
  bundleManifestPath,
  planBundleManifest,
  resolvePackMetadata,
  targetWorkspaceWriteBlockReason,
  writeBundleManifest,
} from './host/run-bundle/bundle-manifest.ts'
import { companyWriteBlockReason } from './host/run-bundle/write-gate.ts'
import {
  presentedFromEvent,
  presentedFromSessions,
  type PresentedSessionQuery,
} from './host/ledger/presented-ledger.ts'
import { readCatalogState } from './host/ledger/catalog-state.ts'
import { ensureSecondaryWorkspaceCatalog, regenerateCatalog } from './host/ledger/catalog.ts'
import { registerDeliverablesCommand } from './host/commands/deliverables-command.ts'
import { registerPrdCommand } from './host/commands/prd-command.ts'
import { registerPrdGate } from './host/commands/prd-gate.ts'
import { registerValidateDeliverableTool } from './host/commands/validate-deliverable-tool.ts'
import { registerInitMotionTool } from './host/commands/init-motion-tool.ts'
import { registerCloseMotionTool } from './host/commands/close-motion-tool.ts'
import { registerWorkspaceFence } from './host/fs/workspace-fence.ts'
import { registerCompanySeats } from './host/workspace/company-seats.ts'
import { COMPANY_HUB_TOKEN_ENV, COMPANY_NODE_TOKEN_ENV, registerCompanyNodeProvider } from './host/company-node/provider.ts'
import { syncHubSeatSnapshot } from './host/company-node/hub-seat-sync.ts'
import { registerDutyConsultHost, dutyWorkspacePath, HUB_DUTY_CONSULT_TIMEOUT_MS } from './host/company-node/duty-host.ts'
import { readCollaborationInboxState, updateCollaborationInbox } from './host/company-node/collaboration-inbox-store.ts'
import { recordOutboundConsult, type OutboundConsultEntry } from './lib/company/collaboration-inbox.ts'
import { registerToolOutputSanitizer } from './host/fs/tool-output-sanitizer.ts'
import { registerDutyToolGuard } from './host/delegation/duty-tool-guard.ts'
import { registerNoProgressGate } from './host/delegation/no-progress-gate.ts'
import { registerReqCommand } from './host/commands/req-command.ts'
import { registerDeliveryCommand } from './host/commands/delivery-command.ts'
import { registerSettingsCommand } from './host/commands/settings-command.ts'
import { registerCharterRpc } from './host/run-bundle/charter-rpc.ts'
import { registerStartupSettings } from './host/startup/startup-prompt.ts'
import { createPresetHealth } from './host/startup/preset-health.ts'
import { createClientReadiness } from './host/startup/client-readiness.ts'
import { StartupOptionsWatch } from './host/startup/startup-watch.ts'
import { registerCultivation, type CultivationHostConfig } from './host/cultivation/cultivation.ts'
import { roleLabelFor } from './lib/shared/role-copy.ts'
import { resultLabelFor } from './host/language/company-language.ts'
import { registerHandbook } from './host/prompt/handbook.ts'
import { registerWorkflowContract } from './host/prompt/contracts.ts'
import { registerDelegationContracts } from './host/prompt/delegation-contracts.ts'
import { createCompanyLanguage } from './host/language/company-language.ts'
import { registerLanguagePolicy } from './host/prompt/language-policy.ts'
import { registerTeamSeatGuard } from './host/delegation/team-seat-guard.ts'
import { registerRoleToolDiet } from './host/delegation/tool-diet.ts'
import { registerComplianceGuards } from './host/delegation/compliance-guards.ts'
import { registerSubagentRetry } from './host/delegation/subagent-retry.ts'
import { SUBAGENT_RETRY_SURFACE } from './lib/delegation/retry-policy.ts'
import { registerDelegationTerminal } from './host/delegation/delegation-terminal.ts'
import { registerCompanySessionPulse } from './host/delegation/company-session-pulse.ts'
import {
  createPresentedLedgerOpener,
  ensureLedgerAndSync,
  type PresentedLedgerStore,
  recordLedgerAndSync,
} from './host/ledger/presented-domain.ts'
import { isDangerousRoot } from './host/workspace/dangerous-roots.ts'
import { registerClientDiagnostics } from './host/commands/client-diagnostics.ts'
import { registerCompanyTeamMode } from './host/delegation/company-team-mode.ts'
import { registerWorkflowRuns } from './host/delegation/workflow-runs.ts'
import { exportGovernance, type ExportLedgerSource } from './host/ledger/governance-export.ts'
import { prepareCompanyRuntime } from './host/run-bundle/runtime-guard.ts'
import { readCompanyLeaseStatus } from './host/run-bundle/lease.ts'
import { validateHostConfig } from './host/run-bundle/config.ts'
import { companyLogger, installCompanyHostLogger } from './host/logging/host-observability.ts'
import { staleWorkspacePaths, staleWorkspacePathsFromRegistry, type WorkspaceRegistryLike } from './host/workspace/workspace-registry.ts'
import { canonicalPath, hasSafeCompanyRoot } from './host/run-bundle/paths.ts'
import { resolveCompanySessionRoot } from './host/workspace/session-company-root.ts'
import { errorMessage } from './lib/shared/error-message.ts'

type MaybeLogger = { readonly info?: (msg: string) => void; readonly warn?: (msg: string) => void }

/** Minimal test Context mocks may omit `logger`; preserve optional runtime logging without unsafe casts. */
function logHost(ctx: { readonly logger?: MaybeLogger }, level: 'info' | 'warn', message: string): void {
  ctx.logger?.[level]?.(message)
}

function entryPathOf(entry: { readonly path?: unknown } | null | undefined): string {
  return typeof entry?.path === 'string' ? entry.path : ''
}

/** Host half registers tools, approval and the cultivation command family. */
export const inject = ['tools', 'approval', 'commands', 'workspaceRegistry']

/** Host plugin configuration combining cultivation root and handbook preset exclusions. */
export type HostConfig = CultivationHostConfig & {
  /** 覆盖不注入公司手册的 preset id（默认 = `handbook.ts` 按 `NON_ROLE_PRESETS` 派生的非角色 preset）。 */
  readonly handbookSkipPresets?: readonly string[]
}

/**
 * Host plugin body. Workspace is resolved at boot from env/cwd/saved; no launcher/TTY.
 * If no workspace is known, the app stays usable but company data is blocked until the user
 * opens a session in a workspace (the native DSH picker path) and the host is restarted/activated.
 */
export async function apply(ctx: Context, config: HostConfig = {}): Promise<void> {
  validateHostConfig(config)
  // 常驻 Cordis exporter（levels: { default: 2 }）：在 prepareCompanyRuntime 前挂载，确保启动告警与运行期 warn 全部进环与 company-host.log。
  const hostLog = installCompanyHostLogger(ctx, resolveDshHome())
  // DSH 0.2.2 D2-Host：仅为 6 个公司高管根会话在 startup 精准开启 Agent Teams 模式。
  registerCompanyTeamMode(ctx)
  // BUG-044 修复：后台 workflow run 的 durable 视图（job 注册表随进程死，run 记录不死）。
  registerWorkflowRuns(ctx)

  const runtime = prepareCompanyRuntime(ctx)
  const startupHubToken = process.env[COMPANY_HUB_TOKEN_ENV]
  if (!runtime.dataBlocked && runtime.workspace !== '' && startupHubToken !== undefined) {
    try {
      await syncHubSeatSnapshot({ workspace: runtime.workspace, token: startupHubToken, timeoutMs: 3000 })
    } catch (error) {
      companyLogger(ctx, 'company-node').warn(`company-pack: seat snapshot sync failed: ${String(error)}`)
    }
  }
  const companySeats = registerCompanySeats(ctx, runtime.workspace)
  const outboundConsults = new Map<string, OutboundConsultEntry>()
  ctx.inject(['subagents'], (scope) => {
    registerCompanyNodeProvider(scope.subagents, {
      seats: companySeats,
      token: () => process.env[COMPANY_NODE_TOKEN_ENV],
      hubToken: () => process.env[COMPANY_HUB_TOKEN_ENV],
      // BUG-921：provider 默认 120s 会 cancel 30 分钟预算的值班回合——hub 模式传对齐后的 timeout。
      ...(companySeats.hub === undefined ? {} : { timeoutMs: HUB_DUTY_CONSULT_TIMEOUT_MS + 60_000 }),
      onOutboundConsult: (entry) => {
        outboundConsults.delete(entry.consultId)
        outboundConsults.set(entry.consultId, entry)
        if (outboundConsults.size > 500) {
          const oldest = outboundConsults.keys().next().value
          if (oldest !== undefined) outboundConsults.delete(oldest)
        }
        if (!runtime.dataBlocked && runtime.workspace !== '') {
          try {
            updateCollaborationInbox(runtime.workspace, current => recordOutboundConsult(current, entry))
          } catch (error) {
            companyLogger(ctx, 'company-node').warn(`company-pack: outbound consult persistence failed: ${String(error)}`)
          }
        }
      },
    })
  })
  if (!runtime.dataBlocked) {
    registerDutyConsultHost(ctx, {
      self: companySeats.self,
      dshHome: runtime.dshHome,
      ownerWorkspace: runtime.workspace,
      ...(companySeats.hub === undefined ? {} : { hub: companySeats.hub }),
      ...(process.env[COMPANY_HUB_TOKEN_ENV] === undefined ? {} : { hubToken: process.env[COMPANY_HUB_TOKEN_ENV] }),
      ...(companySeats.tier1Scope === undefined ? {} : { tier1Scope: companySeats.tier1Scope }),
      isOutboundConsult: (query) => {
        const live = outboundConsults.get(query.consultId)
        if (live !== undefined) {
          return live.toSeat === query.fromSeat && live.threadKey === query.threadKey
        }
        if (runtime.workspace === '') return false
        const state = readCollaborationInboxState(runtime.workspace)
        if (state.kind !== 'ok') return false
        return (state.snapshot.outboundConsults ?? []).some(entry => (
          entry.consultId === query.consultId
          && entry.toSeat === query.fromSeat
          && entry.threadKey === query.threadKey
        ))
      },
    })
  }
  hostLog.setWorkspace(runtime.workspace)
  companyLogger(ctx, 'workspace').info(
    `company-pack: workspace=${runtime.workspace || '(unset)'} source=${runtime.source} dataBlocked=${String(runtime.dataBlocked)}`,
  )
  const language = createCompanyLanguage(ctx)
  // preset 挂载健康面（dim10）：软件 registry 就绪后点名 broken，UI 吞错时仍可诊断。
  const presetHealth = createPresetHealth(ctx)
  presetHealth.start()
  const clientReadiness = createClientReadiness(ctx)
  // 工具描述/回执随公司语言（BUG-367）：必须在 language 之后注册。
  const hubCollaboration = companySeats.self !== undefined
    && companySeats.hub !== undefined
    && startupHubToken !== undefined
    && startupHubToken.trim() !== ''
    ? {
      self: companySeats.self,
      hubUrl: companySeats.hub.url,
      hubToken: startupHubToken,
    }
    : undefined
  registerSignoffTool(ctx, {
    language,
    workspace: runtime.workspace,
    ...(hubCollaboration === undefined ? {} : { hubCollaboration }),
  })
  const workspace = runtime.workspace
  const hasWorkspace = workspace !== ''
  const dataBlocked = runtime.dataBlocked || !hasWorkspace
  const blockedReason = runtime.blockedReason
    ?? (hasWorkspace ? undefined : '未指定 workspace（DSH_COMPANY_HOME 为空，cwd 不是可用项目目录，也没有已保存选择）')
  const blockedReasonEn = runtime.blockedReasonEn
    ?? (hasWorkspace ? undefined : 'No workspace specified (DSH_COMPANY_HOME is empty, cwd is not a usable project directory, and no saved selection exists)')
  // exactOptionalPropertyTypes：可选属性不能显式传 undefined，只在有原因时展开。
  const blockedFields = {
    ...(blockedReason === undefined ? {} : { blockedReason }),
    ...(blockedReasonEn === undefined ? {} : { blockedReasonEn }),
  }
  registerVerdictHashTool(ctx, { workspace, dataBlocked, ...blockedFields, language })

  const ledgerForWorkspace = !runtime.dataBlocked
    ? createPresentedLedgerOpener(ctx, runtime.dshHome)
    : undefined
  const ledgerStorePromise: Promise<PresentedLedgerStore> | undefined =
    hasWorkspace && ledgerForWorkspace !== undefined
      ? ledgerForWorkspace(workspace)
      : undefined

  const exportNow = (ledger?: ExportLedgerSource, targetWorkspace: string = workspace): void => {
    if (runtime.dataBlocked || companyWriteBlockReason() !== null || targetWorkspace === '') return
    try {
      const result = exportGovernance({
        dshHome: runtime.dshHome,
        workspace: targetWorkspace,
        ...(ledger === undefined ? {} : { ledger }),
      })
      for (const warning of result.warnings) logHost(ctx, 'warn', `company-pack：治理导出：${warning}`)
    } catch (error) {
      logHost(ctx, 'warn', `company-pack 治理导出跳过（不影响运行）：${errorMessage(error)}`)
    }
  }

  registerCultivation(
    ctx,
    hubCollaboration === undefined ? config : { ...config, hubCollaboration },
    hasWorkspace ? workspace : undefined,
    dataBlocked,
    blockedReason,
    role => roleLabelFor(role, language.current()),
    result => resultLabelFor(result, language.current()),
    (zhText, enText) => language.text(zhText, enText),
    language,
    blockedReasonEn,
  )
  const contentDir = resolveContentDir(import.meta.url)
  const startupWatch = new StartupOptionsWatch({ contentDir, logger: ctx.logger })
  // 组合测试的最小 ctx 替身可能没有 effect；真实 Cordis 有。缺失时 watcher 随进程退出回收。
  if (typeof ctx.effect === 'function') ctx.effect(() => () => { startupWatch.dispose() })
  registerHandbook(ctx, contentDir, hasWorkspace ? workspace : undefined,
    // 默认跳过集合由 handbook.ts 按 NON_ROLE_PRESETS 派生（不在这里写 ID 白名单）；
    // 部署配置只作覆盖旋钮（BUG-047）。
    config.handbookSkipPresets === undefined ? {} : { skipPresets: config.handbookSkipPresets })
  // 不按 hasWorkspace 门控：boot 无 workspace 时之后在会话 cwd 里设的策略也要生效（BUG-089）。
  registerStartupSettings(ctx, workspace, { contentDir, watch: startupWatch, writable: !dataBlocked, language })
  registerLanguagePolicy(ctx, language)
  registerWorkflowContract(ctx, contentDir, { workflowPresets: ['vp-eng'] })
  registerDelegationContracts(ctx, contentDir)
  // BUG-072：support preset 作为 root 时 vendor 仍给 Lead 工具面；产品侧用 per-agent guard 拒组队。
  registerTeamSeatGuard(ctx)
  // Eval Wave 4 Slice 4A/4B：按角色依赖完整图裁剪零调用全局工具（tools.restrict），并将越权代笔/缺MRD/越编拉人红线下沉至 monotonic tools.guard()。
  registerRoleToolDiet(ctx)
  registerComplianceGuards(ctx, { workspace, methodsDir: join(runtime.dshHome, 'company', 'methods') })
  // 注册面/深度只从 SUBAGENT_RETRY_SURFACE 读（= 各 preset 通用 subagent 行的 maxDepth；
  // 模型 retrySurface() 同源，parity spec 钉着）；这里不再写第二份 preset 列表（BUG-045/049）。
  registerSubagentRetry(ctx, { surface: SUBAGENT_RETRY_SURFACE, language: { text: (zhText, enText) => language.text(zhText, enText) } })
  registerDelegationTerminal(ctx)
  registerCompanySessionPulse(ctx)
  registerClientDiagnostics(ctx, runtime.dshHome, {
    language,
    presetHealth,
    workspace,
    dataBlocked,
    hostLog,
    clientReadiness,
    leaseStatus: () => readCompanyLeaseStatus(runtime.dshHome),
    ...blockedFields,
  })
  clientReadiness.start()

  registerDeliverablesCommand(ctx, {
    dataBlocked: runtime.dataBlocked,
    ...blockedFields,
    workspace,
    ...(ledgerForWorkspace === undefined ? {} : { ledgerStoreFor: ledgerForWorkspace }),
    ...(hubCollaboration === undefined ? {} : { hubCollaboration }),
    exportNow,
    language,
  })
  registerPrdCommand(ctx, { dataBlocked, ...blockedFields, workspace, language })
  // 交付闸门：present 前串联 `/prd check` + `/req check` + `/delivery check`（BUG-421；旧动议按 numbering 标记豁免）。
  registerPrdGate(ctx, { contentDir, text: (zhText, enText) => language.text(zhText, enText) })
  registerValidateDeliverableTool(ctx, { contentDir, workspace, language })
  registerInitMotionTool(ctx, { contentDir, workspace, dataBlocked, ...blockedFields, language })
  registerCloseMotionTool(ctx, { contentDir, workspace, dataBlocked, ...blockedFields, language })
  // 工作区读围栏（BUG-429）：DSH 的 fs 沙箱只围写，公司角色的「不出工作区」得有人兑现。
  registerWorkspaceFence(ctx, { contentDir, workspace })
  registerDutyToolGuard(ctx, {
    ...(companySeats.self === undefined ? {} : { self: companySeats.self }),
    dutyWorkspace: dutyWorkspacePath(runtime.dshHome),
    tier1Scope: runtime.dataBlocked ? 'consult-only' : (companySeats.tier1Scope ?? 'consult-only'),
  })
  registerToolOutputSanitizer(ctx)
  registerNoProgressGate(ctx)
  registerReqCommand(ctx, { dataBlocked, ...blockedFields, workspace, contentDir, language })
  registerDeliveryCommand(ctx, { dataBlocked, ...blockedFields, workspace, contentDir, language })
  registerSettingsCommand(ctx, {
    workspace, dataBlocked, ...blockedFields, contentDir,
    text: (zhText, enText) => language.text(zhText, enText),
    language: { current: () => language.current(), subscribe: listener => language.subscribe(listener) },
    ...(hubCollaboration === undefined ? {} : { hubCollaboration }),
    // 写后重派生 + 按新指针重布 watcher（BUG-082）；不走命令自己再 import 一份刷新逻辑。
    refreshOptions: (target) => {
      try {
        startupWatch.sync(target)
      } catch (error) {
        logHost(ctx, 'warn', `company-pack：启动策略选项刷新跳过（不影响写入）：${errorMessage(error)}`)
      }
    },
  })
  registerCharterRpc(ctx, {
    workspace,
    dataBlocked,
    ...blockedFields,
  })

  const syncSecondaryCompanyWorkspace = async (targetPath: string): Promise<void> => {
    if (runtime.dataBlocked || companyWriteBlockReason() !== null) return
    const cwd = canonicalPath(targetPath)
    if (cwd === '' || cwd === workspace || isDangerousRoot(cwd)) return
    if (!hasSafeCompanyRoot(cwd, true)) return
    const secondaryBlock = targetWorkspaceWriteBlockReason(cwd, import.meta.url)
    if (secondaryBlock !== null) {
      logHost(ctx, 'warn', `company-pack: secondary workspace ${cwd} skipped (${secondaryBlock.en})`)
      return
    }
    try {
      const backfill = backfillWorkspaceRoles(resolveContentDir(import.meta.url), cwd)
      if (backfill.result.created.length > 0) {
        logHost(ctx, 'info', `company-pack：workspace ${cwd} 编制已按 pack 补齐（${backfill.result.created.join('、')}）`)
        process.stderr.write(`dsh: company-pack：workspace ${cwd} 编制已按 pack 补齐（${backfill.result.created.join('、')}）\n`)
      }
    } catch (error) {
      logHost(ctx, 'warn', `company-pack：workspace ${cwd} 编制补齐跳过（不影响运行）：${errorMessage(error)}`)
    }
    if (readCatalogState(cwd).status === 'missing') {
      if (ledgerForWorkspace !== undefined) {
        try {
          const store = await ledgerForWorkspace(cwd)
          await ensureLedgerAndSync(store, (boot) => {
            if (boot.warning !== undefined) logHost(ctx, 'warn', `company-pack: ${boot.warning}`)
            ensureSecondaryWorkspaceCatalog(ctx.logger, cwd, workspace, boot.ledger)
          })
        } catch (error) {
          logHost(ctx, 'warn', `company-pack: workspace ${cwd} secondary catalog skipped (${errorMessage(error)})`)
        }
      } else {
        ensureSecondaryWorkspaceCatalog(ctx.logger, cwd, workspace)
      }
    }
    try {
      startupWatch.sync(cwd)
    } catch (error) {
      logHost(ctx, 'warn', `company-pack: workspace ${cwd} startup-options sync skipped (${errorMessage(error)})`)
    }
  }

  // oxlint-disable-next-line typescript/no-misused-promises -- Cordis ctx.parallel('api-session/added') awaits returned listener promises
  ctx.on('api-session/added', (summary) => {
    // 只处理根会话：subagent 与 sidechat('side') 是派生子会话，跳过公司盘的二次初始化/告警。
    if (summary.origin === 'subagent' || summary.origin === 'side') return
    if (runtime.dataBlocked) return
    if (typeof summary.cwd !== 'string' || summary.cwd === '') return
    const cwd = canonicalPath(summary.cwd)
    if (hasWorkspace) {
      const rel = relative(workspace, cwd)
      if (rel !== '' && (isRelativeEscape(rel) || isAbsolute(rel))) {
        logHost(ctx, 'warn', `company-pack：会话 ${String(summary.sessionId)} 的 cwd ${cwd} 不在 workspace ${workspace}；`
          + '页签/身份会显示「非公司盘 / 身份未配置」，公司数据命令会拒绝写入')
      } else if (rel !== '') {
        logHost(ctx, 'warn', `company-pack：会话 ${String(summary.sessionId)} 的 cwd ${cwd} 在 workspace 子目录，不是根 ${workspace}；`
          + '公司数据（培养记录/方法层/成品目录）只在 workspace 根生效，请以 workspace 根开新会话')
      }
    }
    // 非默认公司盘也可能带 .dsh-company（历史 workspace / 排练盘）。它在被公司会话使用前补齐编制、catalog 与 startup-options（BUG-471 / BUG-474 / BUG-508）。
    return syncSecondaryCompanyWorkspace(cwd)
  })

  registerWorkspaceDoors(ctx)

  if (hasWorkspace && !runtime.dataBlocked) {
    ensureRunBundle(ctx, workspace, runtime.dshHome, runtime.bundleState)
    // 浏览器面板的下拉选项来自内容包：boot 时派生一次，并按 wiki 指针布新鲜度哨（BUG-082）。
    try {
      startupWatch.sync(workspace)
    } catch (error) {
      logHost(ctx, 'warn', `company-pack：启动策略选项派生跳过（不影响运行）：${errorMessage(error)}`)
    }
    const registration = registerWorkspace(ctx, workspace)
    if (registration !== undefined) await registration
  }

  if (ledgerStorePromise !== undefined) {
    void initializeCatalog(ctx, workspace, ledgerStorePromise, exportNow)
      .catch((error: unknown) => { logHost(ctx, 'warn', `company-pack：成品目录初始化失败（不影响运行）：${errorMessage(error)}`) })
  }

  const resolveEventWorkspace = (session: unknown): string => {
    const cwd = sessionHeaderCwd(session as { readonly header?: { readonly cwd?: unknown } } | undefined)
    // BUG-706：事件锚点只认可信公司盘根（启动盘 / bundle 盘根 / 已初始化盘）；
    // 子目录自造 `.dsh-company` 不得劫持真盘的 presented 事件。
    const resolution = resolveCompanySessionRoot({
      ...(cwd !== undefined ? { cwd } : {}),
      ...(hasWorkspace ? { bootWorkspace: workspace } : {}),
    })
    return resolution.root ?? ''
  }

  ctx.on('session/event', (session, event) => {
    if ((event as { type?: unknown }).type !== 'deliverables/presented') return
    if (runtime.dataBlocked || companyWriteBlockReason() !== null || ledgerForWorkspace === undefined) return
    const targetWorkspace = resolveEventWorkspace(session)
    if (targetWorkspace === '') return
    const targetBlock = targetWorkspaceWriteBlockReason(targetWorkspace, import.meta.url)
    if (targetBlock !== null) {
      logHost(ctx, 'warn', `company-pack: deliverables/presented skipped on blocked target workspace (${targetBlock.en})`)
      return
    }
    try {
      const observed = presentedFromEvent(event, targetWorkspace)
      if (observed.paths.size === 0 && observed.slugs.size === 0) return
      void ledgerForWorkspace(targetWorkspace).then(async (store) => {
        if (companyWriteBlockReason() !== null || targetWorkspaceWriteBlockReason(targetWorkspace, import.meta.url) !== null) return
        const recorded = await recordLedgerAndSync(store, observed, (ledger) => {
          if (companyWriteBlockReason() !== null) return
          const regenerated = regenerateCatalog(targetWorkspace, ledger)
          for (const warning of regenerated.warnings) logHost(ctx, 'warn', `company-pack：present 投影跳过坏形状：${warning}`)
          exportNow(store, targetWorkspace)
        })
        if (recorded.ledger === undefined) {
          logHost(ctx, 'warn', `company-pack 成品目录 present 投影未写账本（${recorded.warning ?? '未知原因'}）`)
          return
        }
      }).catch((error: unknown) => {
        logHost(ctx, 'warn', `company-pack 成品目录 present 投影跳过（不影响运行）：${errorMessage(error)}`)
      })
    } catch (error) {
      logHost(ctx, 'warn', `company-pack 成品目录 present 投影跳过（不影响运行）：${errorMessage(error)}`)
    }
  })

  // 搬家指针体检：DSH 的 workspace 登记存绝对路径，搬 home 后不会自动迁移。
  try {
    if (!runtime.dataBlocked) {
      const report = (stale: readonly string[]): void => {
        if (stale.length === 0) return
        const warning = `company-pack：DSH workspace 登记里有 ${String(stale.length)} 条路径已不存在（${stale.join('、')}）；`
          + '搬 home/改名后请在侧栏重新添加工作区，旧 session 仍在旧路径下；本包不自动改 DSH 的登记。'
        logHost(ctx, 'warn', warning)
        process.stderr.write(`dsh: ${warning}\n`)
      }
      const injectRaw: unknown = Reflect.get(ctx, 'inject')
      if (typeof injectRaw === 'function') {
        const injectFn = injectRaw as (deps: readonly string[], callback: (scoped: Context) => void) => unknown
        injectFn.call(ctx, ['workspaceRegistry'], (scoped) => {
          const registry = readObjectService(scoped, 'workspaceRegistry') as WorkspaceRegistryLike | undefined
          if (registry !== undefined) {
            report(staleWorkspacePathsFromRegistry(registry, pathExists))
            for (const entry of registry.list()) {
              const entryPath = entryPathOf(entry)
              if (entryPath !== '' && pathExists(entryPath)) {
                void syncSecondaryCompanyWorkspace(entryPath)
              }
            }
          }
        })
      } else {
        const registryPath = join(runtime.dshHome, 'storages/workspace.json')
        if (pathExists(registryPath)) report(staleWorkspacePaths(JSON.parse(readHostTextStrict(registryPath)), pathExists))
      }
    }
  } catch (error) {
    logHost(ctx, 'warn', `company-pack workspace 登记体检跳过（不影响运行）：${errorMessage(error)}`)
  }
}

/** 初始化 run bundle 目录/状态 + v3 身份。没有 workspace 时调用方已跳过。 */
function ensureRunBundle(
  ctx: Context,
  workspace: string,
  dshHome: string,
  bundleState: ReturnType<typeof prepareCompanyRuntime>['bundleState'],
): void {
  try {
    const contentDir = resolveContentDir(import.meta.url)
    const plan = planBootstrap(contentDir, workspace)
    if (plan.error !== undefined) {
      logHost(ctx, 'warn', `company-pack run bundle 初始化跳过：${plan.error}`)
    } else {
      // 类型相关 seed 缺/未知 productType：不猜类型播种，但其余状态照常补缺（BUG-063）。
      for (const warning of plan.warnings) logHost(ctx, 'warn', `company-pack：${warning}`)
      const result = applyBootstrap(plan)
      if (result.created.length > 0) {
        logHost(ctx, 'info', `company-pack：run bundle 已初始化 ${workspace}/.dsh-company（新建 ${String(result.created.length)} 件）`)
      }
      // 编制漂移：包升级可能新增角色（如 0.9.0 的 CMO）；planBootstrap 只补缺件、不改既有 org/owners，
      // 这里把缺失角色的部门节/归属行也补上（只补缺，不覆盖用户内容）。
      const backfill = backfillWorkspaceRoles(contentDir, workspace)
      if (backfill.result.created.length > 0) {
        const drift = backfill.plan.drift
        const detail = [
          drift.missingCharter.length > 0 ? `章程 ${drift.missingCharter.join('/')}` : '',
          drift.missingOrg.length > 0 ? `编制 ${drift.missingOrg.join('/')}` : '',
          drift.missingOwners.length > 0 ? `归属 ${drift.missingOwners.join('/')}` : '',
        ].filter(Boolean).join('；')
        logHost(ctx, 'info', `company-pack：workspace 编制已按 pack 补齐（${detail}）`)
      }
    }
    const pack = resolvePackMetadata(import.meta.url)
    const manifestPlan = planBundleManifest({ dshHome, workspace, pack })
    if (manifestPlan.error !== undefined) {
      logHost(ctx, 'warn', `company-pack run bundle 身份未更新：${manifestPlan.error}`)
      return
    }
    const written = writeBundleManifest(manifestPlan)
    if (written.created || written.upgraded) {
      const action = written.upgraded ? 'v2→v3' : 'v3'
      logHost(ctx, 'info', `company-pack：run bundle 身份已写入（${bundleManifestPath(workspace)}；${action}）`)
      if (written.fallback !== undefined) {
        const warning = `company-pack：manifest 首建不支持 hard link（${written.fallback} 回退，非原子发布）；${bundleManifestPath(workspace)}`
        logHost(ctx, 'warn', warning)
        process.stderr.write(`dsh: ${warning}\n`)
      }
      try {
        const stateSnapshot: { readonly status?: string } | undefined = bundleState
        appendUpgradeLog(workspace, `run bundle identity ${action}; pack ${pack.version}; previous ${stateSnapshot?.status ?? 'missing'}`)
      } catch (logError: unknown) {
        // intentional-fallback: upgrade log is best-effort and must not block boot
        logHost(ctx, 'warn', `company-pack upgrade log write skipped: ${errorMessage(logError)}`)
      }
    }
  } catch (error) {
    logHost(ctx, 'warn', `company-pack run bundle 初始化跳过（不影响运行）：${errorMessage(error)}`)
  }
}

/**
 * 登记 workspace；失败只告警，不连累 boot。
 * 生产：导出的 `inject` 已声明 workspaceRegistry，loader 等它就绪后才运行 apply；
 * 返回 Promise 让 Web readiness 等到登记完成（前轮探针同形）。
 * 测试/无 registry 组合：属性访问不到就跳过，返回 undefined。
 */
function readObjectService(target: object, key: string): object | undefined {
  const raw: unknown = Reflect.get(target, key)
  return raw !== null && typeof raw === 'object' ? raw : undefined
}

function registerWorkspace(ctx: Context, workspace: string): Promise<void> | undefined {
  let registry: { create(path: string): Promise<{ id: string; path: string }> } | undefined
  try {
    const candidate = readObjectService(ctx, 'workspaceRegistry')
    registry = candidate !== undefined && typeof Reflect.get(candidate, 'create') === 'function'
      ? candidate as { create(path: string): Promise<{ id: string; path: string }> }
      : undefined
  } catch {
    registry = undefined
  }
  if (registry === undefined) return undefined
  return registry.create(workspace)
    .then((registered) => { logHost(ctx, 'info', `company-pack：workspace 已登记 ${registered.id} @ ${registered.path}`) })
    .catch((error: unknown) => { logHost(ctx, 'warn', `company-pack：workspace 登记失败（不影响启动）：${errorMessage(error)}`) })
}

/** 初始化成品目录 + presented 账本；缺失时后台回扫会话。 */
async function initializeCatalog(
  ctx: Context,
  workspace: string,
  storePromise: Promise<PresentedLedgerStore>,
  exportNow: (ledger?: ExportLedgerSource) => void,
): Promise<void> {
  const store = await storePromise
  if (!pathExists(workspace)) return
  const catalogState = readCatalogState(workspace)
  if (catalogState.status === 'corrupt' || catalogState.status === 'unsupported') {
    logHost(ctx, 'warn', `company-pack：成品目录 ${catalogState.status === 'unsupported' ? `schema ${String(catalogState.schema)} 高于本包支持` : `损坏（${catalogState.error}）`}；`
      + '已按盘上 meta/final 重建派生索引（presented 以审计账本为准）')
  }
  const { bootstrap } = await ensureLedgerAndSync(store, (boot) => {
    if (boot.warning !== undefined) logHost(ctx, 'warn', `company-pack：${boot.warning}`)
    const result = regenerateCatalog(workspace, boot.ledger)
    for (const warning of result.warnings) logHost(ctx, 'warn', `company-pack：成品目录跳过坏形状：${warning}`)
    if (result.written) logHost(ctx, 'info', `company-pack：成品目录已生成（${result.path}）`)
    exportNow(store)
    return result
  })
  if (!bootstrap.needsScan) return
  const scan = async (query: PresentedSessionQuery): Promise<void> => {
    try {
      const observed = await presentedFromSessions(query, workspace, AbortSignal.timeout(30_000))
      const recorded = await recordLedgerAndSync(store, observed, (ledger) => {
        const regenerated = regenerateCatalog(workspace, ledger)
        for (const warning of regenerated.warnings) logHost(ctx, 'warn', `company-pack：presented 回扫跳过坏形状：${warning}`)
        exportNow(store)
        if (regenerated.written) {
          logHost(ctx, 'info', `company-pack：presented 回扫完成（扫 ${String(observed.scanned)} 会话 / 失败 ${String(observed.failed)}）`)
        }
        return regenerated
      })
      if (recorded.ledger === undefined) {
        logHost(ctx, 'warn', `company-pack：presented 回扫结果未写账本（${recorded.warning ?? '未知原因'}）`)
        return
      }
    } catch (error) {
      logHost(ctx, 'warn', `company-pack：presented 回扫跳过（不影响运行）：${errorMessage(error)}`)
    }
  }
  const injectRaw: unknown = Reflect.get(ctx, 'inject')
  if (typeof injectRaw === 'function') {
    const injectFn = injectRaw as (deps: readonly string[], callback: (scoped: Context) => void) => unknown
    injectFn.call(ctx, ['sessionQuery'], (scoped) => {
      const query = readObjectService(scoped, 'sessionQuery') as PresentedSessionQuery | undefined
      if (query !== undefined) void scan(query)
    })
  } else if (typeof ctx.get === 'function') {
    const rawQuery: unknown = ctx.get('sessionQuery')
    if (rawQuery !== null && typeof rawQuery === 'object') void scan(rawQuery as PresentedSessionQuery)
  }
}
