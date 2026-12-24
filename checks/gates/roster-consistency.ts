// 状态：常驻
// 何时跑：增删角色、改 preset 名册或委派工具键后；发布前。跑法 = pnpm verify。
//
// 名册漂移是静默错误：某份清单少了角色，门禁照绿，署名/journal/参与统计却静默归零。
// 判据：所有角色清单都与 canonical（`src/host/run-bundle/bootstrap.ts` 的 COMPANY_ROLES）集合相等；
// 工具键清单按 vp_eng → vp-eng 归一后再比。
// 负例留证（建门时实跑）：从 company-skeleton 的 ROLES 删 cmo → 红；还原 → 绿。
// 负例留证 2026-12-24（BUG-1136）：上方注释写 `COMPANY_ROLES = [...]`、真实数组删 `'cmo'` →
//   修复前正则取首处匹配假绿；改 TS AST 变量声明后 `FAIL roster-consistency`；还原 → 绿。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import type { GateContext } from './lib/worktree-files.ts'

const SPECS: ReadonlyArray<{ readonly file: string; readonly varName: string; readonly label: string; readonly subset?: boolean }> = [
  { file: 'packages/company-pack/src/host/run-bundle/bootstrap.ts', varName: 'COMPANY_ROLES', label: 'COMPANY_ROLES' },
  { file: 'packages/company-pack/src/lib/presence/presence-status.ts', varName: 'PRESET_KEYS', label: 'PRESET_KEYS' },
  { file: 'tools/lib/company/company-roles.ts', varName: 'COMPANY_ROLE_IDS', label: 'COMPANY_ROLE_IDS' },
  { file: 'tools/lib/company/delegation-model.ts', varName: 'FULL_ROLE_IDS', label: 'FULL_ROLE_IDS' },
  { file: 'checks/gates/company-skeleton.ts', varName: 'ROLES', label: 'company-skeleton ROLES' },
  { file: 'tools/lib/core/rehearsal.ts', varName: 'ROLES', label: 'rehearsal ROLES' },
  { file: 'checks/lanes/channel-matrix.entry.ts', varName: 'ROLES', label: 'channel-matrix ROLES' },
  {
    file: 'packages/company-pack/src/client/wiring/delegation-keys.ts',
    varName: 'DELEGATION_TOOL_KEYS',
    label: 'DELEGATION_TOOL_KEYS',
    subset: true,
  },
]

function unwrap(init: ts.Expression): ts.Expression {
  let cur = init
  for (;;) {
    if (ts.isAsExpression(cur) || ts.isSatisfiesExpression(cur) || ts.isParenthesizedExpression(cur)) {
      cur = cur.expression
      continue
    }
    return cur
  }
}

/** 用 AST 读真实顶层变量声明的字符串数组字面量（忽略注释与字符串里的同名文本；展开/非字面量元素 fail-closed）。 */
interface ArrayRead { readonly values: readonly string[]; readonly error: string | null }

function readArrayDeclaration(text: string, fileName: string, varName: string): ArrayRead {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const matches: string[][] = []
  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.name.text === varName && node.initializer !== undefined) {
      const init = unwrap(node.initializer)
      if (!ts.isArrayLiteralExpression(init)) {
        matches.push([])
        return
      }
      const values: string[] = []
      let badElement = false
      for (const el of init.elements) {
        const inner = unwrap(el)
        if (ts.isStringLiteralLike(inner)) values.push(inner.text)
        else badElement = true
      }
      if (badElement) matches.push([])
      else matches.push(values)
    }
    ts.forEachChild(node, visit)
  }
  ts.forEachChild(sf, visit)
  if (matches.length === 0) return { values: [], error: `找不到变量声明 ${varName}` }
  if (matches.length > 1) return { values: [], error: `${varName} 存在多份同名声明（含重复块/嵌套块），无法确定唯一清单` }
  const values = matches[0] ?? []
  if (values.length === 0) return { values: [], error: `${varName} 数组字面量为空或含非字符串字面量元素（不支持展开/表达式元素）` }
  return { values, error: null }
}

function ids(values: readonly string[]): string[] {
  return values
    .map(token => token === 'vp_cmo' ? 'cmo' : token.replace(/_/g, '-'))
    .sort()
}

export function run({ root, ok, fail }: GateContext): void {
  const problems: string[] = []
  let canonical: readonly string[] = []
  let canonicalSeen = false
  for (const spec of SPECS) {
    const path = join(root, spec.file)
    if (!existsSync(path)) { problems.push(`${spec.file} 缺失（名册清单不在）`); continue }
    const read = readArrayDeclaration(readFileSync(path, 'utf8'), spec.file, spec.varName)
    if (read.error !== null) {
      problems.push(`${spec.file} 找不到 ${spec.label} 字符串字面量数组（${read.error}）`)
      continue
    }
    const list = ids(read.values)
    if (!canonicalSeen) { canonical = list; canonicalSeen = true; continue }
    const baseline: readonly string[] = canonical
    if (spec.subset === true) {
      const extra = list.filter(id => !baseline.includes(id))
      if (extra.length > 0) problems.push(`${spec.file} 的 ${spec.label} 含非角色键：[${extra.join(', ')}]`)
    } else if (list.join(',') !== baseline.join(',')) {
      problems.push(`${spec.file} 的 ${spec.label} = [${list.join(', ')}] ≠ canonical [${baseline.join(', ')}]`)
    }
  }
  if (problems.length === 0 && canonical.length > 0) {
    ok(`roster-consistency（${String(SPECS.length)} 份角色清单一致：${canonical.join('/')}）`)
  } else {
    fail('roster-consistency', (problems.length > 0 ? problems : ['canonical 名册为空']).slice(0, 8).join('；'))
  }
}
