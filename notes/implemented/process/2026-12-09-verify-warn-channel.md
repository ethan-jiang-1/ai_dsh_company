# Agent Note: `verify` 的 WARN 通道——`ALL PASS` 不再能被读成可交付

Status: implemented

> Owns: `checks/run-gates.ts#formatVerifySummary`
> Pin: `tests/checks/verify-cli.test.ts`
> Supersedes: 部分 notes/implemented/process/2026-12-03-twelve-dim-drift-prevention.md

## 问题

**2026-12-09 L1 接手体检（只读）实测**：同一棵暖树上两句话同时成立——`pnpm verify` 全绿（72 门），
`pnpm release --check` 打红（`pack 源码面已变但 _dist 没重打` / `发布管线已变但 _dist 没重打`，
manifest 还钉在 84 个提交之前，tarball 内的 `lib/index.js` 已与当前构建不是同一份）。

`dist-freshness` 其实看见了落差，但它把 ⚠ 写进**自己的 PASS 行中段**，被其余 71 行淹掉；
[`docs/contracts/release.md`](../../../docs/contracts/release.md) 明文写着「`verify` 绿 ≠ 可发布」，
可终端最后一眼只有绿。fresh agent 由此得出的第一个错误结论是「绿了，可以交付」——
而收件人拿到的会是 84 个提交前的构建。**信息在场但没有路由**，这正是「接手要猜几次」里的第一猜。

## 决定

1. **`checks/run-gates.ts` 增加 WARN 通道**：门禁签名加 `ctx.warn(name, detail)`，语义 = 门禁自身自洽、
   但**交付/环境面还有待办**（与 `skip` 的区别：skip 是无对象，warn 是有对象但有缺口）。
   输出块由纯函数 `formatVerifySummary` **一次渲染完整**（首行 → 失败时的单门复跑提示 → 警告明细压轴），
   `main` 只逐行打印 ⇒ 顺序与「警告必须进汇总行」都是可断言的对象，不是靠调用点自觉。
2. **`dist-freshness` 的漂移判据与 `release --check` 对齐到两条轴**：`sourceFingerprint`（包源）
   + `pipelineFingerprint`（sanitizer/export-dist/手册模板/市场索引）。任一轴漂移即 `WARN`；
   **字段缺失 = 无法判定**（旧记录/手改 manifest），同样走 WARN——绝不把「无法判定」印成「同代」的绿。
   一条门禁只发一种行：漂移态不发通过行（先 PASS 后 FAIL 会让日志自相矛盾）。
3. **宿主不提供 `warn` 接口时同一份落差 `FAIL`**（fail-closed：警示无处可见时宁可红）。
   这是前瞻性防御——本仓当前只有一个 `ctx` 构造点且恒传 `warn`，该分支今天不会触发。
4. **不把落差改成硬红**——沿用 [2026-12-03 Note](./2026-12-03-twelve-dim-drift-prevention.md) 的否决理由：
   `_dist/` gitignored、CI 无 `_dist`，硬红会把每次源码 WIP 的 `pre-push` 变成常年红（常红即被无视）。
   点态发布权威仍是 `pnpm release --check`；WARN 只负责「别把绿读成可交付」。

## 备选方案

- **直接判红（把发布闸门前移进 `verify`）**：会让每次改完 `src/` 或发布管线但没重打 tarball 的
  `pnpm verify` 与 `pre-push` 都红，必须每次 `release --prepare` 才能提交；且 `--prepare` 会在脏树上写发布簿记，
  污染点态语义。否决 = 制造常红 + 与 `release --check` 职责重叠。
- **只判源码指纹轴（初版做法）**：会被盲审当场证伪——只改 `tools/release/` 管线文件时暖树仍全绿，
  与 `release --check` 的判据分叉，同一型病留在另一条轴上。否决 = 门禁自证与权威判据不同源。
- **把 warning 写进 `checks/README.md` 索引**：`doc-budget` 现行教义是「先搬内容/压缩，不直接提额」
  （该文件余量仅 21B），而脚本头注才是「触发条件、成本、状态与参数」的唯一家。故只改门禁与 runner 头注。
- **新增一道 `release-readiness` 门禁**：门禁总数有硬棘轮（`MAX_GATES`），且它只能复述 `release --check`
  已给的结论（一个全程软信号 + 一个点态硬闸），第二本账。否决 = 并入既有 owner 门禁。

## 后果

- **买到的保证**：两条指纹轴上「`_dist` 落后」不再能被印成绿；警告出现在最终汇总行且明细压轴；
  两端都有夹具断言（含「缺字段 = 无法判定」与「漂移态不印通过行」）。
- **付出与未覆盖**：WARN 仍是软信号，不阻断提交（刻意的，理由见备选方案）；`warn` 不进
  `EXPECTED_SKIPS` 那类白名单，新增警告不会拦人，只在汇总行点名。真机发布证据（四条车道）不在本决定内，
  归 `checks/lanes/*`；`--fail-fast` 下若首个门禁即红，后续门的警告不会出现（先修硬失败）。

## 验证

- `tests/checks/verify-cli.test.ts`：整段顺序断言——无警告时只有一行、有警告时首行点名门禁且明细压轴、
  失败+警告同场时复跑提示夹在中间。删 `warnNote`、把警告明细挪到首行前、丢掉复跑提示，各自即红。
- `tests/checks/gates-negative.test.ts`：`dist-freshness` 五向——双指纹同代只留通过行；包源漂移 / 发布管线漂移 /
  缺 `sourceFingerprint` 三路都必须 `WARN … RELEASE NOT READY …`（漂移态同时断言**零通过行**、缺字段断言报「无法判定」）；
  宿主无 `warn` 接口时同落差判红。任一方向反转即红。
- 真树（**人工实跑，无自动断言；`_dist` 重打后该态不再可复现**）：`pnpm verify --only dist-freshness`
  在 `_dist` 落后时打出 `WARN` 与汇总行警告注记；`pnpm release --prepare` 后同命令只剩通过行。
