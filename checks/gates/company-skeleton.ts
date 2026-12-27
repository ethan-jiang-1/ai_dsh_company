// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { GateContext } from './lib/worktree-files.ts'

// ── 2c-ter. 插件内容随包分发（company-skeleton，2026-11-01 v3 重写）──────────────
// 为什么：0.5.0 把手册/模板当“骨架”复制进 workspace，导致插件内容跑到 公司状态。v3 起：
// 只读内容住 pack `content/`；workspace 只有 `.dsh-company/` 状态/产物；没有 launcher/bin。
// 本门禁钉：① 该带的 content/** 内容件在场；② dev workspace 若在场，不得再有根 AGENTS.md/templates（旧形状残留要清理）；
// ③ 仓根不得存在 `.dsh-company`——已初始化公司盘会成为 dev:team/嵌套盘的祖先并劫持锚点（BUG-757）。
// 注：package.json 的 files/bin 断言唯一归属 checks/gates/pack-shape.ts（此处不再重复）。
// 负例留证 2026-12-18：盲审发现 host-composition 测试空 DSH_COMPANY_HOME 回退 cwd 重生根盘 →
// 加上本拒绝分支后 `pnpm verify` 红；修测试 cwd 隔离并移走根盘后绿。
export function run({ root, ok, fail }: GateContext): void {
  const PACK = 'packages/company-pack'
  const CONTENT = `${PACK}/content`
  const ROLES = ['ceo', 'cfo', 'coo', 'vp-eng', 'vp-sales', 'cmo']
  const required = [
    `${CONTENT}/AGENTS.md`,
    `${CONTENT}/templates/meta.md`,
    `${CONTENT}/company/rates.md`,
    `${CONTENT}/state/roster.md`,
    // 负例留证 2026-11-07（A1）：删编号合同 → 本门禁红（「缺失」而非崩）；2026-11-09 迁入产品类型包。
    `${CONTENT}/product-types/hardware-software/requirements-model.md`,
    // 负例留证 2026-11-07（A2）：删任一五层模板 → 本门禁红（「缺失」而非崩）。
    ...['mrd.md', 'strs.md', 'prd.md'].map(file => `${CONTENT}/templates/${file}`),
    ...['syrs.md', 'irs.md', 'allocation.md'].map(file => `${CONTENT}/product-types/hardware-software/templates/${file}`),
    ...ROLES.map(role => `${CONTENT}/charters/${role}.md`),
    ...['company.md', 'org.md', 'owners.md', 'motion-ledger.md'].map(file => `${CONTENT}/state/${file}`),
  ]
  const problems: string[] = []
  for (const rel of required) {
    if (!existsSync(join(root, rel))) problems.push(`${rel} 缺失（插件只读内容不完整）`)
  }
  const dev = join(root, 'company-workspace')
  if (existsSync(dev)) {
    for (const stale of ['AGENTS.md', 'COMPANY.md', 'templates', 'kb', 'deliverables', 'deliverables-archive', 'cultivation']) {
      if (existsSync(join(dev, stale))) problems.push(`company-workspace/${stale} 是旧形状残留；dev 公司状态 只应有 .dsh-company/`)
    }
  }
  if (existsSync(join(root, '.dsh-company'))) {
    problems.push('仓根 .dsh-company 存在——它是公司盘的已初始化祖先，会劫持 runtime/e2e/team-sim 等嵌套盘；'
      + '按已批 RFC S0 移出仓库祖先链归档（不删除），不得留在仓库根')
  }
  if (problems.length === 0) {
    ok(
      `company-skeleton content ×${String(required.length)}`
      + `（只读内容在 pack；无 bin/workspace；dev 盘无根残留${existsSync(dev) ? '' : '；dev 盘未初始化'}）`,
    )
  } else {
    fail('company-skeleton', problems.join('；'))
  }
}
