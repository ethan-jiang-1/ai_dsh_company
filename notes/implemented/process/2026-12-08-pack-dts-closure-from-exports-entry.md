# Agent Note: 随包 d.ts 闭包从 exports 入口派生：把 `files` 的手抄 3 条改成两层机械判据

Status: implemented

> Owns: `checks/gates/pack-shape.ts#findPackClosureProblems`
> Pin: `pack-shape`
> Supersedes: 无

> （2026-12-08 落地，承 ts-align 三卡收口后的 L1 接手体检）

## 问题

`packages/company-pack` 的声明产物（`tsc -b packages/company-pack`）有 212 份 `.d.ts`，而 `files` 只列 3 份；其中深处的 `cultivation.d.ts` 之所以在册，唯一原因是入口 `lib/types/index.d.ts` 有一条 `from './host/cultivation/cultivation.ts'` 深引（`HostConfig` 是 `CultivationHostConfig` 的交叉）。真 tarball 当时是对的，但**新增一个公开类型引用不会被任何门禁拦住**：`pack-shape` 只校验「必列项在」与「不许 `lib/types/**` 通配」，不校验「被引用但未列」。发版车道的外部消费者用 `skipLibCheck: true`——实测该开关会连 `.d.ts` 里的 TS2307（模块解析失败）一起压掉：删掉 `files` 里那条深件后，`skipLibCheck: true` 的消费端仍退出 0，改成 `false` 才报错，但同时引入 cordis / undici-types 第三方声明噪声。于是「漏装」这一类失败在既有证据链里既不可见、又无法用严格消费者稳定复现。

## 决定

分两层（`fresh-clone.yml` 的 `install-verify` 在**未构建**树上也跑 `pnpm verify`，所以不能一刀切要求已构建）：

1. **`findPackManifestProblems`（纯 manifest，无条件调用）**：`exports` 的 `types`/`default` 目标必须 ∈ `files`。这补上了被删掉的手抄必列项中**两个 exports 目标**在未构建树上的空档；第三个（深闭包成员 `cultivation.d.ts`）在未构建树只能以 SKIP 明示，不再有「静默绿」。
2. **`findPackClosureProblems`（需已构建 `lib/types`）**：④ 条不变量——闭包 ⊆ `files`；闭包内裸包名必须已声明 `peerDependencies`；`files` 不得列入口闭包外的声明或目录（**目录/通配同判**：`lib/types`、`lib/types/*` 会让 npm 递归收整树，精确匹配的 `fileSet.has` 对此天然放行）；`declare module` 不算依赖。
3. 未构建时用 `skip('pack-closure', …)` 并登记进 `EXPECTED_SKIPS`，PASS 文案同步区分「闭包已校验 / 待构建后校验」——不许静默当通过。
4. 不用「外部 tsc + `skipLibCheck: false`」抓同类：判定不确定性（第三方声明噪声），已写进门禁头注。

红的原话（真树造红 = 删 `files` 里 cultivation 那条）：`FAIL pack-files: files 漏装 .d.ts 闭包成员：lib/types/host/cultivation/cultivation.d.ts（被入口 d.ts 引用，装包后类型缺失）`；`files` 加 `lib/types/*` 时：`FAIL pack-files: files 列了入口闭包外的声明/目录：lib/types/*（只许精确列出入口 d.ts 闭包成员；目录或通配会把不可达声明整树打进包）`；还原后 `PASS pack-files（runtime 两半 + exports 目标 ∈ files + 入口 d.ts 闭包 ⊆ files）`。

## 备选方案

- **`files` 加 `lib/types/**` 让 npm 自己收**：会把 212 份不可达内部声明连同 `.js`/`.map` 一起打进包（2026-11-28 已有反例留证），予以否决。
- **由构建脚本生成 `package.json` 的 `files`**：派生真源变成构建产物，`package.json` 被改写，发布指纹与 diff 审阅面变脏；门禁派生闭包已能拦住漏装，予以否决。
- **只保留无条件必列清单（不派生）**：那正是本次要修的手抄面，新增公开类型仍会漏，予以否决。
- **未构建树直接判红**：会把 fresh-clone 的 `install-verify` 打成常红，逼人先构建再验（违背该 job 的用途）；改成显式 skip + 登记，予以否决。
- **新建第 73 门专放闭包检查**：`MAX_GATES = 72` 封顶（policy §P2），并入既有 owner 门 `pack-shape`。

## 后果

- **买到**：新增公开类型漏装、`exports` 目标不在 `files`、随包 d.ts 引用未声明 peer、`files` 用目录/通配/祖先（`lib`、`lib/*`、`lib/types*`、`*`、`./lib/types`）覆盖闭包，四类都在 `pnpm verify` 当场红并点名具体路径；未构建树上 `exports↔files` 一致性仍被守住，闭包缺口以 SKIP 明示。
- **付出**：`pack-files` 的闭包分支依赖已构建产物（SKIP 已登记，新增跳过仍须显式改 `EXPECTED_SKIPS`）；随包 d.ts 的裸包名从此受 peer 声明约束——加新的宿主依赖要同时改 `peerDependencies`；`declare module` 的环境声明不再被当作依赖（若将来真的要消费某个包的 ambient 类型，需要另立判据）。
- **发布侧同步兑现**：`tools/lib/release/shipped-shape.ts` 的 `allowedTypes` 原本也手抄同样 3 条，现改为从 tarball 的 `exports.types` 出发求可达闭包（真源 = 发布的 `package.json`）；`shipped-shape.spec.ts` 的 BUG-213 负例（植一份内部 `.d.ts` 必红）继续守着这条派生。sanitizer 重写 `package.json` 时仍显式列 `files`——那是发布清单本身，漂移由「入口 d.ts 的相对 import 目标不在 tarball」判红兜住。

## 验证

- 闭包与目录/通配：`pnpm verify --only pack-shape` 的 `pack-files`（负例留证行在 `checks/gates/pack-shape.ts` 头注）。
- 负例矩阵：`pnpm test:checks` 的 `tests/checks/gates-negative.test.ts`（漏装、孤儿声明、目录/通配/祖先覆盖、exports 目标缺席、未声明 peer、随包 d.ts 缺失、未构建树 SKIP）。
- 串门：`pnpm verify` 的 `gate-wiring` 仍要求 `checks/gates/` 全目录在 `run-gates.ts` 静态接线（本次未新增门禁文件）。
- 姊妹决定（`verify` 参数面）= [单门重跑 Note](./2026-12-08-single-gate-verify-rerun.md)。
