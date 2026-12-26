#!/usr/bin/env node
// 状态：常驻（S4 verify-docker / deploy_sim 的容器沙箱真探活）
// 何时跑：verify-docker 构建镜像后的容器产物检查阶段与 deploy_sim 运行时沙箱验收。
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { repositoryRoot as ROOT } from '../lib/core/repository-layout.ts'

type SandboxFace = {
  confine: (argv: readonly string[], policy: { mode: 'read-only'; workspaceRoot: string }) => Promise<{ argv: string[]; enforcement: string }>
}
type ContextFace = {
  plugin: (plugin: unknown, config: object) => Promise<unknown>
  sandbox: SandboxFace
  fiber: { dispose: () => Promise<unknown> }
}

function resolveRuntimeSpecifier(specifier: string): string {
  const deployedPkg = join(ROOT, 'dsh', 'package.json')
  if (!existsSync(deployedPkg)) return specifier
  const dshRequire = createRequire(deployedPkg)
  try {
    return pathToFileURL(dshRequire.resolve(specifier)).href
  } catch {
    const basePkg = dshRequire.resolve('@deepseek-ai/dsh-base/package.json')
    return pathToFileURL(createRequire(basePkg).resolve(specifier)).href
  }
}

const load = async (specifier: string): Promise<Record<string, unknown>> => {
  const loaded: unknown = await import(resolveRuntimeSpecifier(specifier))
  return loaded as Record<string, unknown>
}
const cordis = await load('@deepseek-ai/cordis')
const sandboxModule = await load('@deepseek-ai/dsh-sandbox-local')
const ContextCtor = cordis.Context as new () => ContextFace
const ctx = new ContextCtor()
try {
  await ctx.plugin(sandboxModule.default, {})
  const confined = await ctx.sandbox.confine(['/bin/sh', '-c', 'printf sandbox-ok'], {
    mode: 'read-only',
    workspaceRoot: '/tmp',
  })
  const result = spawnSync(confined.argv[0] ?? '', confined.argv.slice(1), { encoding: 'utf8', timeout: 15_000 })
  if (result.error !== undefined || result.status !== 0 || !result.stdout.includes('sandbox-ok')) {
    console.error('verify-sandbox: confined bash failed', result.error?.message ?? '', result.stderr, result.stdout)
    process.exit(1)
  }
  console.log(`verify-sandbox: PASS confined bash (${confined.enforcement})`)
} finally {
  await ctx.fiber.dispose()
}
