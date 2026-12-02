#!/usr/bin/env node
// 状态：常驻
// 排练场成型（轮间待办②「练习场 ≠ 运行场」）：runtime/rehearsal-workspace/ 幂等成型。
//
// 排练/探针脚本的默认 cwd 已经指到这里（清单唯一源 = 各脚本头注「何时跑」与 lib/rehearsal.mjs），
// 且启动时会自建（ensureRehearsalWorkspace）；本命令用于手动初始化/刷新参考镜像。
//
// 镜像什么、不动什么（详见 tools/lib/core/rehearsal.mjs 头注）：
//   刷新 = seed.json 的公司事实/章程（`kb/`，含 policy-lines / review-protocol / process-docs）
//   不动 = journal/（不镜像真实 journal）、deliverables/、排练会话写出的任何文件
// 真盘 company-workspace/ 零写入。用法：node tools/dev/rehearsal-init.mjs
import { repositoryRoot as ROOT } from '../lib/core/repository-layout.mjs'
import { ensureRehearsalWorkspace, REHEARSAL_REL } from '../lib/core/rehearsal.mjs'

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('用法：node tools/dev/rehearsal-init.mjs（幂等刷新 runtime/rehearsal-workspace/ 参考镜像，真盘零写入）')
  process.exit(0)
}
ensureRehearsalWorkspace(ROOT)
console.log(`rehearsal-init: 排练场就绪 ${REHEARSAL_REL}（参考镜像已刷新；排练产物未动；真盘零写入）`)
