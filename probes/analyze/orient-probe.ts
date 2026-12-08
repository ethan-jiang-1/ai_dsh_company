// 状态：常驻
// 何时跑：想看运行态全景 / 排查「现在到底跑在哪个 home」/ 查某 slug 历史会话口径 / 回查某场景证据链时；
//   成本：纯 fs 只读 + zstd 解会话头部（前 64KB），秒级，无模型无浏览器。
// Orient：keyless 只读运行态观测（RFC driver-surface-package 条目 B；preset 字段与
// --session 历史会话口径 = observation-hardening 条目 B / observation-closeout 条目 A；
// 「待核工作候选」扫描节 = RFC orient-scan-view——默认全景对 deliverables/ 跑已采用的
// R3′（scanR3Dual），零容忍未达门槛只显示不进待办，规则语义唯一家 = tools/lib/company/candidate-scan.ts；
// --workspace <dir> 把公司盘/扫描指向别的工作区（RFC r7-motion-final 走查切片，缺席 fail-loud））
// ——不开 web 会话就能看到当前 home（含「未 source tools/dev/env.sh = 日用 home」警告）、在场
// profiles、最近会话（含 preset）、公司盘概览、待核工作候选与便宜检查清单；--session <slug>[/<id前缀>]
// 列/查某 slug 历史会话的 preset·cwd·createdAt；--scenario <kind>/<场景> 按 snapshots/README
// 「Run bundle 引用合同」计算 run bundle 视图（引用不复制，不落盘 manifest）。
// 纯逻辑核心 = probes/lib/orient.ts（keyless 测试面）；git / zstd 等真实进程效果只住本 CLI 侧。
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { repositoryRoot } from '../../tools/lib/core/repository-layout.ts'
import { zstdText } from '../../tools/drivers/zstd.ts'
import {
  homeStatus,
  listSessions,
  listSlugSessions,
  orientState,
  parseSessionHead,
  renderOrient,
  renderRunBundle,
  renderSessionView,
  runBundleView,
  type SessionHead,
} from '../lib/orient.ts'
import { pickSessionLog } from '../../tools/lib/session/session-log-generation.ts'

const ROOT = repositoryRoot

/** slug 目录下 canonical 会话日志（世代选择唯一口径 = session-log-generation——2026-10-21 接线：
 *  此前 mtime 近序自选正是该模块头注要消灭的分叉读取点，v3/v4 混装目录会静默选错代）；无则 null。 */
function newestLogFile(sessionDir: string): string | null {
  const picked = pickSessionLog(sessionDir)
  return picked === undefined ? null : join(sessionDir, picked.name)
}

/** 解指定会话日志的头部（zstd 多帧用 CLI 解——Node 内置只解第一帧，教义 = dev-loop §3.7）；
 *  只取前 64KB（type:session 头行总在开头）。zstd 缺失/不可读 → undefined（「不可用」，不伪造）。 */
function decodeSessionHead(homePath: string, slug: string, sessionId: string): SessionHead | undefined {
  try {
    const log = newestLogFile(join(homePath, 'sessions', slug, sessionId))
    if (log === null) return undefined
    const head = log.endsWith('.zstd')
      ? zstdText(log, { maxBuffer: 512 * 1024 * 1024 }).slice(0, 65536)
      : readFileSync(log, 'utf8').slice(0, 65536)
    return parseSessionHead(head)
  } catch {
    return undefined
  }
}

/** 最近会话的 preset：解该 slug 下最新会话日志头部。 */
function sessionPresetFor(homePath: string, slug: string): string | null | undefined {
  try {
    const slugDir = join(homePath, 'sessions', slug)
    const sessionDirs = readdirSync(slugDir, { withFileTypes: true })
      .filter(entry => entry.isDirectory() && entry.name.startsWith('session-'))
      .map(entry => ({ name: entry.name, mtime: statSync(join(slugDir, entry.name)).mtime }))
      .sort((a, b) => b.mtime.getTime() - a.mtime.getTime())
    const latest = sessionDirs[0]
    if (latest === undefined) return undefined
    return decodeSessionHead(homePath, slug, latest.name)?.preset
  } catch {
    return undefined
  }
}

