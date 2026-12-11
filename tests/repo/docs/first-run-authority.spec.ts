/**
 * dim5 守卫：fresh clone 首跑命令序列只允许在 docs/guides/bootstrap.md 的代码块里出现（唯一权威）。
 *
 * 为什么：首跑序列曾同时写在 AGENTS 命令表、bootstrap §一、repo-handoff §1 三处，写法还略有差异，
 * 接手者需要猜哪份为准（维 5 缺口）。其他文档只能用一句指针指向 bootstrap。
 * 参考索引 docs/reference/commands.md 只按命令名列表，不是可执行序列，不计入。
 */
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = join(import.meta.dirname, '../../..')
const AUTHORITY = 'docs/guides/bootstrap.md'
const REFERENCE_INDEX = 'docs/reference/commands.md'
/** 首跑序列的标志命令（出现即视为在复述首跑序列）。 */
const FIRST_RUN_MARKERS = [
  /^\s*git submodule update --init/,
  /^\s*pnpm bundle:init\b/,
  /^\s*pnpm run setup\b/,
  /^\s*pnpm -C vendor\/dsh install --frozen-lockfile/,
]

function markdownFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, name.name)
    if (name.isDirectory()) {
      if (name.name === 'node_modules' || name.name === 'assets') continue
      markdownFiles(full, out)
    } else if (name.name.endsWith('.md')) {
      out.push(full)
    }
  }
  return out
}

/** 返回文件中位于 ``` 代码块内、命中首跑标志的行（`文件:行` 形式）。 */
function firstRunLinesInFences(file: string): string[] {
  const hits: string[] = []
  let inFence = false
  readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
    if (line.trimStart().startsWith('```')) {
      inFence = !inFence
      return
    }
    if (inFence && FIRST_RUN_MARKERS.some(re => re.test(line))) {
      hits.push(`${relative(ROOT, file)}:${String(index + 1)}`)
    }
  })
  return hits
}

describe('首跑唯一权威（bootstrap §一）', () => {
  it('首跑命令序列只出现在 bootstrap.md 代码块中', () => {
    const files = [join(ROOT, 'AGENTS.md'), ...markdownFiles(join(ROOT, 'docs')), join(ROOT, 'README.md')]
    expect(files.length).toBeGreaterThan(1)
    const offenders = files
      .filter(f => relative(ROOT, f) !== AUTHORITY && relative(ROOT, f) !== REFERENCE_INDEX)
      .flatMap(firstRunLinesInFences)
    expect(offenders).toEqual([])
  })

  it('bootstrap.md 确实承载首跑序列（权威不能是空的）', () => {
    expect(firstRunLinesInFences(join(ROOT, AUTHORITY)).length).toBeGreaterThan(0)
  })

  it('bootstrap 首跑代码块含验收尾段（删掉后半段会红）', () => {
    const text = readFileSync(join(ROOT, AUTHORITY), 'utf8')
    const fence = text.split('```sh')[1]?.split('```')[0] ?? ''
    expect(fence).toMatch(/git submodule update --init/)
    expect(fence).toMatch(/pnpm bundle:init/)
    expect(fence).toMatch(/pnpm run setup/)
    expect(fence).toMatch(/tsx tools\/dev\/setup\.ts --check/)
    expect(fence).toMatch(/pnpm verify && pnpm test && pnpm typecheck/)
  })
})
