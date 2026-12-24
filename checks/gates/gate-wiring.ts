// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { GateContext } from './lib/worktree-files.ts'

// ── 门禁接线门（gate-wiring，2026-10-21 立，六维度第二轮 Phase B）──────────────────
// 为什么：run-gates.ts 与 checks/README 都声称「清单唯一源 = checks/gates/ 目录」，但 runner 实际是
// **手工维护的静态 import + 调用块**——往 gates/ 落一个新门禁文件而忘了接线，就是**静默哑弹**
// （门永远不跑、无人报错）；当前实测全接线零孤儿，但这个体系里唯一没被门禁管住的事就是它自己。
// 本门禁补这一格：gates/ 下的门禁文件（排除 lib/）必须在 run-gates.ts 的 import 块里被接线。
// 2026-12-24（BUG-1135）扩面：原判据只查 import 字面量，删 `GATE_MODULES` 一行（保留 import）即可让门禁
//   永不执行而自检仍报「零静默哑弹」。现同时核对 `GATE_MODULES` 调用表 id 集合与目录双向相等、无重复，
//   且每个 `['<id>', <var>]` 的 `<var>` 与 `Promise.all` 中 `import('./gates/<id>.ts')` 位置一一对应。
// 负例留证 2026-12-24（BUG-1135）：临时根复制真 run-gates.ts 删掉 `['cordis-health', cordisHealth]` →
//   `FAIL gate-wiring: GATE_MODULES 调用表与 checks/gates/ 目录不一致（缺 cordis-health…）`；改回错绑 securityScan / 重复 id → 同样 FAIL。
// 负例留证 2026-10-21：向 gates/ 放一个真实形状的孤儿门禁文件 checks/gates/zz-orphan-demo.mjs
// （带 run 导出的最小门禁模块，未在 run-gates.mjs 接线）→ 红：
//   FAIL gate-wiring: checks/gates/zz-orphan-demo.mjs 未在 run-gates.mjs 接线（静默哑弹：门永远不跑）；
// 删除该文件 → 绿（全部门禁接线）。zz- 前缀沿用 FIXTURE_PATH 假路径语义（本门对 zz- 不豁免——
// 它就是给负例用的形状）。
// ── 门禁总数封顶棘轮（policy §P2，2026-11-30 M4 立）───────────────────────────────
// 为什么：无封顶的门禁会持续膨胀并掩盖空转/重复规则；2026-12-14 合并收敛后收紧至 MAX_GATES = 58（只降不升）：
//   新规则优先并入既有 owner 门禁，确需新增先退役旧门。
// 负例留证 2026-11-30：向临时根目录 checks/gates/ 注入超限门禁并接线 →
//   `FAIL gate-wiring: checks/gates/ 门禁总数 … 超过封顶 …（policy §P2：新规则请并入既有 owner 门禁或先退役冗余门）`；还原 → 绿。
// ── 门禁留证门（2026-12-09，FAQ 32 借鉴 A3）───────────────────────────────────────
// 为什么：testing.md §3.7 与 gate-change-definition 都要求「守卫须制造回归看红、还原看绿留证」，
//   但这条纪律只写在散文与门禁注释里——4 门完全没有留证行（2026-12-09 实测：doc-taxonomy /
//   fix-evidence / snapshot-index / tracked-token），且没有任何机械面会问「这门禁红过吗」。
//   本门禁补这一格：每个门禁模块里必须有「负例留证」配方行（带日期或「：/（」说明）。
// 边界：留证行是**声明**（可以被写成假话），只算最低档证据；更强的是 tests/checks 的负例与
//   gate-mutation 的分支级变异。本门只把"连配方都没写"拦下。
// 负例留证 2026-12-09：删掉 `checks/gates/tracked-secrets.ts` 的留证行 →
//   `FAIL gate-wiring: 这些门禁没有「负例留证 YYYY-MM-DD」…`；还原 → 绿。
export const MAX_GATES = 58

