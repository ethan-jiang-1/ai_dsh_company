import { fileURLToPath } from 'node:url'
import tsconfigPaths from 'vite-tsconfig-paths'
import { defineConfig, type Plugin } from 'vitest/config'
import { standardDecoratorPlugin, vitestExecArgv } from './vendor/dsh/vitest.shared.ts'
import { applyHotspotMutantTransform } from './checks/lib/hotspot-mutants.ts'
import { lowerProcessPriority, vitestWorkerBudget } from './tools/lib/core/cpu-budget.ts'

// 并发上限与让路优先级（BUG-406 + cpu-budget）：禁止默认按全核派生 OS 子进程打满本机 CPU；
// 本地非 CI 降到 nice 10（fork 自动继承，DSH_NO_NICE=1 可关），负载高时自动退让。
// 可通过 VITEST_MAX_WORKERS / DSH_TEST_WORKERS 或命令行 `--maxWorkers=N` 显式覆盖。
lowerProcessPriority()
const defaultMaxWorkers = vitestWorkerBudget()

// keyless 层（单元/集成）：`pnpm test`。
// 源码面解析：经 tsconfig paths 把 @deepseek-ai/* 指到 vendor 的 src（DSH 纪律：
// vitest 一律走 paths 指 src，绝不走 exports 到 lib——否则加载第二份模块单例）。
export default defineConfig({
  // 单一 React：干净 clone 的 vendor 安装会落下第二份 react（vendor/dsh/node_modules），
  // 与根 react-dom 的 dispatcher 不同源 → 源码面组件在 react-dom/server 下 hooks 报 null
  // （2026-11-13 clean clone 实测 tab-copy.spec）。dedupe 让测试面只保留根副本。
  resolve: {
    dedupe: ['react', 'react-dom'],
    alias: [
      // 单一 React/ReactDOM 显式锚定根副本：0.2.2 vendor/dsh 下安装了独立 react-dom，
      // 仅靠 dedupe 不足以阻止 client-runtime 源码面加载第二份 react-dom 导致 hooks dispatcher 为 null。
      { find: /^react$/, replacement: fileURLToPath(new URL('./node_modules/react/index.js', import.meta.url)) },
      { find: /^react\/jsx-runtime$/, replacement: fileURLToPath(new URL('./node_modules/react/jsx-runtime.js', import.meta.url)) },
      { find: /^react\/jsx-dev-runtime$/, replacement: fileURLToPath(new URL('./node_modules/react/jsx-dev-runtime.js', import.meta.url)) },
      { find: /^react-dom$/, replacement: fileURLToPath(new URL('./node_modules/react-dom/index.js', import.meta.url)) },
      { find: /^react-dom\/client$/, replacement: fileURLToPath(new URL('./node_modules/react-dom/client.js', import.meta.url)) },
      { find: /^react-dom\/server$/, replacement: fileURLToPath(new URL('./node_modules/react-dom/server.node.js', import.meta.url)) },
      { find: '@deepseek-ai/cordis', replacement: fileURLToPath(new URL('./vendor/dsh/vendor/cordis/src/index.ts', import.meta.url)) },
      { find: '@deepseek-ai/cordis-plugin-loader', replacement: fileURLToPath(new URL('./vendor/dsh/vendor/loader/src/index.ts', import.meta.url)) },
      { find: '@deepseek-ai/cordis-plugin-include', replacement: fileURLToPath(new URL('./vendor/dsh/vendor/include/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-session$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/core/session/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-session-store$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/core/session-store/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-session-data$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/core/session-data/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-session-data-persisted$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/session/session-data-persisted/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-scope$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/core/scope/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-tools$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/core/tools/src/index.ts', import.meta.url)) },
      { find: '@deepseek-ai/dsh-client-locale/client', replacement: fileURLToPath(new URL('./vendor/dsh/packages/client/locale/src/client/index.ts', import.meta.url)) },
      { find: '@deepseek-ai/dsh-client-ui-renderer/client', replacement: fileURLToPath(new URL('./vendor/dsh/packages/client/ui-renderer/src/client/index.ts', import.meta.url)) },
      { find: '@deepseek-ai/dsh-client-ui-slots/client', replacement: fileURLToPath(new URL('./vendor/dsh/packages/client/ui-slots/src/client/index.ts', import.meta.url)) },
      { find: '@deepseek-ai/dsh-client-ui-primitives/client', replacement: fileURLToPath(new URL('./vendor/dsh/packages/client/ui-primitives/src/client/index.ts', import.meta.url)) },
      { find: '@deepseek-ai/dsh-client-ui-dockkit/client', replacement: fileURLToPath(new URL('./vendor/dsh/packages/client/ui-dockkit/src/client/index.ts', import.meta.url)) },
      { find: '@deepseek-ai/dsh-client-ui-sidebar-right/tab-registry', replacement: fileURLToPath(new URL('./vendor/dsh/packages/client/ui-sidebar-right/src/client/tab-registry.ts', import.meta.url)) },
      { find: '@deepseek-ai/dsh-remote-mock', replacement: fileURLToPath(new URL('./vendor/dsh/packages/test-support/remote-mock/src/index.ts', import.meta.url)) },
      { find: '@deepseek-ai/dsh-client-test-runtime/assembly/bundle-roster', replacement: fileURLToPath(new URL('./vendor/dsh/packages/test-support/client-runtime/src/assembly/bundle-roster.ts', import.meta.url)) },
      { find: '@deepseek-ai/dsh-client-test-runtime/assembly', replacement: fileURLToPath(new URL('./vendor/dsh/packages/test-support/client-runtime/src/assembly/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-client-test-runtime$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/test-support/client-runtime/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-agent-loop-testkit$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/test-support/agent-loop-testkit/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-tool-testkit$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/test-support/tool-testkit/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-llm-mock-server$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/test-support/llm-mock-server/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-loader-smoke$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/test-support/loader-smoke/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-llm-replay$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/test-support/llm-replay/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-session-snapshot$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/test-support/session-snapshot/src/index.ts', import.meta.url)) },
      // 台阶四 level 1（host-loader-composition.spec）：真 Loader boot 所需的 host 侧真服务，同款源码面 alias。
      { find: /^@deepseek-ai\/dsh-agent$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/core/agent/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-system-prompt$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/core/system-prompt/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-user-approval$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/interaction/user-approval/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-commands$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/interaction/commands/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-workspace$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/workspace/workspace/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-storage$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/storage/storage/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-storage-json$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/storage/storage-json/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-storage-domain$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/storage/storage-domain/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-session-persistence-jsonl$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/session/session-persistence-jsonl/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-session-projection$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/session/session-projection/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-tool-registry-native$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/core/tool-registry-native/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-llm$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/llm/llm/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-tool-call-timeout-policy$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/guard/timeout-policy/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-repeat-tool-reminder$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/guard/repeat-tool-reminder/src/index.ts', import.meta.url)) },
      { find: /^@deepseek-ai\/dsh-util-values$/, replacement: fileURLToPath(new URL('./vendor/dsh/packages/util/values/src/index.ts', import.meta.url)) },
    ],
  },
  plugins: [
    standardDecoratorPlugin(),
    tsconfigPaths({
      // vendor/dsh/tsconfig.base.json 同时列为原生项目：extends 链继承的 paths 在本仓根解析时
      // 基址错位（实测 @deepseek-ai/dsh-client-modules/client 解析出 packages/packages 翻倍路径、
      // 落到构建产物 lib）——原生项目让同一份 paths 以 vendor 根为基址正确落 src 源码面。
      projects: ['./tsconfig.json', './vendor/dsh/tsconfig.base.json'],
    }),
    ...(process.env.HOTSPOT_MUTANT_ID === undefined || process.env.HOTSPOT_MUTANT_ID === ''
      ? []
      : [
          ((): Plugin => {
            const mutantId = process.env.HOTSPOT_MUTANT_ID
            let logged = false
            return {
              name: 'hotspot-mutant-in-memory',
              enforce: 'pre',
              transform(code, id) {
                return applyHotspotMutantTransform(mutantId, code, id, (cleanId) => {
                  if (!logged) {
                    logged = true
                    console.error(`[HOTSPOT-MUTANT-APPLIED:${String(mutantId)}] ${cleanId}`)
                  }
                })
              },
            }
          })(),
        ]),
  ],
  test: {
    allowOnly: false,
    retry: 0,
    include: ['tests/**/*.spec.{ts,tsx}'],
    setupFiles: [
      './tests/support/single-react.ts',
      './tests/support/test-proxy-env.ts',
      './tests/support/block-happy-dom-origin-fetch.ts',
    ],
    // 防止 `pnpm -C vendor/dsh install` 后 vendor 包的外部依赖（如 @testing-library/react）
    // 绕过 Vite resolve.alias 加载 vendor/dsh/node_modules/.pnpm 中的第二份 react-dom（hooks dispatcher 为 null）。
    server: {
      deps: {
        inline: [
          /@testing-library\/react/,
          /@radix-ui\//,
          /@tanstack\/react-virtual/,
          /zustand/,
          /use-sync-external-store/,
          /lucide-react/,
        ],
      },
    },
    pool: 'forks',
    execArgv: vitestExecArgv,
    maxWorkers: defaultMaxWorkers,
    // 60s（2026-12-08 由 30s 上调）：重客户端用例（真实 Cordis + SlotRenderer 全装配）在本机负载下实测
    // 单例 8–50s，30s 会让 `pnpm test` / `coverage:ratchet` 随机红（三次实测各命中不同用例，隔离复跑全绿）。
    // 超时不是性能判据——性能预算归 tests/repo/budget/scale-budget.spec.ts（N 次取最小值）；这里只兜真挂死。
    testTimeout: 60_000,
    // coverage = **关键模块阈值档**（2026-11-03 Phase 4；原 2026-10-21 观察档升级）。
    // 只统计自写树——tsconfig paths 按设计把 @deepseek-ai/* 指向 vendor src，不收窄会把 vendor
    // 全树算进来淹没读数。全局不设阈值；下列高风险模块有下限，`pnpm test:coverage` 低于即红。
    // `pnpm test` 仍不跑 coverage（秒级）；全量覆盖率棘轮下沉至 `release:verify`、每周 CI 与手动 `pnpm coverage:ratchet`，不塞进 pre-push 热路径。
    coverage: {
      provider: 'v8',
      include: [
        'packages/company-pack/src/**/*.{ts,tsx}',
        'tools/lib/**/*.ts',
        'checks/lib/*.ts',
        'probes/lib/*.ts',
      ],
      reporter: ['text'],
      thresholds: {
        'packages/company-pack/src/client/contract/context-wiring.ts': { statements: 90, branches: 85 },
        'packages/company-pack/src/client/wiring/member-navigation.ts': { statements: 95, branches: 80 },
        'packages/company-pack/src/client/wiring/title-state.ts': { statements: 95, branches: 90 },
        'packages/company-pack/src/host/workspace/workspace-resolution.ts': { statements: 85, branches: 75 },
        'packages/company-pack/src/host/run-bundle/runtime-guard.ts': { statements: 70, branches: 60 },
        'packages/company-pack/src/client/index.ts': { statements: 80, branches: 55 },
        'packages/company-pack/src/client/contract/use-company-data.ts': { statements: 95, branches: 85 },
        'packages/company-pack/src/host/commands/deliverables-command.ts': { statements: 90, branches: 70 },
        'packages/company-pack/src/host/ledger/catalog-state.ts': { statements: 80, branches: 70 },
        'packages/company-pack/src/host/ledger/presented-ledger.ts': { statements: 70, branches: 55 },
      },
    },
  },
})
