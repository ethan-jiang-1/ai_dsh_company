/**
 * 公司手册注入（2026-11-01 v3）。
 *
 * 手册是**只读产品内容**，住 pack 的 `content/AGENTS.md`；不再 seed 到 workspace，也不依赖
 * `agent-instructions` 的同目录候选。这里在 agent 创建时把手册注册成 system prompt section
 * （agent 作用域），并给出：
 * - 只读内容目录绝对路径（`<company-content>` 占位符的解析）；
 * - `.dsh-company/overrides/` 的优先规则（用户要改模板/手册时）。
 *
 * 注意：`agent-instructions` 仍保留，用来加载**用户项目自己的** `AGENTS.md`/`CLAUDE.md`；
 * 本 section 是公司手册，两者不混。
 */
import type { Context } from '@deepseek-ai/cordis'
import { pathExists, readHostTextStrict } from '../fs/safe-file.ts'
import { join } from 'node:path'
import { startupWorkspace } from '../../lib/startup/startup-settings.ts'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { readCompanyFile } from '../run-bundle/company-root.ts'
import { injectEachAgent } from '../run-bundle/for-each-agent.ts'
import { resolveCompanySessionRoot } from '../workspace/session-company-root.ts'
import { cordisGetService } from '../shared/cordis-introspect.ts'

export const HANDBOOK_SECTION = 'company:handbook'
export const GOVERNANCE_INVARIANTS_CONTEXT = 'company:governance-invariants'
/** 注入预算：build gate 核 `content/AGENTS.md` 字节数；运行时超限只告警，不静默截断。 */
export const HANDBOOK_MAX_BYTES = 32_768

/**
 * Dynamic compaction-durable governance reminder registered via `systemPrompt.context`
 * (`required: true`, `order: 900`, `interpolate: false`). Kept concise and plain English so
 * runtime re-emission after context compaction adds negligible token overhead and zero CJK bloat.
 */
export function governanceInvariantsText(): string {
  return [
    'Company governance invariants (survive context compaction; authoritative throughout this session):',
    '- Stay strictly inside the bound company workspace (or explicitly whitelisted read-only content/methods/wiki roots); never read or write outside-workspace files or host-owned instruction/bundle/override/startup files.',
    '- Respect deliverable ownership: only CEO writes `final.md`; write only your own role draft under `.dsh-company/deliverables/<slug>/drafts/`; VP-Eng must not write `drafts/prd.md` before `drafts/mrd.md` exists.',
    '- CEO delegates only to roles active on `.dsh-company/kb/org.md` via named VP tools (`vp_eng`, `vp_sales`, `vp_cmo`, `coo`, `cfo`) and must not impersonate company functions through generic subagents.',
    '- Before calling `present`, ensure deliverables satisfy host quality gates (PRD, REQ, and delivery checks enforced by `present`) and fix any rejection diagnostics before retrying.',
  ].join('\n')
}

interface AgentLike {
  readonly ctx: Context
  readonly session?: { readonly header?: { readonly cwd?: string } }
}

export interface HandbookInjection {
  readonly text: string
  readonly source: string
  readonly bytes: number
  readonly warning?: string
}

/** 读手册：workspace override 优先（经安全读面拒绝 symlink/目录/越界），否则 pack content。 */
export function readHandbook(contentDir: string, workspace?: string): HandbookInjection {
  const defaultSource = join(contentDir, 'AGENTS.md')
  const overrideRel = `${RUN_BUNDLE_PATHS.overrides}/AGENTS.md`
  const overrideRead = workspace === undefined ? undefined : readCompanyFile(workspace, overrideRel)
  const useOverride = overrideRead?.kind === 'text'
  const source = useOverride && workspace !== undefined
    ? join(workspace, overrideRel)
    : defaultSource
  const raw = useOverride
    ? overrideRead.text
    : (pathExists(defaultSource) ? readHostTextStrict(defaultSource) : '')
  const warning = overrideRead?.kind === 'unsafe'
    ? `company-pack：忽略不安全的公司手册覆盖 ${overrideRel}（${overrideRead.reason}），回退默认手册`
    : undefined
  // contentDir 随单次 bundle 安装路径固定，会话多轮间保持稳定（保 KV 前缀缓存）；头部位置同步受 replay 录制锚定。
  const text = [
    `Company content (read-only): ${contentDir}`,
    'When a role or skill says `<company-content>/...`, read that absolute path.',
    'Pack-relative paths like `content/...` in skills and content resolve against this same directory.',
    'If `.dsh-company/overrides/...` exists, prefer the override for templates/charters/handbook.',
    '',
    raw,
  ].join('\n')
  return {
    text,
    source,
    bytes: Buffer.byteLength(text, 'utf8'),
    ...(warning === undefined ? {} : { warning }),
  }
}

