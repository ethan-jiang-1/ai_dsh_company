# Agent Note: DSH 兼容窗口与全部 DSH peer range 对齐

Status: implemented

> Owns: `checks/lib/pack-peer-range.ts#findDshPeerRangeProblems`
> Pin: `tests/repo/pack/pack-engines.spec.ts`
> Supersedes: 部分 `notes/implemented/process/2026-12-18-dsh-030-rc4-pin-upgrade.md`

## 问题

DSH 安装器存在 `engines.dsh` 时只读这一行并完全忽略 DSH peers。0.14.2 后本包 `engines.dsh` 下界仍是
`0.3.0-rc.2`，而 67 个 `@deepseek-ai/dsh-*` peer 已对齐 `^0.3.0-rc.4`。安装器会放行 rc.2/rc.3，
但 peer 合同已不满足；用户装上后才在依赖解析或运行时发现不兼容。这个窗口是“可安装”的硬门，
不能把已不满足的 peer floor 留给 prose 或用户自查。

## 决定

把 `engines.dsh` 抬到 `>=0.3.0-rc.4 <0.4.0-0`（排除 0.4.0 prerelease）。`pack-shape` 的
`pack-engines` 新增机械判据：每个 DSH peer 的 semver 范围必须被 `engines.dsh` 覆盖，
`engines.dsh` 也不得放行 peer 不接受的版本，且 engines 下界不得低于该 peer 下界。
失败信息点名 peer、范围与两侧下界；`pack-engines` 与 `pack-compat` 分工不变（前者管运行时窗口，
后者管已验证 tag 台账）。该判据并入既有 `pack-shape`，不新建第 59 道 gate。

## 备选方案

- **保留 rc.2 下界，把 peers 拉回 rc.2**：需要重新验证 rc.2 的完整矩阵，当前 0.15 代码只按 rc.4 认证；
  否决。
- **只在 README 声明“请用 rc.4”**：安装器按 `engines.dsh` 放行，文字不能改变安装判定；否决。
- **新建兼容门禁文件**：`MAX_GATES = 58` 只降不升，且 `pack-shape` 已是这个 owner；否决。

## 后果

- **付出**：rc.2/rc.3 用户必须升级 DSH 或停留在 0.14.x；本包以后每次升 DSH peers 都要同 diff 对齐 engines 范围。
- **买到**：安装器放行的版本不会再出现 DSH peer 合同不满足；`pack-engines` 在本地 verify 即拦住
  “只升 peers、不抬 engines”的复发。

## 验证

- 钉住它的检查：`tests/repo/pack/pack-engines.spec.ts` 的 range 断言与
  `findDshPeerRangeProblems` 负例；`pnpm verify --only pack-shape`。
- 红长什么样：把 engines 下界改回 rc.2，`pack-engines` 点名
  `@deepseek-ai/dsh-api-remotes@^0.3.0-rc.4 的下界 0.3.0-rc.4 高于 engines.dsh 下界 0.3.0-rc.2`。
  把上界写成 `<0.4.0`，则点名 engines 放行了 peer 不接受的版本（0.4.0 prerelease）。
