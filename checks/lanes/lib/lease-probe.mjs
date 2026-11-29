#!/usr/bin/env node
/**
 * lease 探针（被 company-root-process.e2e 调用；不单独跑）。
 * 用法：node --import tsx/esm lease-probe.mjs <dshHome> [--hold-ms <ms>]
 * 输出：{ acquired, warning?, reason? }；拿到锁后按需保持再 release。
 */
import { acquireCompanyLease } from '../../../packages/company-pack/src/host/run-bundle/lease.ts'

const home = process.argv[2]
if (home === undefined) throw new Error('用法：lease-probe.mjs <dshHome> [--hold-ms <ms>]')
const holdIdx = process.argv.indexOf('--hold-ms')
const holdMs = holdIdx !== -1 ? Number(process.argv[holdIdx + 1] ?? 0) : 0
const result = acquireCompanyLease(home)
console.log(JSON.stringify(result.acquired
  ? { acquired: true, warning: result.warning }
  : { acquired: false, reason: result.reason }))
if (result.acquired) {
  if (holdMs > 0) await new Promise(resolve => setTimeout(resolve, holdMs))
  result.release()
}
