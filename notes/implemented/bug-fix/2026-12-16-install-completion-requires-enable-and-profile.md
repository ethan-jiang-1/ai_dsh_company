# Agent Note: 首装完成以 Enable now 启用为准，CLI 安装必须带 profile 与 web 初始化

Status: implemented

> Owns: `tools/lib/release/install-manual.ts#renderInstallManual`
> Pin: `tests/repo/release/install-manual.spec.ts`
> Supersedes: 无

## 问题

2026-12-16 接手体检发现：DSH 0.3.0 的应用内 Add plugin 完成页对外部 bundle 默认停在
installed-but-off；用户必须点 **Enable now**（或在 **Installed plugins** 打开开关）才进入
`dsh.profile.bundles`。本仓首装文档把 `application: applied` 与“Plugins 页已安装”当作完成，
既没有写启用步骤，也没有把重启后的“已启用”作为成功判据。CLI 侧同样有一句不可执行的
`dsh plugin add`：上游命令要求 `--profile`，且 `company` 缺失时 `dsh plugin` 只会建出
base-backed profile，仍需先 `--from-default-profile web` 才有公司组合。发布门禁与测试还把这条
错误短句钉成正例。

## 决定

1. **完成判据**：GUI 首装完成 = bundle 为 enabled 且进入 `dsh.profile.bundles`；`application: applied`
   只证明依赖已装，不再冒充启用。根 README、pack README、随包 README 与生成式《安装手册》都写明
   **Enable now** / Installed plugins 开关步骤，排障也先查启用态。
2. **CLI 入口只给可执行形态**：`--profile` 必有；`company` 不存在时先
   `dsh --profile company --from-default-profile web --dump-default-config`，再
   `dsh plugin --profile company add <spec>`。已存在 profile 时禁止重跑 `--from-default-profile`。
   随包 README 给最小两步，完整分支与告警归生成手册。
3. **发布面守卫**：`tools/lib/release/shipped-shape.ts` 的 shipped/source README 检查改为
   ——要求 Enable now；出现裸 `dsh plugin add` 判红；提 pnpm 时要求 `dsh plugin --profile`、
   `--from-default-profile` 与缺 pnpm 诊断。测试用这些负例钉住门禁，防止把错误捷径再写成正例。

## 备选方案

- **继续用 `application: applied` 作为安装完成证明**：那是安装操作的返回，不包含启用态；外部
  应用内安装关闭完成页后 bundle 仍是 off，会把“装了但不能用”误报成成功。
- **随包 README 只留一句“CLI 见手册”**：看似少一处重复，但 npm/tarball 读者需要在安装现场看到
  必须先建 web profile；我们保留最小两步，并让发布门禁核对关键 token，完整分支仍只归手册。
- **保留裸 `dsh plugin add` 并靠用户从报错自推**：命令直接失败；补 `--profile` 后仍可能落进
  base-only profile，形成两次猜测。发布门禁应拒绝这种“看起来能跑”的入口。
- **把启用步骤只写在排障节**：用户会先按 5 分钟步骤走完并误以为完成；完成判据必须出现在安装
  主路径，排障节只重复指出检查点。

## 后果

- **买到**：GUI 首装、CLI web 首装和粘贴 tarball 三条入口的完成条件一致；发布门禁会拒绝裸
  CLI 与漏掉启用步骤的随包 README；升级/卸载文档中的带 profile 命令保持同一口径。
- **付出**：安装完成页的按钮名与 DSH 上游 UI 绑定；上游改文案时需同步改手册、README 与门禁。
  该规则加固的是**文档与门禁**，真实启用态仍由上游插件管理器落盘并在启动时验证。
- 本次修订影响随包 README、生成手册与 `sourceFingerprint`，发布前必须重打并重新做 release
  smoke；旧 0.14.0 字节不能代表修订后的文案。

## 验证

- [`tests/repo/release/install-manual.spec.ts`](../../../tests/repo/release/install-manual.spec.ts)：生成手册必须含 **Enable now**、`--from-default-profile web` 与带 `--profile` 的命令；同时扫描手册、根 README、pack README、`README.shipped.md`，出现裸 `dsh plugin add` 或缺少 Enable now 即红。
- [`tests/repo/release/shipped-shape.spec.ts`](../../../tests/repo/release/shipped-shape.spec.ts)：正例 README 必须同时满足启用、profile 初始化与 CLI 形态；负例分别植入裸命令（含尾随反引号/标点的内联裸命令）、漏 profile、漏 Enable now 与缺 pnpm 诊断；真实 shipped/source README 也走同一分支。
- [`tools/lib/release/shipped-shape.ts`](../../../tools/lib/release/shipped-shape.ts)：发布包的 README 检查与源码 side 检查共享同一组约束；任一回归都会在 `release:shape` / `source shape` 中断。

## 独立盲审

- 首轮无历史上下文只读盲审（2026-12-16）在门禁边界发现 1 个阻断：裸 `dsh plugin add` 只匹配后随空白/行尾的形态，内联代码里后随反引号或句点的形态会漏过；验证声称的拒绝范围因此过宽。现行判据改为 `dsh plugin add(?![\w-])`，并在 `checkShippedPackage` 与 `checkSourceShape` 两侧都补了反引号/句点的字面负例。
- 修复后第二轮无历史上下文只读盲审复核全部改动：**APPROVE（blocker=0）**，并确认旧正则会在新旧负例上放行、合法 `dsh plugin --profile company add <spec>` 不被误伤。其后仅按非阻断建议补了句点负例；跨文件共享谓词等建议保留。

## 发布就绪

- 0.14.1 发布候选点（合并前 `pnpm test:checks` 检出 `tests/checks/content-family.test.ts` 的合成 shipped README 未带 Enable now；已补 fixture，24 files / 227 tests 通过，并重打候选）：`release: READY 0.14.1 @ c21dcdc9（tgz 136 条目；8 项检查 pass）`。
  `release --verify --allow-stale-manifest` 在隔离 dev home（`runtime/harness-home` 当时有另一 writer）完成 8/8：verify / coverage / release-smoke / preset / company-entry / client-load / replay / present-catalog。
  `market-index.staged.json` 仍在场 = 未发布哨兵；`npm publish` 归维护者人工。
