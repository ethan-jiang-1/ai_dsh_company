#!/usr/bin/env node
// 状态：常驻（手动，生成 S4-local Docker 初始 env）
// 何时跑：仅首次 docker compose up 前生成 gitignored 的 runtime/deploy/s4-local.env；已有部署轮换 token 请用 tools/deploy/rotate-seat-tokens.ts。
/**
 * Generate the local S4 Docker env file. Tokens are random; DEEPSEEK_API_KEY is
 * read from the process env or the dev credentials file and never printed.
 * Usage: tsx tools/deploy/prepare-env.ts [--out runtime/deploy/s4-local.env]
 */
import { randomBytes } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { parse } from 'yaml'
import { repositoryRoot as ROOT } from '../lib/core/repository-layout.ts'

function argValue(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`)
  return index === -1 ? undefined : process.argv[index + 1]
}

function deepSeekKey(): string {
  const fromEnv = process.env.DEEPSEEK_API_KEY
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '') return fromEnv.trim()
  const credentials = join(ROOT, 'runtime/harness-home/.credentials.yaml')
  if (!existsSync(credentials)) return ''
  const parsed = parse(readFileSync(credentials, 'utf8')) as { readonly refs?: { readonly DEEPSEEK_API_KEY?: unknown } } | null
  if (parsed === null || typeof parsed !== 'object') return ''
  const value = parsed.refs?.DEEPSEEK_API_KEY
  return typeof value === 'string' ? value.trim() : ''
}

const out = resolve(argValue('out') ?? join(ROOT, 'runtime/deploy/s4-local.env'))
if (existsSync(out) && !process.argv.includes('--force')) {
  throw new Error(`refusing to overwrite existing env file: ${out} (use --force or rotate-seat-tokens.ts)`)
}
const token = (): string => randomBytes(32).toString('hex')
const key = deepSeekKey()
const lines = [
  'DSH_HUB_COMPANY_ID=dsh-company-s4-local',
  'DSH_HUB_HOST_PORT=3180',
  `DSH_HUB_ADMIN_TOKEN=${token()}`,
]
const roles = ['ceo', 'cfo', 'cmo', 'vp-eng', 'vp-sales', 'coo'] as const
for (const [index, role] of roles.entries()) {
  const envKey = role.toUpperCase().replace(/-/gu, '_')
  const port = 3181 + index
  lines.push(
    `DSH_NODE_TOKEN_${envKey}=${token()}`,
    `DSH_HUB_TOKEN_${envKey}=${token()}`,
    `DSH_${envKey}_PUBLIC_URL=http://127.0.0.1:${String(port)}`,
    `DSH_${envKey}_TRUSTED_HOSTS=127.0.0.1:${String(port)},localhost:${String(port)}`,
  )
}
lines.push(`DEEPSEEK_API_KEY=${key}`, '')
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, lines.join('\n'), { mode: 0o600 })
chmodSync(out, 0o600)
console.log(`s4-local env written: ${out} (tokens generated${key === '' ? '; DEEPSEEK_API_KEY missing' : '; API key loaded'})`)
