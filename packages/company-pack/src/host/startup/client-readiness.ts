/**
 * Web Client 模块图健康预检（2026-12-16，dim12 可诊断性）。
 *
 * 为什么：`dsh.client.inject` 的声明边只在浏览器模块图里生效；任一上游 client 包缺席时，
 * 公司 client 半场可以整块停在 PENDING（界面少页签/品牌），而 host 侧 preset/日志仍全绿。
 * Host 已持有 `clientModules` 服务与该包的图行（含包自身声明的 `inject` 清单），所以直接比较
 * “声明依赖 vs 图中行”即可把缺失包名点名到 `/company-diagnostics` 与启动日志，不另抄一份清单。
 *
 * 边界：本模块只证明 Web client 模块图的**声明依赖是否在列**；浏览器内 Cordis 服务级等待
 * 仍由 DSH client 自己的 fiber 诊断负责。只读：不改图、不装包、不修配置。
 */
import type { Context } from '@deepseek-ai/cordis'
import type { ClientModuleRegistry, WebBootGraph } from '@deepseek-ai/dsh-client-modules'
import { errorMessage } from '../../lib/shared/error-message.ts'
import { companyLogger } from '../logging/host-observability.ts'
import { currentPackMetadata } from '../run-bundle/bundle-manifest.ts'

export type ClientReadinessState = 'ready' | 'missing-dependencies' | 'company-row-missing' | 'unavailable'

export interface ClientReadinessReport {
  readonly state: ClientReadinessState
  readonly packageName: string
  readonly expected: readonly string[]
  readonly present: readonly string[]
  readonly missing: readonly string[]
}

export interface ClientReadiness {
  report(): ClientReadinessReport
  start(): void
}

/** 等待 client 行/服务进入图后再判断“整行缺失”，避免 host 先于 clientModules 激活的启动竞态。 */
export const CLIENT_READINESS_GRACE_MS = 3000

function emptyReport(state: ClientReadinessState, packageName: string): ClientReadinessReport {
  return { state, packageName, expected: [], present: [], missing: [] }
}

/**
 * 纯判据：从当前 client 模块图读取本包行，返回其声明的 client 包依赖缺失情况。
 * 图中没有本包行时返回 `company-row-missing`；没有图时返回 `unavailable`。
 */
export function readClientReadiness(graph: WebBootGraph | undefined, packageName: string): ClientReadinessReport {
  if (graph === undefined) return emptyReport('unavailable', packageName)
  const row = graph.entries.find(entry => entry.id === packageName)
  if (row === undefined) return emptyReport('company-row-missing', packageName)
  const expected = [...new Set(row.inject ?? [])]
  const presentIds = new Set(graph.entries.map(entry => entry.id))
  const present = expected.filter(id => presentIds.has(id))
  const missing = expected.filter(id => !presentIds.has(id))
  return {
    state: missing.length === 0 ? 'ready' : 'missing-dependencies',
    packageName,
    expected,
    present,
    missing,
  }
}

/** 启动日志/诊断共用告警；ready 与 unavailable 不制造噪声。 */
export function clientReadinessWarning(report: ClientReadinessReport): string | undefined {
  if (report.state === 'missing-dependencies') {
    return `company-pack: client half may stay PENDING — missing declared client module dependencies: ${report.missing.join(', ')}. Enable/install the web packages that provide these rows, then reload DSH.`
  }
  if (report.state === 'company-row-missing') {
    return `company-pack: web client module graph has no row for ${report.packageName} — the package is loaded but its client half did not compose. Check the installed client bundle and the enabled profile bundles.`
  }
  return undefined
}

/**
 * Host 组合根调用一次。`report()` 每次现读 `clientModules` 服务；`start()` 软注入该服务并在
 * 模块图变化时重算，启动告警与 `/company-diagnostics` 共用同一份前置判据。
 */
export function createClientReadiness(
  ctx: Context,
  packageName: string = currentPackMetadata().name,
): ClientReadiness {
  const read = (): ClientReadinessReport => {
    const service = ctx.get('clientModules')
    if (service === undefined) return emptyReport('unavailable', packageName)
    try {
      return readClientReadiness(service.graph(), packageName)
    } catch (error: unknown) {
      // intentional-fallback: 图读取异常时报告不可用，不能反咬 host 启动
      companyLogger(ctx, 'client-readiness').warn(`company-pack: clientModules.graph() failed: ${errorMessage(error)}`)
      return emptyReport('unavailable', packageName)
    }
  }

  let started = false
  return {
    report: read,
    start: () => {
      if (started) return
      started = true
      let service: ClientModuleRegistry | undefined
      let graceElapsed = false
      let lastWarning: string | undefined
      const audit = (): void => {
        if (service === undefined) return
        let report: ClientReadinessReport
        try {
          report = readClientReadiness(service.graph(), packageName)
        } catch (error: unknown) {
          // intentional-fallback: 图读取异常时不制造错误告警；/company-diagnostics 仍可现查
          companyLogger(ctx, 'client-readiness').warn(`company-pack: client-readiness audit failed: ${errorMessage(error)}`)
          return
        }
        if (report.state === 'company-row-missing' && !graceElapsed) return
        const message = clientReadinessWarning(report)
        if (message === undefined) return
        if (message === lastWarning) return
        lastWarning = message
        companyLogger(ctx, 'client-readiness').warn(message)
        process.stderr.write(`dsh: ${message}\n`)
      }
      ctx.inject(['clientModules'], (scoped) => {
        service = scoped.clientModules
        const off = service.onGraphChanged(() => { audit() })
        scoped.effect(() => off)
        audit()
        const timer = setTimeout(() => {
          graceElapsed = true
          audit()
        }, CLIENT_READINESS_GRACE_MS)
        scoped.effect(() => () => { clearTimeout(timer) })
      })
    },
  }
}
