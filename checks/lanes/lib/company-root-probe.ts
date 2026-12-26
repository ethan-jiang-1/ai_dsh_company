#!/usr/bin/env node
/**
 * company-root 进程探针（被 company-root-process.e2e 调用；不单独跑）。
 * 用法：node --import tsx/esm company-root-probe.ts write <ws> <rel> <text|--stdin> [delayMs]
 *      node --import tsx/esm company-root-probe.ts read  <ws> <rel>
 */
import { readFileSync } from 'node:fs'
import { readCompanyText, writeCompanyAtomic } from '../../../packages/company-pack/src/host/run-bundle/company-root.ts'

const [mode, workspace, rel, text, delay] = process.argv.slice(2)

if (mode === 'write') {
  if (workspace === undefined || rel === undefined || text === undefined) {
    throw new Error('用法：company-root-probe.ts write <ws> <rel> <text> [delayMs]')
  }
  if (delay !== undefined && Number(delay) > 0) {
    await new Promise(resolve => setTimeout(resolve, Number(delay)))
  }
  const payload = text === '--stdin' ? readFileSync(0, 'utf8') : text
  writeCompanyAtomic(workspace, rel, payload)
} else if (mode === 'read') {
  if (workspace === undefined || rel === undefined) {
    throw new Error('用法：company-root-probe.ts read <ws> <rel>')
  }
  process.stdout.write(readCompanyText(workspace, rel) ?? '<missing>')
} else {
  throw new Error(`unknown mode: ${String(mode)}`)
}
