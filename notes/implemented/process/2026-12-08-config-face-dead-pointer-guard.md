# Agent Note: 配置/入口面死指针守门：把「活跃面不得指向不存在的路径」铺到 .yml/.yaml/.githooks/.sh

Status: implemented

> Owns: `checks/gates/retired-path.ts#configFaceFiles`
> Pin: `retired-path`
> Supersedes: 无

> （2026-12-08 落地）

## 问题

TS 对齐三卡把 248 份维护脚本 `.mjs → .ts` 全量改名后，配置面留下三处指针**静默腐烂**，且三处全部逃过了当时的 `pnpm verify`：

1. `.github/workflows/ci.yml:52` —— `node tools/dev/setup.mjs --types --skip-install`：同名文件已改 `.ts`，该 CI 步骤必红（实跑 `Cannot find module`）。同文件 48 行注释也还写着 `setup.mjs`。
2. `packages/company-pack/presets/ceo/agent.cordis.yml:172` —— 注释里的旧名 checks/lanes/delegation.entry.mjs（实为 `.ts`，`390c8e45` 改名时只改了调用点）。
3. `packages/company-pack/cordis.patch.yml:176` —— 指向 probes/session-context/cultivation-method-layer-probe.mjs，该探针已随 55 支探针退役（`f3bd3bdd`）删除，无替身。

根因不是粗心，是**判据没有扫配置面**：`retired-path` 规则 A 扫活跃 Markdown 的反引号内容，规则 B 扫 `checks|probes|tools|tests` 下 `.ts`/`.mjs` 的**注释行**；`.yml`、`.githooks/*`、`*.sh` 完全在射程外。同一形态的盲区在本次迁移里已经出现过一次——`runtime-layout.spec.ts` 只扫 `.mjs`，迁 TS 后三面同时变空集而总数仍 >20，守卫名义在跑实为假绿（见 [TS3 迁移教训](2026-12-08-ts-align-phase3-scripts-convergence-and-tier-a-closure.md)）。两次都指向同一结论：**按后缀/按面写死的扫描器，在批量迁移后必然空转**，所以这次补的不是个案，是面。

## 决定

把「活跃面不得指向已不存在的仓内路径」这条既有判据铺到配置/入口面，**并入既有 owner `retired-path`**（不新建第 73 个门禁文件，`MAX_GATES = 72` 不变）——规则 C：

- **扫描面** = `git ls-files` 的 `*.yml` / `*.yaml` / `*.sh` 与 `.githooks/*`，排除 `vendor/`、`node_modules/`、`runtime/`、`_dist/` 与归档冻结层（`_backlog/_archive/`、`notes/archived/`）。
- **判据** = 行内「以仓根顶层面开头 + 带已知扩展名」的路径 token 必须 `existsSync`。不存在时两分：命中 git 自动推导的 rename/delete 表 → 报 `已退役 → 现家`；否则报 `不存在`。
- **按文本行扫，不解析 YAML**：YAML 解析器丢弃注释，而三处失效指针有两处正住在注释与命令行里。判据是**存在性**不是结构，故不违 [policy §P2](../../../docs/policy.md) 的「禁裸解析」。
- **fail-closed**：配置面扫到 0 个文件即判红，防路径改名后门禁静默空转（本次事故的同款病根）。

## 备选方案

- **新建第 73 个门禁文件**：撞 [`gate-wiring`](../../../checks/gates/gate-wiring.ts) 的 `MAX_GATES = 72` 封顶；且判据与 `retired-path` 同源（同一句话：活跃面不得指向不存在的路径），拆开即两处维护同一事实。
- **解析 YAML 结构再查值**：注定漏掉注释（三处里两处）——这正是要抓的那类；且要把 31 份 Cordis/preset/replay 方言逐份结构化，成本与收益倒挂。
- **只在 `oxlint` / `tsc` 层解决**：yaml 与 shell 不在编译面也不在 lint 面，天然不可达。
- **交给 `bare-path` 的手工前缀表**：手工表靠人记得登记，本次三处一个都没被登记；存在性派生不靠人。
- **顺带把 `.json` 文件纳入扫描面**：`package.json` 的 scripts 面已由 `command-refs` 双向对账，`tsconfig*.json` 的 paths 由 `tsc` 与 `typecheck-coverage-claim` 兜；json 里多是生成物（覆盖率基线、静态审计指纹），纳入只会把「生成物 vs 源码物」搅在一起。（口径澄清：不扫 `.json` **文件**，但 `.yml` 里引用 `*.json` 的 token 照判存在性。）

