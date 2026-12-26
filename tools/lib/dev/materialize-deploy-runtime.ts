/**
 * Materializes workspace symlinks inside a `pnpm deploy --prod --legacy` directory
 * that still point back into the monorepo (`vendor/dsh`), copying each referenced
 * package at most once into `<deployRoot>/.vendor-pkgs/` and verifying zero external
 * or dangling symlinks remain before copying `<deployRoot>` into a slim runtime stage.
 */
import { cpSync, lstatSync, mkdirSync, readdirSync, realpathSync, symlinkSync, unlinkSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'

function shouldCopyEntry(sourcePath: string): boolean {
  const name = basename(sourcePath)
  return name !== 'node_modules' && name !== 'tests' && name !== '.git' && !name.endsWith('.tsbuildinfo')
}

export function materializeExternalWorkspaceSymlinks(deployRoot: string, vendorRoot: string): number {
  const root = realpathSync(resolve(deployRoot))
  const vendor = realpathSync(resolve(vendorRoot))
  const pool = join(root, '.vendor-pkgs')
  const copied = new Set<string>()

  const materialize = (realTarget: string): string => {
    const rel = relative(vendor, realTarget)
    const dest = join(pool, rel)
    if (!copied.has(dest)) {
      copied.add(dest)
      mkdirSync(dirname(dest), { recursive: true })
      const isDir = lstatSync(realTarget).isDirectory()
      cpSync(realTarget, dest, {
        recursive: isDir,
        dereference: false,
        filter: shouldCopyEntry,
      })
      if (isDir) walk(dest)
    }
    return dest
  }

  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isSymbolicLink()) {
        let real: string
        try {
          real = realpathSync(full)
        } catch {
          continue
        }
        if (real === vendor || real.startsWith(`${vendor}${sep}`)) {
          const dest = materialize(real)
          unlinkSync(full)
          symlinkSync(relative(dirname(full), dest), full)
        }
      } else if (entry.isDirectory() && full !== pool) {
        walk(full)
      }
    }
  }
  walk(root)

  const verify = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isSymbolicLink()) {
        let real: string
        try {
          real = realpathSync(full)
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
            // Uninstalled cross-platform optionalDependency symlink (e.g. dsh-cua-macos on Linux).
            unlinkSync(full)
            continue
          }
          throw error
        }
        if (real !== root && !real.startsWith(`${root}${sep}`)) {
          throw new Error(`external symlink remains after materialize: ${full} -> ${real}`)
        }
        // Ensure target exists as a real file/dir inside deployRoot.
        lstatSync(real)
      } else if (entry.isDirectory()) {
        verify(full)
      }
    }
  }
  verify(root)
  return copied.size
}
