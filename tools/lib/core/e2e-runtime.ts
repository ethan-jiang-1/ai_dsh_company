// E2E 测试运行时的唯一入口：专用 home + workspace，与开发主盘硬隔离。
//
// 为什么：真实模型/浏览器车道必须在 dev home 里装好的 company profile 上运行，但它们长期把
// session/storages/公司状态写进 `runtime/harness-home`，启动观察窗时就把一堆测试会话带出来。
// 这里把 E2E 数据固定收进 `runtime/e2e/`：
//   - `home/` 是 E2E 专用 DSH_HOME；`profiles/` 链接自 dev home，凭据库里通过 home patch 指向
//     dev home 的 `.credentials.yaml`（共享安装态与凭据，不复制密钥/会话/状态）；
//     sessions、storages、logs、diagnosis 全在本目录；
//   - `workspace/` 是 E2E 会话 cwd 与公司状态盘，按排练参考镜像播种；
//   - 失败现场默认保留，不自动删；唯一清理入口 = `pnpm e2e:clean --apply`（见 tools/repo/e2e-clean.ts）。
//
// 独立 home 也解除「车道必须独占 dev home」的限制：观察窗可以开着同时跑 E2E 车道（两条进程仍互不写对方盘）。
// 不证明：profile 安装本身（仍由 dev home 的 `pnpm company` 负责）；也不替代 `ui-scene --isolated`
// 的一次性临时盘（后者跑完即删，不落这里）。
import { existsSync, lstatSync, mkdirSync, readlinkSync, rmSync, symlinkSync, writeFileSync, type Stats } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { readForeignWriterLease } from './dev-instance.ts'
import { mirrorCompanyReference } from './rehearsal.ts'
import { seedMethods } from './methods-init.ts'
import { requireDevHome } from './runtime-home.ts'

/** `runtime/e2e`：全部持久 E2E 测试数据的主目录。 */
export const E2E_ROOT_REL = join('runtime', 'e2e')
/** 专用 DSH_HOME。 */
export const E2E_HOME_REL = join(E2E_ROOT_REL, 'home')
/** 专用 workspace（会话 cwd 与 `.dsh-company` 状态）。 */
export const E2E_WORKSPACE_REL = join(E2E_ROOT_REL, 'workspace')
/** dev:team 的本机多节点运行态目录；e2e:clean 默认保护它（BUG-758）。 */
export const E2E_TEAM_SIM_DIR = 'team-sim'

/** 一条 e2e 根目录顶层项；`path` 是待删除/保留的真实路径，`bytes` 用于清理回执。 */
export interface E2eCleanEntry {
  readonly name: string
  readonly path: string
  readonly bytes: number
}

/** e2e:clean 的纯删除计划：默认把 team-sim 留在盘上，`bytes` 只计将释放的空间。 */
export interface E2eCleanPlan {
  readonly deletePaths: readonly string[]
  readonly bytes: number
  readonly keptTeamSim: boolean
}

/** 计算 e2e 根清理计划：只清理除 `team-sim` 外的顶层项，保证 dev:team 运行态不被默认删除。 */
export function planE2eClean(entries: readonly E2eCleanEntry[]): E2eCleanPlan {
  const deletePaths: string[] = []
  let bytes = 0
  let keptTeamSim = false
  for (const entry of entries) {
    if (entry.name === E2E_TEAM_SIM_DIR) {
      keptTeamSim = true
      continue
    }
    deletePaths.push(entry.path)
    bytes += entry.bytes
  }
  return {
    deletePaths,
    bytes,
    keptTeamSim,
  }
}

const MARKER_TEXT = [
  '# E2E test artifacts',
  '',
  'This directory is owned by the E2E test harness. It contains test-only DSH sessions,',
  'company state, logs and diagnosis evidence; it is not production data.',
  '',
  '- `home/`     E2E-only `DSH_HOME` (profiles linked from the dev home; credentials provider path patched to it)',
  '- `workspace/` E2E-only test workspace',
  '',
  'Scenes are kept on purpose so failures can be inspected. Clean E2E test data with:',
  '',
  '```sh',
  'source tools/dev/env.sh && pnpm e2e:clean --apply',
  '```',
  '',
  '`team-sim/` (the multi-node dev runtime) is preserved by `e2e:clean` by default;',
  'stop its nodes before removing it manually.',
  '',
].join('\n')

function lstatOrNull(path: string): Stats | null {
  try {
    return lstatSync(path)
  } catch {
    return null
  }
}

/**
 * 让 `linkPath` 成为指向 `source` 的符号链接；拒绝被真实文件/目录顶替（避免静默使用过期副本）。
 * 已有链接指向别处时替换，指向同一目标时幂等返回。
 */
function ensureManagedLink(source: string, linkPath: string, kind: 'dir' | 'file'): void {
  const existing = lstatOrNull(linkPath)
  if (existing === null) {
    symlinkSync(source, linkPath, kind)
    return
  }
  if (!existing.isSymbolicLink()) {
    throw new Error(
      `E2E runtime: ${linkPath} 被真实文件/目录占据；runtime/e2e 只收测试数据，`
      + '请先删除该项后重跑（或执行 pnpm e2e:clean --apply 清理其余 E2E 运行态；team-sim/ 默认保留）。',
    )
  }
  let current = ''
  try {
    current = readlinkSync(linkPath)
  } catch {
    // 读不到链接目标按需要重建处理
  }
  if (current !== '' && resolve(dirname(linkPath), current) === resolve(source)) return
  rmSync(linkPath, { force: true })
  symlinkSync(source, linkPath, kind)
}

