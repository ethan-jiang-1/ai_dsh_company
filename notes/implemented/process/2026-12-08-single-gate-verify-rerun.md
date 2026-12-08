# Agent Note: `pnpm verify` 单门重跑：参数面 fail-closed、装配表与失败即停

Status: implemented

> Owns: `checks/run-gates.ts#runGateSelection`
> Pin: `tests/checks/verify-cli.test.ts`
> Supersedes: 无

> （2026-12-08 落地；runner 的预检 owner 是 [twelve-dim-drift-prevention](2026-12-03-twelve-dim-drift-prevention.md)，本 Note 只管参数面）

## 问题

`pnpm verify` 是 72 门装配体，`run-gates.ts` 里唯一的 argv 用途是「是不是自己被当入口执行」；任一门红只能全量重跑。更糟的是拼错参数会被**完全忽略**：`pnpm verify --only pack-files`（把 PASS 行里的 check 名当成门禁模块 id）在旧实现里没有任何反应，等于静默跑满 72 门——比不提供窄入口更误导，因为实施者以为自己在迭代窄面。

## 决定

1. **参数面**：`--only <id>`（可重复 / 逗号分隔；id = `checks/gates/<id>.ts` 文件名）、`--fail-fast`、`--list`。未知参数、未知 id、`--only` 后为空或只见分隔符，一律退出 2 并点名；`--list` 不得绕过 id 校验（`--list --only nope` 同样退出 2）。
2. **装配**：72 行顺序调用改为 `GATE_MODULES` 表 + `runGateSelection()`；**静态 import 块原样保留**——`gate-wiring` 的接线证据扫的是 `import('./gates/<id>.ts')` 字面量，改成动态模板串会静默绕过它。调用面类型用 `Parameters<typeof mdUtf8.run>[0]` 从门禁模块签名派生，不 import gate-local 支撑（`face-boundaries` 只许 gates 子树消费；首版真的犯规了一次，实跑抓到）。
3. **可测性**：`runGateSelection` 用失败计数增量判定「这门失败了」，不依赖共享可变状态；导出后可用 stub 门禁测 `--fail-fast`（不必破坏真树或复制整仓）。
4. **失败汇总**：按「失败来自哪个门禁模块」打印复制即用的 `pnpm verify --only <id>`，并标注 `--only` 的范围。

## 备选方案

- **给 `--only` 加「check 名 → 模块 id」自动映射**：一门可发多个 check（`pack-shape` → `pack-bundle`/`pack-compat`/`pack-engines`/`pack-files`），静态映射即第二事实源；改为失败汇总直接打印模块 id，予以否决。
- **动态 `import(\`./gates/${id}.ts\`)` 自动发现**：会让 `gate-wiring` 的静态接线证据失效，等于用一个更聪明的加载器换掉一道现成门禁，予以否决。
- **未知参数只告警不退出**：正是本次要修的「静默跑满」，予以否决。
- **`--fail-fast` 只在有 `--only` 时生效**：全量跑遇错即停同样有用（release 前置），且实现更简单，予以否决。

## 后果

- **买到**：门红了可 `pnpm verify --only <id>` 秒级重跑；拼错参数/拼错 id 立即退出 2 并给出 `--list` 提示，不会伪装成一次全量通过；`--list` 与 `checks/gates/` 目录逐项一致（改名漏改即红），装配表的 id↔模块绑定也有测试守着（换绑即红）。
- **付出**：`--only` 的 id 是模块文件名，门禁改名会改变可用 id（`--list` 是唯一权威）；`--fail-fast` 提前停时 `--only` 范围行仍列出全部请求 id（同屏 fail-fast 行给出已跑数）；由 `EXPECTED_SKIPS` 产生的失败不经 `fail()`，故不打印复跑提示。

## 验证

- 参数面：`pnpm test:checks` 的 `tests/checks/verify-cli.test.ts`（解析、空值、只见分隔符、未知参数、未知 id、`--list` 校验顺序、id↔模块绑定、`--fail-fast` 停止与计数）。
- 真进程：`pnpm verify --list`、`pnpm verify --only gate-wiring`、`pnpm verify --only nope`（必须非零退出）。
- 串门：`pnpm verify` 的 `gate-wiring`（新增第 73 个门禁文件即红；本次未新增，封顶与目录一致）。
- 姊妹决定（随包 d.ts 闭包）= [包闭包 Note](./2026-12-08-pack-dts-closure-from-exports-entry.md)。