## 后果

- **买到**：任何「改名只改一处」的迁移，只要漏改配置/入口面，`pnpm verify` 在提交前就点名 `文件:行 → 旧路径（git 记为 → 新路径）`。`.githooks/*` 同进射程——hook 引用的 `pin.ts` / `sync-dsh.ts` 被改名会立刻红。
- **付出**：配置面写指向仓库的 dev 路径时，实物必须存在；写「未来路径」「示例路径」会被判红。另外随包内容里的 dev 指针还受 `shipped-shape` 更严的「不随包」限定约束——本轮重打发布物时即被它抓到一次（同 diff 已修）。
- **误伤与漏采边界（如实登记，不作「不会误捕」的承诺）**：token 必须以仓根顶层面（`tools|checks|probes|tests|packages|docs|notes|_backlog|snapshots`）开头。① 散文里的相对说法（如 `vendor packages/AGENTS.md`）**仍会**命中尾部的 `packages/AGENTS.md` —— 这类写法要记账；② shell 里 `"$_repo_root/tools/dev/x.ts"` 因路径 token 前面是 `/`，**不会被采到**。两条都见「未覆盖轴」。

## 验证

| 层 | 负控（见过红） |
|---|---|
| 真树造红 2026-12-08 | 把三处改回迁移前形态 → `FAIL retired-path` 精确点名三行：`ci.yml:52 → tools/dev/setup.mjs（git 记为 → tools/dev/setup.ts）`、`cordis.patch.yml:176 → …（删除；无现家）`、`agent.cordis.yml:172 → …（→ checks/lanes/delegation.entry.ts）`；还原 → PASS |
| 分支级变异 | [`tests/checks/gate-mutation.test.ts`](../../../tests/checks/gate-mutation.test.ts) 第 10 节：独立 git 仓夹具 + 把存在性判据改成 `if (true) continue` → 夹具漏过，证明断言真踩在这条分支上；同节另钉「已退役→现家」「配置面没有对象（fail-closed）」「index 有而工作树无（不抛 ENOENT）」三分支 |
| 全量 | `pnpm verify`、`pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm test:checks`、`pnpm coverage:ratchet` 全绿；红形态 = 配置面一旦写下不存在的仓内路径，`retired-path` 当次 FAIL 并点名「文件:行 + 旧路径」 |

## 未覆盖轴

- [policy] 只判**存在性**，不判语义：指向错文件、或指向已改名但旧名仍在盘的别名文件，仍绿 → `checks/gates/retired-path.ts`
- [environment-gap] 依赖 `git ls-files` 读 index：非 git 目录下取不到配置面，走 fail-closed 报「没有对象」；浅克隆（index 仍在）判据对象正常，仅使 `auto.map` 为空、把「已退役 → 现家」降级为「不存在」→ `checks/gates/retired-path.ts`
- [policy] `.json` **文件**不纳入扫描面（生成物与源码物混居，另有 `command-refs` 与 `tsc` 兜底），但 `.yml` 内引用 `*.json` 的 token 照判 → `checks/gates/retired-path.ts`
- [policy] 只覆盖 tracked 文件：未跟踪的新配置要 `git add` 后才进射程，与 pre-push 时序一致 → `checks/gates/retired-path.ts`
- [policy] **包内相对指针漏网**：不以仓根顶层面开头的写法（如 preset yml 里的 `content/...`、`src/...`）不被采集，改名后仍会静默腐烂——同一病根的另一半，本次未解 → `checks/gates/retired-path.ts`
- [policy] **散文误捕**：`vendor packages/AGENTS.md` 这类「目录名 + 空格 + 仓内路径」的散文写法会命中尾部 token，需人工记账 → `checks/gates/retired-path.ts`
