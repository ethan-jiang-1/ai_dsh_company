# Agent Note: sync-dsh 为跨破坏性版本提供显式 `--staged` 升 pin 路径

Status: implemented

> Owns: tools/repo/sync-dsh.ts
> Pin: tests/repo/release/release-foundation.spec.ts
> Supersedes: 无

## 问题

普通 `sync-dsh --pin <tag> --process-review <json>` 在写簿记前先对**旧 pin** 跑 `pnpm verify`。跨破坏性版本
（如 `0.2.2 → 0.3.0`）时，旧 pin 的静态门禁与新 vendor 的槽位、锚点、目录清单互斥：为候选适配的代码在旧
vendor 下必红，不适配又会在候选 checkout 后的 `pnpm test`/`release-smoke` 必红。此前 `0.2.2` 升级在外部评估
中已记录这个「鸡生蛋」死锁，解决方式只能绕过脚本手工落位或新增显式 staging 入口。policy §P0 要求升 pin
唯一手段是经 `sync-dsh.ts`，因此需要一个不削弱其余校验、且需人类显式开启的跨大版路径。

## 决定

- 在 `--pin <tag> --process-review <json>` 后接受显式 `--staged`；除此之外的用法一律拒绝。
- `--staged` 只跳过「旧 pin 上的 `pnpm verify`」这一道预检，并在候选验证前把 pin 簿记/兼容矩阵暂存落盘
  （`pinTransaction` 的 `publishBeforeValidate`），使测试与门禁能在验证期读到新 `expectedTag`；失败仍按
  原字节恢复簿记、原 vendor HEAD 与 lockfile。
- 干净双树、受版本控制且 SHA 对应的人审证据 JSON、候选 tag fetch 与 SHA 复核、`pnpm install`、vendor
  `install --frozen-lockfile`、vendor build、`pnpm test`、built `release-smoke`、写入簿记后的最终
  `pnpm verify` 一个不删；提交仍需
  `DSH_ALLOW_VENDOR_PIN_BUMP=1` 通过 pre-commit 四方对齐校验。
- **vendor 依赖按 vendor lockfile 重装**：根 workspace 同时纳入 vendor 包时，根 lock 的依赖解析可能
  与 vendor 自有 lock 漂移（0.3.0 实测 mdast/playwright 双版本类型冲突）；候选 build 前显式在 vendor 内
  `pnpm install --frozen-lockfile --ignore-scripts`，让 vendor tsc 只读 vendor lock 解析，根 lock 不替代它。
- 使用原因必须写入该次升 pin 的毕业 Note；普通升级不使用该旗标，也不把它当作旧 pin 红门的通用豁免。
  合同口径住 [release.md](../../../docs/contracts/release.md)，测试钉在 `pinTransaction` staged 用例与
  `sync-dsh` 静态守卫。

## 备选方案

- **跳过 `sync-dsh`，人工改 `pin.ts`/`AGENTS.md`/`compat-tags.json` 后直接提交**：这是 `0.2.2` 的外部评估备选，
  但会被 policy §P0 的「唯一手段」与 pre-commit 的完整性审计视为绕闸；改为扩展同一脚本，保留单一入口。
- **把旧 pin 的 `verify` 改成全部 warn/跳过**：会让普通升级也失去旧树基线核验；只允许显式 `--staged` 的
  staged 分支跳过，且不跳过候选验证与最终 verify。
- **继续只依赖根 workspace install**：根 lock 与 vendor lock 的解析漂移会让 vendor host compiler 同屏看到
  两套 mdast/playwright 类型；只在根 lock 上加版本 override 是逐个追赶、换 pin 会再漂，故改为 vendor 内
  按 vendor lock 显式重装。
- **先提交一份「旧 pin 可绿」的临时代码再同步**：会让跨大版适配被拆成不可编译的两个提交并污染主分支历史，
  否决。

## 后果

- **买到**：跨破坏性升级可走唯一官方入口完成，候选测试在最终 `expectedTag` 下运行，失败可回滚到原锁定字节；
  普通升级保持原有「旧 pin verify + 候选验证 + 最终 verify」全链。
- **代价**：`--staged` 需要人工显式选择并写理由，脚本不判断旧 pin 是否真的与候选互斥；仍需 reviewers 检查
  证据 JSON、最终 verify 与毕业 Note。

## 验证

- `tests/repo/release/release-foundation.spec.ts` 的 `publishBeforeValidate` 成功/失败恢复用例；
- `tests/repo/release/hooks-wiring.spec.ts` 对 `--staged` 入口的文本守卫，以及真实 `sync-dsh --staged` 执行时
  候选 checkout → test → release-smoke → 最终 verify 的完整日志；
- policy §P0 的 `.githooks/pre-commit`、`vendor-pin`/`vendor-clean`/`vendor-charter` 门禁不变。
