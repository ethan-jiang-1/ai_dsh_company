# Agent Note: 启动配置下沉 tools/：顶层 run/ 退场

Status: implemented

> （2026-11-30）
> 取代：部分取代 [2026-10-07 四用途顶层化](../../archived/process/2026-10-07-driver-purpose-top-level.md) 的 S1（`dev/` → 顶层 run/）

> 关联：日常入口 = [tools/dev/env.sh](../../../tools/dev/env.sh)；启动 overlay = [tools/dev/overlays/](../../../tools/dev/overlays)；
> 运行环境语义 = [run-ops §1](../../../docs/guides/run-ops.md#1-运行环境双-home-与双-dsh-隔离)；工具面规则 = [tools/README](../../../tools/README.md)；
> 退役前缀表 = [retired-path.mjs](../../../checks/gates/retired-path.mjs)；布局断言 = [runtime-layout.spec.ts](../../../tests/repo/structure/runtime-layout.spec.ts)。

## 决定

顶层 run/ 目录不再存在。启动配置全部并进 `tools/`（operate 面）：

| 旧家（已删） | 新家 |
|---|---|
| run/env.sh | [tools/dev/env.sh](../../../tools/dev/env.sh)（双 home 兜底 + 裸 `dsh` 拦截 + pre-push 接线） |
| run/company.overlay.yml · run/debug.overlay.yml · run/entry-probe.patch.yml | [tools/dev/overlays/](../../../tools/dev/overlays) 三件，各自头注自述用途 |
| run/README.md | 删除；独有语义并入 [run-ops §1](../../../docs/guides/run-ops.md#1-运行环境双-home-与双-dsh-隔离) 与 [tools/README](../../../tools/README.md) |

为什么：旧顶层目录与 `runtime/` 并排，一个是 tracked 启动配置、一个是 gitignored 运行残留，旧 README 第一句就得先解释「这俩不是一回事」——需要立刻加免责声明的名字就是坏名字。旧顶层化的目标（让「怎么起」在顶层可见）改由 `tools/` 行的职责句承担：`tools/` = operate，日常入口 `source tools/dev/env.sh` 写进布局行与命令表，可见性不减，撞名消失。

**与姊妹仓的偏差（有意）**：`ai_dsh_deep_research`（仓外只读宿主）的启动配置住在它自己的 tools/ 顶层；本仓不能照抄——[script-index](../../../checks/gates/script-index.mjs) 明令 `tools/` 顶层只许三个用途组，同名散件会被判红（本轮实跑见验证表），所以入口落到 `tools/dev/env.sh`，与「把仓库跑起来」同组。姊妹仓那份文件头注「company tools/env.sh 同款机制」是改名前的旧指针，属另一仓，本 Note 不动它。

## 备选方案

- **保持顶层 run/，只做消歧 README（3 行）**：成本最低，但撞名仍在，用户仍需读一段解释才知道它不是运行态——正是被点名的病。
- **顶层改名 launch/ / boot/**：撞名消失、signpost 保留，但同规模改动（122 文件）换来的只是换个名字，且 `run-ops`、`pnpm run`、`run trace` 一整套既有措辞要重新对账；与姊妹仓仍分叉。
- **照抄姊妹仓的 tools/ 顶层入口**：`script-index` 判 `tools/` 顶层散件 → `FAIL script-index: tools/ 顶层有散件（入口必须进三个用途组之一）：tools/env.sh`（本轮真跑红）。要把名字放在 tools 顶就得放宽该门禁，等于为方便削弱「入口必进三组」规则。
- **旧 README 留成 stub 指向新家**：旧目录仍在根，用户诉求（不在根目录）没有解决，且多一份会腐烂的第二指针。
- **overlay 放 tools/overlays/**：多开一个非三组的顶层子目录，与上一条同病；放 `tools/dev/` 与「把仓库跑起来」同组，语义与门禁都对。

## 状态事实与载体

| 事实 | 唯一载体 | 边界 |
|---|---|---|
| 启动入口（双 home / 裸 `dsh` 拦截 / pre-push） | [tools/dev/env.sh](../../../tools/dev/env.sh) | 位于根下两层，仓库根由 `dirname/../..` 反推；只做环境兜底，不做构建 |
| 三个启动 overlay 及其用途 | [tools/dev/overlays/](../../../tools/dev/overlays) 各文件头注 | dev-only，不进 tarball；用 `--patch` 一次性叠加 |
| 启动配置 vs 运行残留的分离 | [runtime-layout.spec.ts](../../../tests/repo/structure/runtime-layout.spec.ts) | 断言 `tools/dev/overlays/` 只有三个 tracked 件、旧目录不存在 |
| 旧前缀复发防线 | [retired-path.mjs](../../../checks/gates/retired-path.mjs) 手工表（旧前缀 → `tools/`） | 活跃 Markdown 反引号 + 脚本注释命中即红；`_backlog/**`、`notes/archived/**`、`snapshots/**` 不扫 |
| 运行环境现在时语义 | [run-ops §1](../../../docs/guides/run-ops.md#1-运行环境双-home-与双-dsh-隔离) · [tools/README](../../../tools/README.md) | 一处事实一个家：run-ops 管机制与排障，tools/README 管「启动配置住哪」 |
| 顶层布局面 | [AGENTS.md](../../../AGENTS.md)「布局」表 | 旧行删除，`tools/` 行写入日常入口与 overlay 位置 |

## 未覆盖轴

- [covered] 门禁面：退役前缀与工具面散件均有门禁把守 → [`checks/gates/retired-path.mjs`](../../../checks/gates/retired-path.mjs) + [`checks/gates/script-index.mjs`](../../../checks/gates/script-index.mjs)；再出现旧写法即红。
- [covered] 布局守卫：`tools/dev/overlays/` 只收 tracked overlay、旧目录不存在 → [`tests/repo/structure/runtime-layout.spec.ts`](../../../tests/repo/structure/runtime-layout.spec.ts)（红→绿见验证表）。
- [covered] 生成索引：`env.sh` 与 overlay 都不是 `.mjs` 公开入口，`checks/INDEX.generated.md` 无需重生成 → [`checks/gates/script-index.mjs`](../../../checks/gates/script-index.mjs) 的新鲜度校验继续把守该不变式。
- [policy] 真入口车道（preset 真挂载 / client-load）本轮未跑：本改动只搬启动配置与 overlay 路径，不动任何组合行 → [`checks/lanes/preset.entry.mjs`](../../../checks/lanes/preset.entry.mjs) 在下次碰组合面时复跑（`source tools/dev/env.sh` 前置已随本改动更新）。
- [environment-gap] 真模型/浏览器车道需要 `DEEPSEEK_API_KEY` 与本机浏览器，本会话未跑 → [`checks/lanes/client-load.entry.mjs`](../../../checks/lanes/client-load.entry.mjs)；`pnpm window` 的真相机检同属该前置。
- [unprovable] 用户侧安装形状不受影响：该目录从不进 tarball（随包 content 禁仓库顶层路径）→ [`checks/gates/shipped-links.mjs`](../../../checks/gates/shipped-links.mjs)；因此本改动对已安装用户零字节影响。

## 验证

| 层 | 失败类 | 负控（见过红） |
|---|---|---|
| 结构门禁 | 旧路径复发 / 工具面散件 / 冻结层死链 | `pnpm verify` 首跑 **11 FAILURE(S)**：`FAIL retired-path: runtime/harness-home/README.md:4 → run/env.sh 用了退役路径——改指现行家 tools/`、`FAIL script-index: tools/ 顶层有散件（入口必须进三个用途组之一）：tools/env.sh`、`FAIL link-debt: archived 5 > 基线 4`、`FAIL doc-budget: docs/reference/commands.md 4996B 超上限 4992B` 等；逐项修后 **`verify: ALL PASS`** |
| 退役前缀定向红 | 退役路径 | 临时向 `AGENTS.md` 追加 `FAIL ` 之外的裸路径 run/env.sh → `FAIL retired-path: AGENTS.md:75 → run/env.sh 用了退役路径——改指现行家 tools/`；还原 → 绿 |
| 退役词换宿主 | 旧说法回潮 | 向 `docs/guides/run-ops.md` 追加「一 home 一 workspace」→ `FAIL dev-product-parity: current docs 仍有退役说法（docs/guides/run-ops.md / …）`；还原 → `OK dev-product-parity（…退役词）` |
| 布局 spec 红→绿 | 残留混入启动配置 | 往 `tools/dev/overlays/` 写一个 zz-residue.yml → `runtime-layout.spec.ts` `Tests 1 failed \| 5 passed`（entries 不等）；删文件 → `6 passed` |
| 门禁自测 | 门禁自身回归 | `pnpm test:checks` → **13 PASS / 0 FAIL**（含 `gates-negative`、`gate-mutation`） |
| keyless 回归 | 结构/契约漂移 | `pnpm test tests/repo/` → **48 files / 314 tests passed**；`pnpm test` → **298 files / 2981 tests passed**（127.8s） |
| 脚本语法 | env.sh 破坏 | `bash -n tools/dev/env.sh` → 通过（改 `dirname` 深度后） |
| 入口真源两次 | 仓库根解析错层 | `bash -c 'source tools/dev/env.sh; echo $DSH_HOME'` → `<repo>/runtime/harness-home`；`zsh -c 'source tools/dev/env.sh; echo $DSH_HOME'` → 同一路径（`dirname/../..` 在两种 shell 下都对） |
