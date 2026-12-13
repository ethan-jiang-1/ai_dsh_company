/**
 * happy-dom 默认源 fetch 防泄漏与 coverage-ratchet 并行直失败守卫（BUG-665 根治）。
 *
 * 判据：
 * 1. `checks/audit/coverage-ratchet.ts` 已拆除 `BUG-665` 单 worker 串行掩盖重试（`status = runCoverage(1)`），
 *    任何并行失败必须直接报错退出，不再掩盖并发故障。
 * 2. `vitest.config.ts` 注册 `tests/support/block-happy-dom-origin-fetch.ts`，拦截未 stub 的 happy-dom 默认源
 *    （`http(s)://localhost:3000` / `127.0.0.1:3000` / `[::1]:3000`）请求并 fail-loud，同时放行非 3000 端口。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { URL as NodeURL } from 'node:url'
import { describe, expect, it, vi } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import {
  createGuardedFetch,
  HAPPY_DOM_FETCH_GUARD_SYMBOL,
  isBlockedHappyDomOriginUrl,
  resolveBlockedHappyDomOriginUrl,
} from '../support/block-happy-dom-origin-fetch.ts'

const RATCHET_SOURCE = readFileSync(join(ROOT, 'checks/audit/coverage-ratchet.ts'), 'utf8')
const VITEST_CONFIG_SOURCE = readFileSync(join(ROOT, 'vitest.config.ts'), 'utf8')

describe('coverage-ratchet 并行直失败与 happy-dom 默认源防泄漏（BUG-665）', () => {
  // 负例留证 2026-12-09：BUG-665（2026-12-13 根治）。恢复 runCoverage(1) 回退或移除 setup 守卫/放开 *:3000 即红。
  it('BUG-665：已拆除单 worker 重试掩盖分支，并行失败直接报错不降级串行', () => {
    expect(RATCHET_SOURCE).toContain('const status = runCoverage(maxWorkers)')
    expect(RATCHET_SOURCE).not.toContain('status = runCoverage(1)')
    expect(RATCHET_SOURCE).not.toContain('改用单 worker 重试一次（BUG-665）')
    expect(VITEST_CONFIG_SOURCE).toContain('./tests/support/block-happy-dom-origin-fetch.ts')
    expect(Reflect.get(globalThis.fetch, HAPPY_DOM_FETCH_GUARD_SYMBOL)).toBe(true)
  })

  it('拦截 happy-dom 默认源 *:3000 且放行非 3000 端口的测试 mock server', async () => {
    expect(isBlockedHappyDomOriginUrl('/open-in-app/apps')).toBe(true)
    expect(isBlockedHappyDomOriginUrl('http://localhost:3000/open-in-app/apps')).toBe(true)
    expect(isBlockedHappyDomOriginUrl('https://127.0.0.1:3000/api/rpc')).toBe(true)
    expect(isBlockedHappyDomOriginUrl('http://[::1]:3000/open-in-app/apps')).toBe(true)
    expect(isBlockedHappyDomOriginUrl(new Request('http://localhost:3000/x'))).toBe(true)
    expect(resolveBlockedHappyDomOriginUrl(new NodeURL('http://localhost:3000/open-in-app/apps'))).toBe(
      'http://localhost:3000/open-in-app/apps',
    )
    expect(resolveBlockedHappyDomOriginUrl(new NodeURL('http://127.0.0.1:41234/v1/messages'))).toBeNull()

    expect(isBlockedHappyDomOriginUrl('http://127.0.0.1:41234/v1/messages')).toBe(false)
    expect(isBlockedHappyDomOriginUrl('http://localhost:41234/v1/messages')).toBe(false)
    expect(isBlockedHappyDomOriginUrl('data:text/plain,ok')).toBe(false)
    expect(isBlockedHappyDomOriginUrl('::not-a-valid-url::', 'not-a-base')).toBe(false)

    const delegate = vi.fn(async () => new Response('ok', { status: 200 }))
    const blocked: string[] = []
    const guarded = createGuardedFetch(delegate, {
      onBlocked: (url) => {
        blocked.push(url)
      },
    })

    await expect(guarded('/open-in-app/apps')).rejects.toThrow(
      'Blocked unmocked happy-dom origin fetch: http://localhost:3000/open-in-app/apps',
    )
    expect(delegate).not.toHaveBeenCalled()
    expect(blocked).toEqual(['http://localhost:3000/open-in-app/apps'])

    const allowedResp = await guarded('http://127.0.0.1:41234/v1/messages')
    expect(allowedResp.status).toBe(200)
    expect(delegate).toHaveBeenCalledTimes(1)
  })
})
