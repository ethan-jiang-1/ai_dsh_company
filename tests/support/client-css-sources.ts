import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

function resolveClientRoot(): string {
  let dir = import.meta.url.startsWith('file:')
    ? dirname(fileURLToPath(import.meta.url))
    : resolve('.')
  for (let i = 0; i < 8; i += 1) {
    if (existsSync(join(dir, 'pnpm-workspace.yaml'))) {
      return resolve(dir, 'packages/company-pack/src/client')
    }
    const parent = dirname(dir)
    if (parent === dir) break
    dir = parent
  }
  return resolve('packages/company-pack/src/client')
}

const CLIENT_ROOT = resolveClientRoot()

function walkCssFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkCssFiles(full))
    else if (entry.name.endsWith('.css')) out.push(full)
  }
  return out
}

/** 列出 `src/client/` 下的 `global.css` 与全部 `*.module.css`（确定排序，供无浏览器单测扫描）。 */
export function listClientCssFiles(): string[] {
  return walkCssFiles(CLIENT_ROOT).sort()
}

/** 读取 `packages/company-pack/src/client/ui/global.css` 源码。 */
export function readClientGlobalCss(): string {
  return readFileSync(join(CLIENT_ROOT, 'ui/global.css'), 'utf8')
}

/** 读取 `src/client/` 下指定相对路径的单份 `.css` 文件源码。 */
export function readClientCssFile(relPath: string): string {
  return readFileSync(join(CLIENT_ROOT, relPath), 'utf8')
}

/** 拼接读取 `src/client/` 全部 `.css` 源码（`global.css` + 全部 `*.module.css`）。 */
export function readAllClientCss(): string {
  return listClientCssFiles().map(file => readFileSync(file, 'utf8')).join('\n')
}
