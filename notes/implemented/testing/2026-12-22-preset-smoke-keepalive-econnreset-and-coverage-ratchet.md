# Agent Note: preset-smoke 的 ECONNRESET 根因是空闲 keep-alive 复用，覆盖率棘轮按基线补测

Status: implemented

> Owns: `tools/lib/probe/probe-web.ts`
> Pin: `tests/session/probe-web.spec.ts`
> Supersedes: 无

## 问题

`checks/lanes/preset.entry.ts` 在 `--dump-config-schema` 子进程（约 4.3s）之后并发 11 路 `skills/list`。Node HTTP server 的默认 `keepAliveTimeout` 是 5s，空闲连接被服务端关闭的瞬间正好被 undici 复用，客户端看到 `fetch failed；cause=read ECONNRESET`（12-18 master ci 与 12-21 weekly fresh-clone 都栽在 vp-eng）。旧注释把这条红归因于「并发 writer」；CI 没有第二个 writer，所以预检永远不命中。

同时，12-08 的 `checks/lib/coverage-baseline.json` 没跟上 0.3.0 适配与多节点代码：25 个文件的 statements/branches 低于基线，`coverage:ratchet` 与 pre-push incremental-coverage 红，分支的本地提交推不上去。`tools/dev/migrate-team.ts` 也不支持 `--help`——clean checkout 没有 `runtime/e2e/team-sim/team.json`，`cli-entry-smoke` 在 CI 红、本地被残留掩盖。

## 决定

1. `tools/lib/probe/probe-web.ts` 的 `companyRpc` 增加 opt-in `connectionClose`（发 `Connection: close`）；`preset.entry.ts` 的 smoke client 用它，每条请求新建连接，避开空闲 keep-alive 复用。只改传输，不重试、不弱化断言；`tests/session/probe-web.spec.ts` 钉住 header 默认不带/显式带。
2. 补 25 个 `tests/**/*.spec.ts(x)` 行为用例，把 38 项回退抬回 `checks/lib/coverage-baseline.json` 基线；不改生产代码、不改基线/阈值。
3. `tools/dev/migrate-team.ts` 在入口处用 `exitOnHelp` 支持 `--help`（无 `team.json` 也正常退出）。

## 备选方案

- 给 `skills/list` 加 transport retry：违反 testing.md「retry 只许出现在真模型档」，否决。
- 用 `coverage:ratchet --update` / `--bootstrap` 降基线：棘轮只升不降，否决。
- 依赖本地 `runtime/e2e/team-sim/team.json` 残留让 `cli-entry-smoke` 绿：CI clean checkout 不成立，否决。

## 后果

- 真挂载 CI 的 ECONNRESET 根因修掉；`coverage:ratchet` 回到 PASS；clean checkout 的 `--help` 冒烟不再依赖本地残留。
- 新增 25 个 spec 让全量测试变慢；无生产行为改动（除 `migrate-team --help`）。

## 验证

- 真挂载传输与 header：`tests/session/probe-web.spec.ts`；`checks/lanes/preset.entry.ts`。
- 覆盖率：`checks/lib/coverage-baseline.json` + 新增的 `tests/**/*.spec.ts(x)`。
- 帮助入口：`tests/checks/cli-entry-smoke.test.ts`。
- CI 路由：`.github/workflows/ci.yml`（`coverage:ratchet`）与 `.github/workflows/fresh-clone.yml`。
