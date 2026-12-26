/**
 * Single-source keyless registry for `tools/sim/` topics and execution targets.
 * Consumed by `tools/lib/dev/deploy-sim.ts`, `tools/sim/deploy/run.ts`, and
 * `tests/tools/sim-registry.spec.ts` (doc-as-test lock against `tools/sim/README.md`).
 * Pure logic only: no child_process, network, or filesystem mutations live here.
 */
import { sectionBody, splitGfmTableCells } from '../core/repo-markdown.ts'

export type SimCapabilityStatus = 'supported' | 'planned' | 'suspended' | 'unsupported'

export type SimTopicId =
  | 'deploy'
  | 'multi-browser'
  | 'platform'
  | 'network-chaos'
  | 'cloud-tls'
  | 'scale-ha'

export type SimTargetId =
  | 'local-docker'
  | 'github-actions'
  | 'local-vm'
  | 'cloud-ssh'
  | 'codespace'
  | 'k8s'

export interface SimTopicSpec {
  readonly id: SimTopicId
  readonly status: SimCapabilityStatus
  readonly entry: string
  readonly summary: string
  readonly unblockCondition: string
  readonly docRef: string
}

export interface SimTargetSpec {
  readonly id: SimTargetId
  readonly status: SimCapabilityStatus
  readonly runner: string
  readonly summary: string
  readonly unblockCondition: string
  readonly docRef: string
}

export type DeploySimTargetResolution =
  | { readonly runnable: true; readonly target: 'local-docker' | 'github-actions' }
  | {
    readonly runnable: false
    readonly target: SimTargetId
    readonly status: SimCapabilityStatus
    readonly reason: string
  }

export const DEFAULT_DEPLOY_SIM_TARGET: SimTargetId = 'local-docker'

export const SIM_TOPICS: readonly SimTopicSpec[] = [
  {
    id: 'deploy',
    status: 'supported',
    entry: 'tools/sim/deploy/',
    summary: '多容器 0 卷冷启隔离、隐私金丝雀、Hub 同步/CAS/403、运维与故障演练、多席 --live-llm（L2 主力）',
    unblockCondition: '已就绪',
    docRef: 'tools/sim/deploy/README.md',
  },
  {
    id: 'multi-browser',
    status: 'planned',
    entry: '—（阶段 2）',
    summary: 'Host 原生 Playwright 多 BrowserContext + 隔离多容器栈，覆盖多人分门签字隔离、SSE 并发与跨席通知 UX',
    unblockCondition: '阶段 2 抽离隔离栈 driver 至 tools/drivers/ 后单独立项实现',
    docRef: 'docs/testing.md',
  },
  {
    id: 'platform',
    status: 'planned',
    entry: '—（阶段 3）',
    summary: '跨 OS / 跨架构原生验证（windows-latest 轻量路径纯逻辑单测 BUG-180 + ubuntu-24.04-arm 原生 ARM64 容器验证）',
    unblockCondition: '阶段 3 按需接入轻量路径矩阵（不在 Windows 全量编 vendor）',
    docRef: '_backlog/triggers.md',
  },
  {
    id: 'network-chaos',
    status: 'unsupported',
    entry: '—（暂不支持）',
    summary: 'Linux tc netem / iptables 弱网高延迟、丢包、TCP 半开、网络分区与长程 Soak 内存压测',
    unblockCondition: '出现真实网络分区或长程内存泄漏回归压力后再立项',
    docRef: 'tools/sim/README.md',
  },
  {
    id: 'cloud-tls',
    status: 'suspended',
    entry: '—（S4-cloud 挂起）',
    summary: '真实公网 HTTPS（Caddy ACME、Set-Cookie; Secure、SSE/WS）、异地设备、合盖过夜、换机接管与 device-hub spike',
    unblockCondition: '云主机 / 域名+TLS / 私网边界 / 生产凭据 / 异地验收窗口 5 项输入就绪且用户指示重启',
    docRef: '_backlog/triggers.md',
  },
  {
    id: 'scale-ha',
    status: 'unsupported',
    entry: '—（架构非目标）',
    summary: '多副本 Hub HA、分布式写作锁、独立账号权限层与外部企业 IM webhook 联调',
    unblockCondition: '当前 Hub 为单实例 node:sqlite 且已否决 Redis 锁/账号层，架构变更前不支持',
    docRef: 'notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md',
  },
]