export function run({ root, ok, fail }: GateContext): void {
  const gatesDir = join(root, 'checks/gates')
  const runner = readFileSync(join(root, 'checks/run-gates.ts'), 'utf8')
  const wired = new Set([...runner.matchAll(/(?:from\s+|import\()\s*'\.\/gates\/([\w.-]+)\.(?:mjs|ts)'/g)].map(m => m[1] ?? ''))
  const gateFiles = readdirSync(gatesDir, { withFileTypes: true })
    .filter(e => e.isFile() && /\.(?:mjs|ts)$/.test(e.name) && !e.name.endsWith('.d.ts'))
    .map(e => e.name)
  const orphans = gateFiles.filter(name => !wired.has(name.replace(/\.(?:mjs|ts)$/, '')))
  const problems: string[] = []
  if (orphans.length > 0) {
    problems.push(`这些门禁文件未在 run-gates.ts 接线（静默哑弹：门永远不跑；接线或删除二选一）：${orphans.map(name => `checks/gates/${name}`).join('；')}`)
  }
  const gateIds = new Set(gateFiles.map(name => name.replace(/\.(?:mjs|ts)$/, '')))
  const gmMatch = /const GATE_MODULES[^=]*=\s*\[([\s\S]*?)\n\s*\]/u.exec(runner)
  if (gmMatch === null) {
    problems.push('run-gates.ts 缺 GATE_MODULES 调用装配表，无法核对门禁是否真被执行')
  } else {
    const gmBody = gmMatch[1] ?? ''
    const entries = [...gmBody.matchAll(/^\s*\['([\w-]+)',\s*([A-Za-z_$][\w$]*)\],/gm)]
      .map(match => ({ id: match[1] ?? '', varName: match[2] ?? '' }))
    const entryIds = entries.map(entry => entry.id)
    const missingFromTable = [...gateIds].filter(id => !entryIds.includes(id))
    const unknownInTable = entryIds.filter(id => !gateIds.has(id))
    const duplicates = entryIds.filter((id, index) => entryIds.indexOf(id) !== index)
    if (missingFromTable.length > 0 || unknownInTable.length > 0 || duplicates.length > 0 || entries.length !== gateFiles.length) {
      problems.push(
        `GATE_MODULES 调用表与 checks/gates/ 目录不一致（缺 ${missingFromTable.join('、') || '无'}；`
        + `多 ${unknownInTable.join('、') || '无'}；重复 ${[...new Set(duplicates)].join('、') || '无'}）`
        + '——只在 import 出现而未进调用表的门禁不会执行',
      )
    }
    const parallelCall = [...runner.matchAll(/const\s*\[([^\[\]]*)\]\s*=\s*await Promise\.all\(\s*\[([^\]]*)\]\s*\)/gu)]
      .find(m => (m[2] ?? '').includes('./gates/'))
    const names = parallelCall?.[1] !== undefined
      ? parallelCall[1].split(',').map(s => s.trim()).filter(Boolean)
      : []
    const imports = parallelCall?.[2] !== undefined
      ? [...parallelCall[2].matchAll(/import\(\s*'\.\/gates\/([\w-]+)\.(?:mjs|ts)'\s*\)/g)].map(m => m[1] ?? '')
      : []
    if (names.length !== gateFiles.length || imports.length !== gateFiles.length || names.length !== imports.length) {
      problems.push(
        `GATE_MODULES 装配解构/import 数量异常（解构 ${String(names.length)} / import ${String(imports.length)} / 文件 ${String(gateFiles.length)}）`,
      )
    } else {
      const mismatched: string[] = []
      for (const { id, varName } of entries) {
        const idx = names.indexOf(varName)
        if (idx < 0 || imports[idx] !== id) mismatched.push(`${id}→${varName}`)
      }
      if (mismatched.length > 0) {
        problems.push(`GATE_MODULES 变量绑定与 id 不对应（须与 import('./gates/<id>.ts') 位置一致）：${mismatched.join('、')}`)
      }
    }
  }
  if (gateFiles.length > MAX_GATES) {
    problems.push(`checks/gates/ 门禁总数 ${String(gateFiles.length)} 超过封顶 ${String(MAX_GATES)}（policy §P2：新规则请并入既有 owner 门禁或先退役冗余门）`)
  }
  // 每门一行红配方：认「负例留证：<配方>」「负例留证（<配方>）」「负例留证 YYYY-MM-DD：<配方>」三种既有写法；
  // 逐行判（`\s` 不跨行），拒绝空配方（只有标记没有内容）与只提到四个字的引用行。
  // 配方可以跨行（既有门禁多写成「负例留证 日期：」+ 续行），但必须给出可复现描述：
  // 去掉日期与冒号后 ≥10 字，且含「→ / 红 / FAIL」之一。只有日期或只有「x」不算配方。
  const hasRecord = (text: string): boolean => {
    const lines = text.split('\n')
    return lines.some((line, index) => {
      const at = line.indexOf('负例留证')
      if (at < 0) return false
      let body = line.slice(at + '负例留证'.length)
      for (let next = index + 1; next < lines.length && next <= index + 4; next += 1) {
        const continuation = lines[next] ?? ''
        if (!/^\s*\/\//.test(continuation)) break
        body += `\n${continuation.replace(/^\s*\/\/\s?/, '')}`
      }
      body = body.replace(/^\s*\d{4}-\d{2}-\d{2}/, '').replace(/^[:：]\s*/, '').trim()
      return body.length >= 10 && /(?:→|红|FAIL)/.test(body)
    })
  }
  const missingRecords = gateFiles
    .filter(name => !hasRecord(readFileSync(join(gatesDir, name), 'utf8')))
    .map(name => `checks/gates/${name}`)
  if (missingRecords.length > 0) {
    problems.push(
      '这些门禁没有「负例留证」配方行（testing.md §3.7：没见过红的门禁不算证据；'
      + `写一行「负例留证 YYYY-MM-DD：<怎么破的> → 红」或删除该门）：${missingRecords.join('；')}`,
    )
  }
  if (problems.length === 0) {
    ok(`gate-wiring ×${String(gateFiles.length)}/${String(MAX_GATES)}（接线一致，零静默哑弹，未超封顶，留证 ${String(gateFiles.length)}/${String(gateFiles.length)}）`)
  } else {
    fail('gate-wiring', problems.join('；'))
  }
}
