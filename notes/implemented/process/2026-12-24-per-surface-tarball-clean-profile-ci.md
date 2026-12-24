# Agent Note: 按面 CI 把真实 tarball 装进干净 profile 纳入第四底线

Status: implemented

> Owns: `checks/lanes/company-entry.entry.ts`
> Pin: `tests/repo/release/ci-cache-hygiene.spec.ts`
> Supersedes: 无

## 问题

`ci.yml` 的 `run_mount` 车道有真 preset 挂载、client-load 与 ui-scene，却没有把 `_dist` 的同一份发布
tarball 装进干净 profile 的证据。`release-smoke` 只在发版 `release --verify` 与每周 `fresh-clone` 的
`setup-macos` 中跑：只改 `package.json` 的 `files` / `exports` / `cordis.patch.yml` 的 PR，可以当天
没有“装得上”的独立证据就合入，等周一才红。

## 决定

给 `ci.yml` 的 `run_mount` 车道追加一步：先 `tools/release/export-dist.ts` 生成与发版同形的 `_dist`
tarball 与手册，再把这份 tarball 交给 `checks/lanes/company-entry.entry.ts` 在临时干净 home 中安装、
启动、验公司状态。它只证明“同形 tarball 可装入干净 profile 并起得来”，不替代发版门的
`release --verify`；`fresh-clone` 的每周 `release-smoke` 继续保留。

## 备选方案

- **只保留每周 fresh-clone 的 release-smoke。** 否：package 面改动的当天没有独立安装证据，周级发现会把
  修复窗口拉长。
- **在 ci.yml 跑完整 `release --verify`。** 否：它会叠加 coverage、company-entry 与五个安装场景，超出
  `run_mount` 的成本边界，也会与已有 `preset`/`client-load` 面重复。
- **只跑 `release.entry.ts`。** 其成本高于 `company-entry-smoke` 的 1–2 分钟目标；第四底线先由
  `company-entry-smoke` 承担安装形状，完整释放证据仍归 `release --verify` 与 weekly fresh-clone。

## 后果

- 买到的：因 `run_mount` 触发的 PR 在合入前就有 `_dist` tarball → 干净 profile → 首启的公司安装证据；
  不需要等周一。
- 付出：只有 `run_mount` 触发的 CI 增加一次 `export-dist`、一次 `company-entry` smoke 与几分钟墙钟。
  `docs_only` 与无挂载面的改动仍不付。
- 边界：CI 的 workflow 接线只能在 GitHub runner 上观察；本地最多用同样的三条命令复跑，不冒充 CI 证据。

## 验证

`tests/repo/release/ci-cache-hygiene.spec.ts` 钉住 ci.yml 保留 `export-dist.ts` →
`company-entry.entry.ts` 的按面 run_mount 条件；`checks/lanes/company-entry.entry.ts` 自己证明 tarball
安装、启动与公司状态。若从 ci.yml 删任一行，该 spec 先红。
