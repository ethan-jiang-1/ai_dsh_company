/**
 * preset 挂载健康面（2026-11-25，dim10 可诊断性）。
 *
 * 为什么：preset 行的 config 校验发生在**会话创建时**，UI 会把失败吞成“点了没反应”
 * （`checks/lanes/preset.entry.ts` 头注的 R1 实证；仓库内，不随包分发）。此前唯一能把 broken 变可读的入口是
 * 跑 preset-smoke——运维/用户都没有第二条路。这里把 registry 的 `broken` 在**启动时**点名，
 * 并让运维在启动日志里直接看到 id + 原因（不必先跑 preset-smoke）。
 *
 * 不阻塞启动：`agentPresets` 不在组合里（headless 等）时 callback 不触发，report() 返回 ready:false。
 * 只读：不写公司数据、不做修复、不改变挂载结果。
 */
import type { Context } from '@deepseek-ai/cordis'

/** registry 一行里本模块关心的字段（`AgentPreset` 的子集）。 */
export interface PresetHealthRow {
  readonly id: string
  readonly broken?: string
}

/** 当前 broken 清单；`ready=false` = 组合里没有 preset registry（不是“全好”）。 */
export interface PresetHealthReport {
  readonly ready: boolean
  readonly broken: readonly string[]
}

/** preset 挂载健康面：`start()` 捕获服务并做一次启动自检，`report()` 供命令按需读。 */
export interface PresetHealth {
  report(): Promise<PresetHealthReport>
  start(): void
}

/** 纯函数：broken 行 → 「id: 原因」清单（空 broken 字符串按未坏处理）。 */
export function brokenPresetLines(rows: readonly PresetHealthRow[]): string[] {
  return rows
    .filter(row => row.broken !== undefined && row.broken !== '')
    .map(row => `${row.id}: ${row.broken ?? ''}`)
}

/** 启动告警文案（stderr 与 logger 同文；英文：host 日志不占 CJK 棘轮，见 company-static-audit R2）。 */
export function presetHealthMessage(lines: readonly string[]): string {
  return `company-pack: ${String(lines.length)} preset(s) failed to mount (new sessions will do nothing): ${lines.join('; ')}`
}

/**
 * 宽限期（ms）：超过它仍未拿到 `agentPresets` 就点名缺席。
 * 缺席服务时 inject 回调永不触发（不产生 PENDING），此前运行态对此完全静默（dim12 缺口）。
 */
export const PRESET_HEALTH_GRACE_MS = 5000

/** 缺席告警文案：点名服务名 + 后果 + 排查方向（英文，同上）。 */
export function presetHealthAbsentMessage(): string {
  return `company-pack: agentPresets service absent after ${String(PRESET_HEALTH_GRACE_MS)}ms — preset mount health not checked (new sessions may fail silently; check that agent-preset-registry is in the composed bundle)`
}

interface PresetRegistryLike {
  list(): Promise<readonly PresetHealthRow[]>
}

interface InjectedScoped {
  readonly agentPresets?: PresetRegistryLike
}

function logPresetWarning(
  ctx: { readonly logger?: { readonly warn?: (msg: string) => void } },
  message: string,
): void {
  ctx.logger?.warn?.(message)
  // logger 缺席或没有 warn 时，宿主仍要从 stderr 看见这行（dim12）。
  process.stderr.write(`dsh: ${message}\n`)
}

/**
 * 组合根调用一次：`start()` 里用软 inject 捕获 `agentPresets`（与 src/index.ts 的
 * workspaceRegistry 同款写法——服务缺席时 callback 不触发，不产生 PENDING）。
 */
export function createPresetHealth(ctx: Context): PresetHealth {
  let registry: PresetRegistryLike | undefined
  let started = false
  let warned = false

  const report = async (): Promise<PresetHealthReport> => {
    if (registry === undefined) return { ready: false, broken: [] }
    try {
      return { ready: true, broken: brokenPresetLines(await registry.list()) }
    } catch {
      // registry 读失败按「未就绪」处理：命令回显不谎报“全好”。
      return { ready: false, broken: [] }
    }
  }

  const warnBroken = (): void => {
    if (warned) return
    void report().then(({ ready, broken }) => {
      if (!ready || broken.length === 0 || warned) return
      warned = true
      logPresetWarning(ctx, presetHealthMessage(broken))
    })
  }

  return {
    report,
    start: () => {
      if (started) return
      started = true
      const inject = (ctx as unknown as {
        inject?: (deps: readonly string[], callback: (scoped: unknown) => void) => unknown
      }).inject
      if (typeof inject !== 'function') {
        logPresetWarning(ctx, presetHealthAbsentMessage())
        return
      }
      inject.call(ctx, ['agentPresets'], (scoped) => {
        const candidate = (scoped as InjectedScoped).agentPresets
        if (candidate !== undefined) registry = candidate
        warnBroken()
      })
      // 缺席兜底：宽限期后仍无 registry ⇒ 点名（有 registry 则不报；dispose 时清定时器）。
      const absentTimer = setTimeout(() => {
        if (registry !== undefined) return
        logPresetWarning(ctx, presetHealthAbsentMessage())
      }, PRESET_HEALTH_GRACE_MS)
      ctx.effect(() => () => { clearTimeout(absentTimer) })
    },
  }
}
