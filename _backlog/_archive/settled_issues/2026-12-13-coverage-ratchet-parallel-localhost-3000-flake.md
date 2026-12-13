---
status: 已结
opened: 2026-12-13
---

# 治理：coverage:ratchet 并行 ECONNREFUSED localhost:3000 偶发崩溃根治（消除 BUG-665 单 worker 兜底）

> 立卡：2026-12-13 ｜ 结案：2026-12-13 ｜ 状态：已结 ｜ 类型：Task ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent（独立盲审 c43579af-44bb-4781-b048-bb253f47cd0a）— blocker=0
>
> **结论/去向**：note — [关闭成本、CI 缓存与并行 Flake 治理 Note](../../../notes/implemented/process/2026-12-13-closing-cost-ci-cache-and-flake-governance.md)

**问题与期望结果：** 核查兄弟仓（`ai_dsh_bsimulation`）记录的端口竞争 / Flake 清零与 Windows 路径归一问题后，确认本仓已规避端口分配碰撞与 Windows canary 路径差异，但仍残留一处以「串行重试」掩盖的并发 flake 债：`checks/audit/coverage-ratchet.ts`（L132–138）保留了 `BUG-665` 兜底，当全量覆盖率（355 文件 / 3,668 用例）在并行 worker 下触发 `ECONNREFUSED ::1:3000 / 127.0.0.1:3000` unhandled rejection 导致 worker 非零退出时，自动降级 `--maxWorkers 1` 重跑整套覆盖率。期望结果：定位并清除在 happy-dom 默认源上真实发起 `localhost:3000` 网络请求（且未 mock 兜住）的客户端代码/用例，在测试支撑层建立未拦截网络请求的 fail-loud 绊线，并随后退役 `coverage-ratchet.ts` 的单 worker 兜底重试。

**当前情况：** 2026-12-13 核查结果如下：

1. **残留的已知并发 Flake（未根治）**：
   - 归档卡 [BUG-665](../fixed_bugs/BUG-665-coverage-ratchet-uses-parallel-workers-and-becomes-nondeterministic.md)（L43–45, L63–66）明文记录 `## 遗留（另案）`：「套件里有一处客户端代码在 happy-dom 默认源（`http://localhost:3000`）上尝试连接，失败时以 unhandled rejection 形式打印……根因未定位」。
   - 当前实现 `checks/audit/coverage-ratchet.ts`（L132–138）在 `maxWorkers > 1` 失败时直接打印 `改用单 worker 重试一次（BUG-665）` 并重跑全量 V8 覆盖率。
   - 代价与风险：CI `49074692187` 正常单次并行 `coverage:ratchet` 耗时约 118s（`maxWorkers=2`），一旦撞中该 unhandled rejection 会触发第二次全量 `--maxWorkers 1` 重跑，把收尾耗时翻倍至数分钟；更危险的是，「并行失败即串行重跑」会同步掩盖未来真正由并行竞争或跨用例状态污染引发的覆盖率测试回归（当前并由 `tests/tools/coverage-ratchet-retry.spec.ts` 锁定该重试分支存在）。

2. **对照核实本仓已健康/已免疫面（明确排除，不重复立项）**：
   - **端口竞争（对比兄弟仓 `freePort` TOCTOU 与 `pid % 200`）**：本仓已由 `checks/gates/script-port.ts` 强制所有自起 web 实例脚本默认使用 `--port 0`（内核分配）；`tools/lib/probe/probe-web.ts`（L76）与 `tests/checks/dev-instance-and-probe.test.ts` 均使用 `listen(0, '127.0.0.1')` 从内核/启动横幅读真实端口，且无 `3200 + (pid % 200)` 固定窗口或先 `listen` 后 `close` 交端口给并行子进程的自相碰撞模式。
   - **跨平台 canary 路径归一（对比兄弟仓 `windows-canary` 60/60 红）**：本仓已在 S4 经 [repo-closed 门禁与 CI 治理 Note](../../../notes/implemented/process/2026-12-13-repo-closed-gates-and-ci-hygiene.md) 收敛至 `macos-latest` 单一认证 CI（含明确的 Linux CI 重启条件），同时保留 `checks/gates/tracked-portability.ts` 静态跨平台守卫，无零信号持续泛红的跨平台 canary job。

