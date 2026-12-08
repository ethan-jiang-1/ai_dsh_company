// 状态：常驻
// 何时跑：fresh clone、或 dev 的 company-workspace 被清掉之后——重建 dev 公司状态的 workspace。
// 形状：只在 `company-workspace/.dsh-company/` 建状态/产物目录与状态实例；
// 公司事实/章程按 pack `kb-setup/seed.json` 复制（与生产 bootstrap 同清单，不再手抄；BUG-054）；
// 手册/模板等注入面仍住 pack `content/`，不复制、不建符号链接。已有 workspace 时跳过。
//
// 应用内安装不需要本脚本——`dsh --profile company` 首启会自己初始化 `.dsh-company/`；这里只补 dev 盘。
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { seedKbFiles } from '../lib/core/kb-seeds.ts'
import { repositoryRoot as repoRoot } from '../lib/core/repository-layout.ts'
import { scopeWorkspaceGitRoot } from '../lib/dev/workspace-git-root.ts'

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：tsx tools/dev/bundle-init.ts（fresh clone 幂等初始化 company-workspace/.dsh-company/）')
  process.exit(0)
}
const CONTENT = join(repoRoot, 'packages/company-pack/content')
const WORKSPACE = join(repoRoot, 'company-workspace')
const RUN = join(WORKSPACE, '.dsh-company')
const ROLES = ['ceo', 'vp-eng', 'vp-sales', 'coo', 'cfo', 'cmo']
/** git 执行器：`tools/lib` 只留纯判据，子进程留在入口。 */
const gitExec = (args: readonly string[], cwd: string): string =>
  execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()

if (existsSync(WORKSPACE)) {
  // BUG-574：公司盘只要嵌在本仓 git root 下，回合文件卡就会把父仓库的并发改动算进来。
  // 这里幂等补上「公司盘自己的 git root + 盘内忽略」，内容零拷贝、公司数据不动。
  const scope = scopeWorkspaceGitRoot(WORKSPACE, { runGit: gitExec })
  console.log(
    `bundle:init 跳过——dev 公司状态 workspace 已在场：${relative(repoRoot, WORKSPACE)}`
    + `（公司数据一个字节都不动；git 作用域=${scope.status}）`,
  )
  process.exit(0)
}
if (!existsSync(CONTENT)) {
  console.error(`bundle:init 失败——插件内容不在：${relative(repoRoot, CONTENT)}`)
  process.exit(1)
}

for (const dir of [
  RUN,
  join(RUN, 'kb'),
  ...ROLES.flatMap(role => [join(RUN, 'kb', role), join(RUN, 'kb', role, 'journal')]),
  join(RUN, 'deliverables'),
  join(RUN, 'deliverables-archive'),
  join(RUN, 'cultivation'),
  join(RUN, 'cultivation/records'),
  join(RUN, 'logs'),
  join(RUN, 'exports'),
  join(RUN, 'overrides'),
]) {
  mkdirSync(dir, { recursive: true })
}

// 公司事实 / 章程按 seed.json 只补缺（与生产 bootstrap 同清单；旁路不再维护第二份）。
const seeded = seedKbFiles(CONTENT, WORKSPACE, { onlyMissing: true })

const scope = scopeWorkspaceGitRoot(WORKSPACE, { runGit: gitExec })
console.log(
  `bundle:init 完成——${relative(repoRoot, WORKSPACE)}/.dsh-company`
  + `（seed kb 文件 ×${String(seeded.length)}；手册/模板不复制；git 作用域=${scope.status}）`,
)
console.log('下一步：source tools/dev/env.sh；`pnpm company --no-open` 或 `cd company-workspace && pnpm dsh --profile company`。')