/**
 * 给每个 agent 注册公司手册 section；agent 作用域，unload/dispose 时释放。
 *
 * 非公司角色（worker family 执行手 + 质量环能力档 producer/verifier）按 brief/任务书干活，
 * 不应被注入角色/汇报线/编制手册。默认跳过**整张非角色表**（`NON_ROLE_PRESETS`，与模型
 * `handbookSkipPresets()` 同源），不按单个 ID 白名单——新增非角色 preset 自动继承；
 * `skipPresets` 只作部署覆盖旋钮。
 * @param ctx - Host 上下文。
 * @param contentDir - pack 的 `content/`。
 * @param workspace - 当前 workspace（可选；用于 override 与内容目录提示）。
 * @param options - `skipPresets`：覆盖默认跳过集合的 preset id。
 */
function warnHandbook(ctx: { readonly logger?: { readonly warn?: (msg: string) => void } }, message: string): void {
  ctx.logger?.warn?.(message)
}

export function registerHandbook(
  ctx: Context,
  contentDir: string,
  workspace?: string,
  options: { readonly skipPresets?: readonly string[] } = {},
): void {
  // 启动期基线：只用于「会话没有 cwd」的兼容兜底与预算告警；每个 agent 创建时按自己的
  // 公司盘根重新解析 override（BUG-683：启动盘 override 绝不跨工作区注入）。
  const bootHandbook = readHandbook(contentDir, workspace)
  if (bootHandbook.warning !== undefined) {
    warnHandbook(ctx, bootHandbook.warning)
  }
  if (bootHandbook.bytes > HANDBOOK_MAX_BYTES) {
    warnHandbook(ctx, `company-pack：公司手册 ${String(bootHandbook.bytes)}B 超过注入预算 ${String(HANDBOOK_MAX_BYTES)}B；`
      + 'handbook-budget 门禁会红；运行时仍注入全文，不静默截断')
  }
  const warned = new Set<string>()
  const warnOnce = (message: string): void => {
    if (warned.has(message)) return
    warned.add(message)
    warnHandbook(ctx, message)
  }
  // 默认按公司角色白名单过滤（BUG-470）：非角色 support 与 standard/第三方 preset 均不注入；显式 skipPresets 仍覆盖之。
  const explicitSkip = options.skipPresets === undefined ? undefined : new Set(options.skipPresets)
  injectEachAgent<AgentLike>(
    ctx,
    ['systemPrompt'],
    (scope, agent) => {
      // BUG-683：按 agent 自己的会话盘根解析 override（`startupWorkspace` 是 header.cwd 的唯一 seam）。
      const agentCwd = startupWorkspace('', agent)
      const resolution = resolveCompanySessionRoot({
        ...(agentCwd === '' ? {} : { cwd: agentCwd }),
        ...(workspace === undefined ? {} : { bootWorkspace: workspace }),
      })
      const handbook = agentCwd === ''
        ? bootHandbook
        : (resolution.root === undefined ? readHandbook(contentDir) : readHandbook(contentDir, resolution.root))
      if (handbook.warning !== undefined) warnOnce(handbook.warning)
      scope.systemPrompt.section({
        name: HANDBOOK_SECTION,
        order: 500,
        text: () => handbook.text,
        interpolate: false,
      })
      const registerContext = Reflect.get(scope.systemPrompt, 'context') as ((record: {
        readonly name: string
        readonly order: number
        readonly text: () => string
        readonly interpolate?: boolean
        readonly required?: boolean
      }) => void) | undefined
      if (typeof registerContext === 'function') {
        registerContext.call(scope.systemPrompt, {
          name: GOVERNANCE_INVARIANTS_CONTEXT,
          order: 900,
          required: true,
          interpolate: false,
          text: () => governanceInvariantsText(),
        })
      }
    },
    {
      filter: (agent) => {
        const preset = composedPresetOf(agent.ctx)
        if (preset !== undefined && !isRoleId(preset)) return false
        return explicitSkip === undefined ? true : !explicitSkip.has(preset ?? '')
      },
    },
  )
}

interface PresetReader {
  composedPreset?: (ctx: Context) => string | undefined
}

/** 读 agent 当前 preset id；没有 preset 服务（测试/无 preset 组合）时返回 undefined。 */
export function composedPresetOf(ctx: Context | undefined): string | undefined {
  if (ctx === undefined) return undefined
  const presets = cordisGetService(ctx, 'agentPresets') as PresetReader | undefined
  return presets?.composedPreset?.(ctx)
}