**未决问题：**
1. 哪一个（或哪几个）happy-dom 测试文件或客户端模块在未设置 `fetch`/EventSource/WebSocket mock 或相对 URL 解析的情况下，沿 happy-dom 默认 origin（`localhost:3000`）发出了真实连接并在 teardown 后才抛出 `ECONNREFUSED`？
2. 根因修掉并在 `tests/support/`（如 `vitest.config.ts` 的 `setupFiles`）加入禁止测试进程向未 mock `localhost:3000` 发起真实连接的保护后，是否立即移除 `checks/audit/coverage-ratchet.ts` 的 `BUG-665` 单 worker 重试逻辑并同步调整/退役 `tests/tools/coverage-ratchet-retry.spec.ts`？

**结案处置：** 已定位根因为 `ui-open-in-app` 在 happy-dom 挂载时向相对路由 `/open-in-app/apps` 发出未 stub 请求，已落盘防泄漏守卫、补充 stub 并拆除 `BUG-665` 串行掩盖重试（详见去向 Note）。

## 范围与排除项

- **纳入**：定位触发 `ECONNREFUSED ::1:3000 / 127.0.0.1:3000` 的客户端源码或 happy-dom 测试用例、测试根网络防泄漏守卫、`checks/audit/coverage-ratchet.ts` 的重试清理及 `tests/tools/coverage-ratchet-retry.spec.ts`。
- **排除**：不动 `vendor/dsh/`；不回退 `vitest.config.ts` 的 `BUG-406` `maxWorkers` CPU 上限保护；不重新引入已确认健康的端口或 Windows canary 重复检查。

## 已知与未决

- 历史 ADR 与否决边界核对（已核实 `pnpm notes:for` 与 `notes/rejected/`）：
  - [BUG-665 归档卡](../fixed_bugs/BUG-665-coverage-ratchet-uses-parallel-workers-and-becomes-nondeterministic.md)（明确记为临时缓解，真实根因作为遗留另案）；
  - [BUG-406 Note](../../../notes/implemented/process/2026-11-27-prepush-fast-path-and-test-budget.md)（规定 Vitest 默认 `maxWorkers` 上限 `clamp(cpus/2, 2..4)`）；
  - [repo-closed 门禁与 CI 治理 Note](../../../notes/implemented/process/2026-12-13-repo-closed-gates-and-ci-hygiene.md)（确认 CI 收敛 macOS-only 的既定决策）；
  - `notes/rejected/`（5 篇全扫）：无冲突；拆除重试前必须证明在并行模式下连续多次稳定无 unhandled rejection。

## 方案与取舍

- **根治泄漏 + fail-loud 绊线，然后拆兜底**：先用定向隔离与全局拦截定位发出 `localhost:3000` 请求的调用栈（常见于组件/store unmount 漏清理的延迟轮询或未注入 `Remote`/`fetch` stub 的 happy-dom 挂载），修复后在测试 setup 拦截非测试自启端口的本机网络请求使其当场点名失败用例；最后再拆除 `BUG-665` 的单 worker 掩盖逻辑。
- **不长期保留「并行失败改串行」**：保留该兜底虽短期防住了单点中断，却让「并行安全」这条测试资产质量保证失去报警能力，不符合 [testing.md](../../../docs/testing.md) 诚实报错纪律。

## 事实与读者

- 事实（本轮核实）：`checks/audit/coverage-ratchet.ts:132-138`、`tests/tools/coverage-ratchet-retry.spec.ts`、BUG-665 遗留记录、`checks/gates/script-port.ts`、`tools/lib/probe/probe-web.ts`、`tests/checks/dev-instance-and-probe.test.ts`。
- 唯一入口：本卡（覆盖率并行 `localhost:3000` 偶发崩溃根治）。
- 读载体 / 写载体：读 = `checks/audit/coverage-ratchet.ts`、`vitest.config.ts`、`tests/client/` 与 `packages/company-pack/src/client/`；写 = 本轮无代码写入。
- 环境坏法：未清理的客户端异步请求落在 happy-dom 默认 origin（`localhost:3000`），引发跨 worker 非确定性 unhandled rejection 崩溃，被单 worker 重试掩盖。

