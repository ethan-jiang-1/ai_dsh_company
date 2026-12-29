import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import {
  en,
  zh,
  type CompanyKey,
} from '../../packages/company-pack/src/client/locales.ts'

function extractPlaceholders(template: string): string[] {
  const names = new Set<string>()
  for (const match of template.matchAll(/\{(\w+)\}/g)) {
    if (match[1] !== undefined) names.add(match[1])
  }
  return [...names].sort()
}

function listClientSourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const abs = join(dir, entry)
    if (statSync(abs).isDirectory()) {
      out.push(...listClientSourceFiles(abs))
    } else if (/\.(?:ts|tsx)$/.test(entry)) {
      out.push(abs)
    }
  }
  return out
}

function isTranslatorCall(node: ts.CallExpression): boolean {
  const expr = node.expression
  if (ts.isIdentifier(expr) && expr.text === 't') return true
  if (ts.isPropertyAccessExpression(expr) && expr.name.text === 't') return true
  return false
}

describe('locales compile-time, runtime, and AST {param} parity', () => {
  it('keeps identical {param} placeholder sets across zh and en for every key', () => {
    const mismatches: string[] = []
    for (const key of Object.keys(zh) as CompanyKey[]) {
      const zhParams = extractPlaceholders(zh[key])
      const enParams = extractPlaceholders(en[key])
      if (zhParams.join(',') !== enParams.join(',')) {
        mismatches.push(`${key}: zh=[${zhParams.join(',')}] en=[${enParams.join(',')}]`)
      }
    }
    expect(mismatches).toEqual([])
  })

  it('verifies every literal t(key, { ... }) call in src/client passes exact required placeholder keys', () => {
    const clientRoot = join(ROOT, 'packages/company-pack/src/client')
    const dict = zh as Readonly<Record<string, string>>
    const problems: string[] = []
    let checked = 0
    for (const file of listClientSourceFiles(clientRoot)) {
      const text = readFileSync(file, 'utf8')
      const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS
      const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind)
      const visit = (node: ts.Node): void => {
        if (ts.isCallExpression(node) && isTranslatorCall(node) && node.arguments.length >= 1) {
          const first = node.arguments[0]
          if (first !== undefined && ts.isStringLiteralLike(first) && Object.hasOwn(dict, first.text)) {
            checked += 1
            const expected = extractPlaceholders(dict[first.text] ?? '')
            const second = node.arguments[1]
            if (expected.length > 0 && second === undefined) {
              const lc = source.getLineAndCharacterOfPosition(node.getStart(source))
              problems.push(`${file}:${String(lc.line + 1)} ${first.text} missing params {${expected.join(',')}}`)
            } else if (second !== undefined && ts.isObjectLiteralExpression(second)) {
              let hasSpread = false
              const provided = new Set<string>()
              for (const prop of second.properties) {
                if (ts.isSpreadAssignment(prop)) {
                  hasSpread = true
                } else if (ts.isPropertyAssignment(prop) || ts.isShorthandPropertyAssignment(prop)) {
                  if (ts.isIdentifier(prop.name) || ts.isStringLiteralLike(prop.name)) {
                    provided.add(prop.name.text)
                  } else {
                    hasSpread = true
                  }
                }
              }
              if (!hasSpread) {
                const missing = expected.filter(p => !provided.has(p))
                const extra = [...provided].filter(p => !expected.includes(p))
                if (missing.length > 0 || extra.length > 0) {
                  const lc = source.getLineAndCharacterOfPosition(node.getStart(source))
                  problems.push(`${file}:${String(lc.line + 1)} ${first.text} missing=[${missing.join(',')}] extra=[${extra.join(',')}]`)
                }
              }
            }
          }
        }
        ts.forEachChild(node, visit)
      }
      visit(source)
    }
    expect(checked).toBeGreaterThan(200)
    expect(problems).toEqual([])
  })

  it('covers defaultCompanyT placeholder substitution and roleText / canonicalRoleName unknown-role fallback', async () => {
    const { defaultCompanyT } = await import('../../packages/company-pack/src/client/locales.ts')
    const { canonicalRoleName, roleText } = await import('../../packages/company-pack/src/client/roles.ts')
    expect(defaultCompanyT('meta.language')).toBe('zh')
    expect(roleText('custom-seat', 'label', defaultCompanyT)).toBe('custom-seat')
    expect(roleText('custom-seat', 'label', defaultCompanyT, 'Fallback')).toBe('Fallback')
    expect(canonicalRoleName('vp-eng')).toBe('VP-Eng')
    expect(canonicalRoleName('unknown-seat')).toBe('unknown-seat')
  })
})