const args = process.argv.slice(2)
const USAGE = `用法：pnpm exec tsx probes/analyze/orient-probe.ts [--scenario <kind>/<场景> | --session <slug>[/<id前缀>]] [--workspace <dir>]

  （无参数）                 运行态全景（home / profiles / 会话 / 公司盘 / run trace / 真页面与诊断入口）
  --scenario <kind>/<场景>   run trace 视图（清单 = snapshots/README）
  --session <slug>[/<id>]    列/查某 slug 的历史会话（preset · cwd · createdAt）
  --workspace <dir>          把公司盘与待核候选扫描指向别的工作区
  --help, -h                 本帮助（不读盘、不打印摘要）

成本：纯 fs 只读 + zstd 解会话头部，秒级；无模型无浏览器。`
if (args.includes('--help') || args.includes('-h')) {
  console.log(USAGE)
  process.exit(0)
}
// 未知参数 fail-loud：旧行为是静默忽略（`--help` 会打印一份真实摘要并 exit 0，问用法的人拿到错误答案）。
const KNOWN_FLAGS = new Set(['--scenario', '--session', '--workspace'])
const unknown = args.filter(arg => arg.startsWith('-') && !KNOWN_FLAGS.has(arg))
if (unknown.length > 0) {
  console.error(`orient: 未知参数 ${unknown.join(' ')}（--help 看用法）`)
  process.exit(2)
}
const argValue = (name: string): string | undefined => {
  const i = args.indexOf(name)
  return i === -1 ? undefined : args[i + 1]
}
const scenarioIndex = args.indexOf('--scenario')
const sessionIndex = args.indexOf('--session')
if (scenarioIndex !== -1) {
  const selection = args[scenarioIndex + 1]
  if (!selection) {
    console.error('用法：pnpm orient --scenario <kind>/<场景>（如 replay/foundation-workspace；清单见 snapshots/README）')
    process.exit(1)
  }
  try {
    console.log(renderRunBundle(runBundleView(ROOT, selection)))
  } catch (error: unknown) {
    // fail-loud：场景缺失/歧义直接报错，不静默降级
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
} else if (sessionIndex !== -1) {
  const selection = args[sessionIndex + 1]
  if (!selection) {
    console.error('用法：pnpm orient --session <slug>[/<id前缀>]（slug 清单 = 主视图会话节）')
    process.exit(1)
  }
  const home = homeStatus(process.env)
  if (home.kind !== 'ok') {
    console.error('先 source tools/dev/env.sh（--session 需要生效的开发 home）')
    process.exit(1)
  }
  try {
    const [slug = '', idPrefix] = selection.split('/')
    const all = listSlugSessions(home.home, slug)   // slug 不存在 → fail-loud
    let rows: { id: string; mtime: string }[]
    if (idPrefix) {
      // 前缀同时兼容全 id（session-…）与 uuid 部分（用户从输出里抄哪段都行）
      const matched = all.filter(row => row.id.startsWith(idPrefix) || row.id.replace(/^session-/, '').startsWith(idPrefix))
      if (matched.length === 0) throw new Error(`id 前缀 ${idPrefix} 在 ${slug} 下无命中`)
      if (matched.length > 1) {
        throw new Error(`id 前缀 ${idPrefix} 命中 ${String(matched.length)} 个（${matched.map(m => m.id).join(', ')}）——加长前缀`)
      }
      rows = matched
    } else {
      rows = all.slice(0, 10)   // 解码成本界：列表视图最多解 10 个头部
    }
    const withHead = rows.map(row => ({ ...row, head: decodeSessionHead(home.home, slug, row.id) }))
    console.log(renderSessionView(slug, withHead, { total: all.length }))
  } catch (error: unknown) {
    // fail-loud：slug/id 不存在或歧义直接报错，不静默降级
    console.error(error instanceof Error ? error.message : String(error))
    process.exit(1)
  }
} else {
  let gitStatus: number | null = null
  let gitIgnored: number | null = null
  try {
    gitStatus = execFileSync('git', ['-C', ROOT, 'status', '--porcelain', '--', 'company-workspace'],
      { encoding: 'utf8' }).split('\n').filter(Boolean).length
    // 2026-10-13 瘦身轮起 drafts/**（含 sources/）**不进 git** ⇒ 只数 tracked 面会把本地过程稿
    // 报成"零改动"（静默失真）。这里另数一行 ignored 面：它是**正常的本地工作件**，不是脏。
    gitIgnored = execFileSync('git', ['-C', ROOT, 'status', '--porcelain', '--ignored=matching', '--', 'company-workspace'],
      { encoding: 'utf8' }).split('\n').filter(line => line.startsWith('!! ')).length
  } catch { /* git 不可用（如非 git 环境）→ 概览里如实报不可用 */ }
  const home = homeStatus(process.env)
  let sessionPresets: Record<string, string | null | undefined> | null = null
  if (home.kind === 'ok') {
    sessionPresets = {}
    for (const { slug } of listSessions(home.home, 5).recent) {
      sessionPresets[slug] = sessionPresetFor(home.home, slug)
    }
  }
  // --workspace <dir>：把公司盘/待核候选扫描指向别的工作区（如录制快照 workspace.expected）——
  // RFC r7-motion-final 走查切片。git 改动行仍只算 company-workspace 面（标签如实）。
  const wsArg = argValue('--workspace')
  const workspaceRoot = wsArg === undefined ? join(ROOT, 'company-workspace') : resolve(wsArg)
  if (wsArg !== undefined && !existsSync(workspaceRoot)) {
    console.error(`--workspace：目录不存在 ${workspaceRoot}`)
    process.exit(1)
  }
  console.log(renderOrient(orientState({
    env: process.env,
    workspaceRoot,
    gitStatus,
    gitIgnored,
    sessionPresets,
  })))
}
