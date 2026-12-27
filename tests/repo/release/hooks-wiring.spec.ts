/**
 * pre-push 接线一处实现（2026-11-11 接手审计 Y5）。
 *
 * 为什么：core.hooksPath 只在 `source tools/dev/env.sh` 里设置；clean clone 不 source 就 push 时
 * verify/test 静默跳过。prepare 把接线前移到 `pnpm install`，tools/dev/env.sh 复用同一实现。
 * 判据 = 根 package.json 的 prepare 指向 tools/dev/hooks-install.mjs，tools/dev/env.sh 不再自己写
 * `git config core.hooksPath`。
 *
 * 证明不了：git 配置真的写入（行为证据 = 手动跑 `node tools/dev/hooks-install.mjs` 后
 * `git config --get core.hooksPath`）；只证明接线入口没有第二份实现。
 */
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'

const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8')

describe('pre-push 与 pre-commit hook 接线', () => {
  it('pnpm install 的 prepare 与 tools/dev/env.sh 都走 tools/dev/hooks-install.mjs', () => {
    const pkg = JSON.parse(read('package.json')) as { scripts?: Record<string, string> }
    expect(pkg.scripts?.prepare).toBe('node tools/dev/hooks-install.mjs')
    expect(read('tools/dev/env.sh')).toContain('tools/dev/hooks-install.mjs')
    expect(read('tools/dev/env.sh')).not.toContain('config core.hooksPath')
  })

  it('hooks-install 把 core.hooksPath 设到 .githooks', () => {
    const text = read('tools/dev/hooks-install.mjs')
    expect(text).toContain('core.hooksPath')
    expect(text).toContain("join(repositoryRoot, '.githooks')")
    expect(text).not.toMatch(/from\s+['"](?!node:)/)
  })

  it('.githooks/pre-commit 具备可执行权限并强守 vendor/dsh 零改动与升 pin 对齐', () => {
    const preCommitPath = join(ROOT, '.githooks/pre-commit')
    const mode = statSync(preCommitPath).mode
    expect(mode & 0o111, '.githooks/pre-commit 必须具备可执行权限').not.toBe(0)
    const text = read('.githooks/pre-commit')
    expect(text).toContain('git diff --cached --name-only -- vendor/dsh')
    expect(text).toContain('DSH_ALLOW_VENDOR_PIN_BUMP')
    expect(text).toContain('expectedSha')
    expect(text).toContain('compat-tags.json')
    expect(text).toContain('status --porcelain')
  })

  it('tools/repo/sync-dsh.ts 强守 RC/正式版渠道正则与人审声明', () => {
    const text = read('tools/repo/sync-dsh.ts')
    expect(text).toContain('PIN_CHANNEL_PATTERN')
    expect(text).toContain('assertProcessReview')
    expect(text).toContain('DSH_ALLOW_VENDOR_PIN_BUMP=1')
    expect(text).toContain('--staged')
  })

  it('.githooks/pre-push 具备可执行权限并在 run-gates 前按未设置默认导出 NODE_COMPILE_CACHE', () => {
    const prePushPath = join(ROOT, '.githooks/pre-push')
    const mode = statSync(prePushPath).mode
    expect(mode & 0o111, '.githooks/pre-push 必须具备可执行权限').not.toBe(0)
    const text = read('.githooks/pre-push')
    const executed = text.split('\n').filter(line => !/^\s*#/.test(line)).join('\n')
    const guardIdx = executed.indexOf('-z "${NODE_COMPILE_CACHE:-}"')
    const exportIdx = executed.indexOf('export NODE_COMPILE_CACHE="$repo_root/runtime/cache/node-compile-cache"')
    const runGatesIdx = executed.indexOf('node --import tsx/esm checks/run-gates.ts')
    expect(guardIdx, '.githooks/pre-push 应先判断 NODE_COMPILE_CACHE 未设置').toBeGreaterThan(-1)
    expect(exportIdx, '.githooks/pre-push 应默认导出仓内 runtime/cache/node-compile-cache').toBeGreaterThan(guardIdx)
    expect(runGatesIdx, '.githooks/pre-push 必须在 run-gates 前设置 NODE_COMPILE_CACHE').toBeGreaterThan(exportIdx)
  })
})
