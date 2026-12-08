---
status: 已修
severity: P2
opened: 2026-12-09
---

# BUG-665：`coverage:ratchet` 并行 worker 下不可判定——同一树串行全绿、并行报「覆盖率运行本身失败」

> 严重级别：P2（发布门无法给出判据：要么红得莫名，要么得手工加参数才跑得下去）｜发现：2026-12-09｜状态：已修｜审查：agent — 对照实验 + 全链
>
> 用户 2026-12-09 放宽口径到 P0–P2 后纳入本批。

> **留痕**：commit `6b18c5bb`（覆盖率棘轮串行重试）

## 症状

```
pnpm coverage:ratchet --force
  → coverage-ratchet: 覆盖率运行本身失败（测试红/构建问题）——先修测试，棘轮不判。
  日志顶部：AggregateError: connect ECONNREFUSED ::1:3000 / 127.0.0.1:3000（×5 组）
```

同一工作树：

```
pnpm exec vitest run --coverage --maxWorkers=1 …   → exit 0，344 文件 3588 用例全绿（仍有 10 行 ECONNREFUSED 打印）
pnpm coverage:ratchet --force --maxWorkers 1       → 能给出判据（本次报 5 处覆盖回归）
```

## 运行面

`checks/audit/coverage-ratchet.ts`（`spawnSync('pnpm', ['-s','exec','vitest','run', '--maxWorkers=<n>', '--coverage', …])`）。

## 复现

```sh
pnpm coverage:ratchet --force                 # 并行：运行本身失败，无判据
pnpm coverage:ratchet --force --maxWorkers 1  # 串行：正常给出判据
```

## 根因与证据

套件里有一处客户端代码在 happy-dom 默认源（`http://localhost:3000`）上尝试连接，失败时以 **unhandled rejection** 形式打印；
串行模式下它只是噪声（vitest 仍 exit 0），并行 worker 下会放大成某个 worker 非零退出 ⇒ 棘轮把整轮判成"运行失败"，
拿不到任何覆盖判据。`--maxWorkers 1` 的对照实验是决定性证据（同树同参、只差并发度）。

## 失败类与同类排查

- 失败类：#6 工具链（门禁不可判定）、偶发性（并发度敏感的假红）。
- 同类排查：`pnpm test`（无覆盖率）在并行下全绿，说明只有覆盖率档触发；`smoke:all`、五档 ui-scene 车道不受影响。

## 修复方案与范围

`coverage-ratchet` 把覆盖率运行抽成 `runCoverage(workers)`；并行失败且 `maxWorkers > 1` 时，**自动用单 worker 重试一次**并打印原因，
串行通过后按串行结果判定。零 `vendor/dsh/` 改动。

## 已修判定

- `pnpm coverage:ratchet --force` 在并行失败时会自动重试串行并给出判据（日志出现 `改用单 worker 重试一次（BUG-665）`）；
- `pnpm coverage:ratchet --force --maxWorkers 1` 仍直接跑串行（不触发重试）；
- `pnpm typecheck` / `lint` / `dup` / `test` / `verify` 全绿。

## 遗留（另案）

重试只是让门禁可判定；**根因**（哪段客户端代码在默认源上连 3000）未定位，且本次串行判定仍报 5 处覆盖回归
（`CultivationBoardSections` / `CultivationInbox` / `company-guide` / `safe-file` / `browser-audit`）——补测属 BUG-662 的延续。

## 修复证据

- 改动面：`checks/audit/coverage-ratchet.ts`
- 红：`pnpm coverage:ratchet --force`（修复前：`覆盖率运行本身失败`，无判据）
- 绿：`pnpm coverage:ratchet --force`（修复后：自动单 worker 重试并给出判据）
- 提交：commit 6b18c5bb

对照实验（决定性）：同树同参只改并发度——串行 `vitest run --coverage --maxWorkers=1` exit 0（344 文件 3588 用例），
并行档整轮失败。修复后并行档失败会自动串行重试并打印 `改用单 worker 重试一次（BUG-665）`。
`pnpm test` / typecheck / lint / dup / verify 全绿。
