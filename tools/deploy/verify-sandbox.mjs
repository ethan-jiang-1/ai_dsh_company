#!/usr/bin/env node
// BUG-832: real confined-shell probe used by verify-docker inside the built image.
import { spawnSync } from 'node:child_process'
import { Context } from '@deepseek-ai/cordis'
import Sandbox from '@deepseek-ai/dsh-sandbox-local'

const ctx = new Context()
try {
  await ctx.plugin(Sandbox, {})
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