export const SIM_TARGETS: readonly SimTargetSpec[] = [
  {
    id: 'local-docker',
    status: 'supported',
    runner: 'pnpm deploy:sim',
    summary: '本机 Docker Desktop / Linux Docker Engine（默认隔离冷启 7 容器栈，端口 3280..3286）',
    unblockCondition: '已就绪',
    docRef: 'tools/sim/deploy/README.md',
  },
  {
    id: 'github-actions',
    status: 'supported',
    runner: '.github/workflows/sim-deploy.yml',
    summary: 'GitHub Hosted 免费干净 Linux VM（仅显式触发：ubuntu-latest x64 + 按需 ubuntu-24.04-arm + GHCR 滚动缓存，跑全套 keyless 7 容器模拟；常规 push/PR/定时零触发）',
    unblockCondition: '已就绪（本地请用 gh workflow run sim-deploy.yml 或提交含 [sim-deploy]/[sim-arm64] 触发，CI 内直接运行）',
    docRef: '.github/workflows/sim-deploy.yml',
  },
  {
    id: 'local-vm',
    status: 'unsupported',
    runner: '—（暂不支持）',
    summary: '本地轻量多 VM（Lima / Colima / OrbStack / Tart / QEMU-KVM），用于独立内核、systemd 或非容器真多机拓扑',
    unblockCondition: '需要验证独立内核、systemd 守护或非容器裸机安装时再立项',
    docRef: 'tools/sim/README.md',
  },
  {
    id: 'cloud-ssh',
    status: 'suspended',
    runner: '—（S4-cloud 挂起）',
    summary: '远端真实云主机 SSH 部署与公网域名 ACME TLS 验证',
    unblockCondition: 'S4-cloud 5 项外部输入就绪且用户明确重启',
    docRef: '_backlog/triggers.md',
  },
  {
    id: 'codespace',
    status: 'unsupported',
    runner: '—（暂不支持）',
    summary: 'GitHub Codespaces（DooD + 私有 HTTPS 端口转发）交互式云端试跑壳，非自动化验证载体',
    unblockCondition: '出现外部协作者或移动端免装 Docker 一键试跑需求后再提供 devcontainer',
    docRef: 'tools/sim/README.md',
  },
  {
    id: 'k8s',
    status: 'unsupported',
    runner: '—（架构非目标）',
    summary: 'Kubernetes 多副本编排',
    unblockCondition: '单实例 node:sqlite Hub 不支持多副本共享状态，架构变更前不支持',
    docRef: 'notes/rejected/architecture/2026-09-29-redis-writing-collab-locks.md',
  },
]

export function isSimTargetId(value: string): value is SimTargetId {
  return SIM_TARGETS.some(spec => spec.id === value)
}

export function parseSimTarget(raw: string): SimTargetId {
  const trimmed = raw.trim()
  if (!isSimTargetId(trimmed)) {
    throw new Error(
      `deploy_sim: unknown --target ${JSON.stringify(raw)} `
      + `(known targets: ${SIM_TARGETS.map(spec => spec.id).join(', ')})`,
    )
  }
  return trimmed
}

export function findSimTarget(id: SimTargetId): SimTargetSpec {
  const found = SIM_TARGETS.find(spec => spec.id === id)
  if (found === undefined) {
    throw new Error(`deploy_sim: missing target spec for ${JSON.stringify(id)}`)
  }
  return found
}

export function resolveDeploySimTargetExecution(
  target: SimTargetId,
  env: Readonly<Record<string, string | undefined>> = {},
): DeploySimTargetResolution {
  if (target === 'local-docker') {
    return { runnable: true, target: 'local-docker' }
  }
  if (target === 'github-actions') {
    if (env.GITHUB_ACTIONS === 'true') {
      return { runnable: true, target: 'github-actions' }
    }
    return {
      runnable: false,
      target: 'github-actions',
      status: 'supported',
      reason: 'target "github-actions" executes inside GitHub Hosted Linux VM via .github/workflows/sim-deploy.yml '
        + '(trigger remotely with `gh workflow run sim-deploy.yml`); use `--target local-docker` when running locally.',
    }
  }
  const spec = findSimTarget(target)
  return {
    runnable: false,
    target,
    status: spec.status,
    reason: `target "${spec.id}" is ${spec.status}: ${spec.summary}. Unblock: ${spec.unblockCondition} (see ${spec.docRef}).`,
  }
}

export function formatSimCatalogText(): string {
  const lines: string[] = [
    'tools/sim/ 模拟主题（SIM_TOPICS）:',
    ...SIM_TOPICS.map(
      topic => `  ${topic.id.padEnd(15)} ${topic.status.padEnd(12)} ${topic.entry} — ${topic.summary} [解封: ${topic.unblockCondition}] (${topic.docRef})`,
    ),
    '',
    'tools/sim/deploy/ 运行载体（SIM_TARGETS）:',
    ...SIM_TARGETS.map(
      target => `  ${target.id.padEnd(15)} ${target.status.padEnd(12)} ${target.runner} — ${target.summary} [解封: ${target.unblockCondition}] (${target.docRef})`,
    ),
  ]
  return `${lines.join('\n')}\n`
}

function extractLeadingBacktickToken(cell: string): string {
  const match = /^`([^`]+)`/u.exec(cell.trim())
  return match?.[1]?.trim() ?? ''
}

export function parseSimReadmeMatrixRows(
  readmeText: string,
  heading: string,
): readonly { readonly id: string; readonly status: string }[] {
  const body = sectionBody(readmeText, heading, { depth: 3 })
  if (body === undefined) {
    throw new Error(`sim_registry: missing ### ${heading} section in README`)
  }
  const tableLines = body
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.startsWith('|'))
  if (tableLines.length < 3) {
    throw new Error(`sim_registry: ### ${heading} section missing GFM table rows`)
  }
  const rows: Array<{ readonly id: string; readonly status: string }> = []
  for (const line of tableLines.slice(2)) {
    const cells = splitGfmTableCells(line)
    const id = extractLeadingBacktickToken(cells[0] ?? '')
    const status = extractLeadingBacktickToken(cells[1] ?? '')
    if (id === '' || status === '') {
      throw new Error(`sim_registry: invalid matrix row in ### ${heading}: ${line}`)
    }
    rows.push({ id, status })
  }
  return rows
}