/**
 * 确保 E2E 专用 home 就绪：共享 dev home 的已安装 profile 与凭据，但不共享会话/存储。
 * @param repoRoot - 仓库根。
 * @param sourceHome - 提供 profile/凭据的 dev home（必须不同于 E2E home）。
 */
export function ensureE2eHome(repoRoot: string, sourceHome: string): string {
  const root = resolve(repoRoot, E2E_ROOT_REL)
  const home = resolve(repoRoot, E2E_HOME_REL)
  const source = resolve(sourceHome)
  if (source === home) {
    throw new Error(
      'E2E runtime: DSH_HOME 已经指向 E2E home；请 source tools/dev/env.sh 使 DSH_HOME 指向 dev home 再跑 E2E 车道。',
    )
  }
  const profiles = join(source, 'profiles')
  if (!existsSync(profiles)) {
    throw new Error(
      `E2E runtime: dev home 缺少 profiles（${profiles}）；先按 docs/guides/bootstrap.md 完成 install/setup`
      + ' 或跑 `pnpm company` 生成 company profile。',
    )
  }
  mkdirSync(home, { recursive: true })
  ensureManagedLink(profiles, join(home, 'profiles'), 'dir')
  // 凭据 provider 会原子重写自己的文档（把符号链接替换成真实文件），所以不能用链接共享凭据；
  // 用 home-level patch 把 provider 的存储路径直接指向 dev home 的凭据库。
  // 这样既不复制密钥，也不会在 token 刷新时产生两份互不一致的副本。
  const credentials = join(source, '.credentials.yaml')
  rmSync(join(home, '.credentials.yaml'), { force: true })
  const homePatch = [
    '# Generated by tools/lib/core/e2e-runtime.ts — do not edit; rerun an E2E lane to refresh.',
    '- id: credentials',
    '  name: "@deepseek-ai/dsh-credentials-local"',
    '  config:',
    `    path: ${JSON.stringify(credentials)}`,
    '',
  ].join('\n')
  writeFileSync(join(home, 'cordis.patch.yml'), homePatch, 'utf8')
  // 方法层是公司级内容：从随包 starter 方法确定性播种，不从可写的 dev home 镜像（避免测试依赖 dev 状态）。
  seedMethods({
    contentDir: join(repoRoot, 'packages/company-pack/content'),
    methodsRoot: join(home, 'company', 'methods'),
  })
  writeFileSync(join(root, 'README.md'), MARKER_TEXT, 'utf8')
  return home
}

/**
 * 确保 E2E workspace 就绪（幂等播种排练参考镜像；已有测试产物不重置，失败现场留待查看）。
 * @param repoRoot - 仓库根。
 */
export function ensureE2eWorkspace(repoRoot: string): string {
  const workspace = resolve(repoRoot, E2E_WORKSPACE_REL)
  mkdirSync(workspace, { recursive: true })
  mirrorCompanyReference(workspace, join(repoRoot, 'company-workspace'), {
    contentRoot: join(repoRoot, 'packages/company-pack/content'),
  })
  return workspace
}

export interface E2eRuntime {
  readonly root: string
  readonly sourceHome: string
  readonly home: string
  readonly workspace: string
}

/**
 * 把当前 E2E 进程切入专用运行时：DSH_HOME/DSH_COMPANY_HOME 都指向 `runtime/e2e` 下，子进程继承。
 * 必须在读取 dev home（requireDevHome）之后调用。
 * @param repoRoot - 仓库根。
 * @param name - 车道名（用于缺少 DSH_HOME 等错误文案）。
 * @param options - `workspace` 显式指定会话盘时不再播种默认 E2E workspace。
 */
export function activateE2eRuntime(
  repoRoot: string,
  name: string,
  options: { readonly workspace?: string | undefined } = {},
): E2eRuntime {
  const sourceHome = requireDevHome(name)
  const home = ensureE2eHome(repoRoot, sourceHome)
  const foreignWriter = readForeignWriterLease(home)
  if (foreignWriter !== null) {
    throw new Error(
      `E2E runtime: E2E home 已有另一个 writer（pid ${String(foreignWriter.pid)}，锁心跳 `
      + `${String(Math.round(foreignWriter.ageMs / 1000))} 秒前）；E2E 车道共享 runtime/e2e/，`
      + '请等它结束后重跑（观察窗用 dev home，不受影响）。',
    )
  }
  const explicit = options.workspace === undefined || options.workspace.trim() === ''
    ? undefined
    : resolve(options.workspace)
  const workspace = explicit ?? ensureE2eWorkspace(repoRoot)
  process.env.DSH_HOME = home
  process.env.DSH_COMPANY_HOME = workspace
  return { root: join(repoRoot, E2E_ROOT_REL), sourceHome, home, workspace }
}
