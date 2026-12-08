/**
 * setup 调用形：pnpm 有内置 `setup` 命令，`pnpm setup --check` 会被 pnpm 自己解析
 * （clean clone 实测 `[ERROR] Unknown option: 'check'`）；带参数的入口必须走 node 脚本。
 *
 * 为什么钉：`tools/dev/setup.ts` 的帮助文本、bootstrap 与 fresh-clone 都写过 `pnpm setup --...`；
 * 它在 warm 机器上可能碰巧走脚本，在 clean clone 上直接失败（2026-11-11 实测）。
 * 判据 = 受管文件不出现 `pnpm setup --...`，CI 用 `pnpm exec tsx tools/dev/setup.ts --check`。
 *
 * 证明不了：pnpm 未来版本是否仍保留该内置命令（归 pnpm 合同）；只钉本仓的调用形。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'

const read = (rel: string) => readFileSync(join(ROOT, rel), 'utf8')

describe('setup 调用形', () => {
  it('禁止裸 pnpm setup（会被 pnpm v11 内建 setup 遮蔽）与 pnpm setup --...', () => {
    for (const rel of [
      'AGENTS.md',
      'tools/dev/setup.ts',
      'tools/dev/company.ts',
      'tools/release/release.ts',
      'packages/company-pack/scripts/prepack-check.mjs',
      'docs/guides/bootstrap.md',
      'docs/guides/repo-handoff.md',
      'docs/reference/commands.md',
      'docs/contracts/release.md',
      'tests/README.md',
      '.github/workflows/ci.yml',
      '.github/workflows/fresh-clone.yml',
      'README.md',
    ]) {
      expect(read(rel), `${rel} 不应出现 pnpm setup --...`).not.toMatch(/pnpm setup\s+--/)
      // 允许注释/警示语里写「勿写裸 `pnpm setup`」等反例提示，禁止实际命令行/表格出现裸 pnpm setup
      const stripped = read(rel).replace(/(?:勿写裸|禁止|不要|避[^\n]*|内置)\s*`?pnpm setup`?/g, '')
      expect(stripped, `${rel} 不应指示裸 pnpm setup（须写 pnpm run setup）`).not.toMatch(/(?:^|[\s$`(|])pnpm setup(?:\s|$|`)/m)
    }
    expect(read('.github/workflows/fresh-clone.yml')).toContain('pnpm exec tsx tools/dev/setup.ts --check')
    expect(read('tools/dev/setup.ts')).toContain('pnpm exec tsx tools/dev/setup.ts')
  })
})