## 关闭条件

- 确定排查范围及「修通并发稳定性后是否允许同步拆除 `BUG-665` 重试分支与 `coverage-ratchet-retry.spec.ts`」；
- 决定做 → 写明可执行 `## 验收标准` 与 `去向` 并翻 `待落地`；决定保持现状 → 写明理由并归档。

## 验收标准

1. `tests/support/block-happy-dom-origin-fetch.ts` 接入 `vitest.config.ts` `test.setupFiles`，对未 stub 且指向 happy-dom 默认源（`http(s)://localhost:3000`、`127.0.0.1:3000`、`[::1]:3000`）的 `fetch` 直接 fail-loud 拦截（并在 `afterEach` 点名失败用例），同时放行非 3000 端口 loopback mock server。
2. 定位并在调用方测试用例补齐 `fetch` stub（`tests/client/company-client-lifecycle-and-surface.spec.ts` 的 `fullCompanyClientTest` 与 `coexistClientTest` 对 `/open-in-app/apps` 的响应 stub），全量 `pnpm test` 零命中该守卫。
3. 拆除 `checks/audit/coverage-ratchet.ts` 中 `BUG-665` 的 `status !== 0 && maxWorkers > 1` 单 worker 降级重跑分支，升级 `tests/tools/coverage-ratchet-retry.spec.ts` 锁死零回退重试并自测 `block-happy-dom-origin-fetch` 行为。
4. 默认并行 `pnpm coverage:ratchet --force` 连续两次直接通过（零 `ECONNREFUSED ::1:3000 / 127.0.0.1:3000`、零串行降级）。

## 落地证据

2026-12-13 S4 落地：

- **根因定位与造红**：`vendor/dsh/packages/client/ui-open-in-app/src/client/index.ts` 的 `apply()` 触发 `void controller.load()`，经 `controller.ts` 调用相对路径 `fetch('/open-in-app/apps')` 并吞错，在 happy-dom 默认源 `http://localhost:3000/` 上发起真实 socket 连接并偶发在 worker 退出期引发 `ECONNREFUSED` 未捕获拒绝。接入 `tests/support/block-happy-dom-origin-fetch.ts` 后（stub 前），`vitest run tests/client/company-client-lifecycle-and-surface.spec.ts` 精准造红 2 处调用点（`fullCompanyClientTest` / `coexistClientTest`）：`Test triggered unmocked happy-dom origin fetch (http://localhost:3000/open-in-app/apps)`。
- **修复与清理**：`tests/client/company-client-lifecycle-and-surface.spec.ts` 新增 `withOpenInAppFetchStub`；拆除 `checks/audit/coverage-ratchet.ts` 单 worker 重试；`tests/tools/coverage-ratchet-retry.spec.ts` 升级守卫 + 行为断言。
- **并行复验**：`pnpm test` 358/358（3,680 用例）全绿；`pnpm lint && pnpm typecheck && pnpm dup && pnpm verify && pnpm test:checks` 全绿；默认并行 `maxWorkers=4` 下连续两轮 `pnpm coverage:ratchet --force` 均一次性 `coverage-ratchet: PASS（310 文件；基线 2026-12-08；豁免 4 条）`（第二轮 358/358 文件、3,681 用例、`45.84s`）；提交 `46ac9295` 已通过 `pre-push` 推送远端。

## 抽象度

- 换公司要改吗？→ 不会：属于测试根隔离与客户端异步清理卫生。
- 换产品类型要改吗？→ 不会：同上。
- 换做法要改吗？→ 会：与 happy-dom 环境和覆盖率运行器耦合。
- 只有机制本身变才改吗？→ 是。
- 第二消费者：本地 `pnpm test`、`pnpm test:coverage` 与 `fresh-clone.yml` 的每周全测均受益于零 unhandled rejection 与稳定的并行退出码。
- 搬家成本：低——定位清理后仅动测试支撑层与 `checks/audit/coverage-ratchet.ts`。
