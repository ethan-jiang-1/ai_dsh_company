# Agent Note: release READY 收齐硬门禁，同树提交不失效

Status: implemented

> Owns: `tools/lib/release/readiness.ts#REQUIRED_RELEASE_CHECKS`
> Pin: `tests/repo/release/docs-only.spec.ts`
> Supersedes: 无

## 问题

0.15.0 的发布花了约 45 分钟：`release --verify` 只跑 verify + coverage:ratchet + 6 条 smoke，
不含 pre-push / CI 的 typecheck、lint、dup、test:checks。打出 READY 之后 push 仍被 lint 与 dup 拦下；
修完 READY 作废，又得重跑 8–10 分钟的 verify。`--stamp` 还把同树的 squash/amend 当非 docs-only 拒绝，
改一句 commit message 也白跑一轮。发布于是变成补债 + 返工。

## 决定

`release --verify` 先跑 CI 的无条件硬门禁（verify → typecheck → lint → dup → test:checks）再跑 coverage:ratchet 与
6 条 smoke；`readinessProblems` 的必需项同步为 `REQUIRED_RELEASE_CHECKS`（6 项）+ `REQUIRED_RELEASE_SMOKES`（6 项），
`release.ts` 的命令表用同一清单对账（缺命令即 fail）。pre-push 的 smoke:fast 与 CI 按面的 ui-scene 仍各自兜底，不在 READY 内。
`--check` / `--stamp` / `--verify` 的 stale 判定新增「同树」：manifest.gitSha 与 HEAD 的 tree 相同（squash / amend message）
即视为内容未变，`--stamp` 可把 READY 钉到新 HEAD；docs-only 判据保留。`--verify --allow-stale-manifest` 是显式逃生（跳过 gitSha 判定）。

## 备选方案

- 只把 lint/dup 加进 `release --verify` 末尾：仍要等 6 分钟 coverage 跑完才发现便宜门禁红；按耗时升序前置才对。
- 让 `--stamp` 接受任意「无源码变化」的提交：`sourceFingerprint` 不看 test/docs，会把 test 改动也放进来；同树是更窄的等价判据。
- 继续用 commit sha 作 READY 身份：squash / amend 让 10 分钟 verify 白跑；绑 tree 才贴「内容未变」的语义。
- 把 coverage:ratchet 移进 pre-push：BUG-406 已裁过（全量插桩太重）；每周 CI + 发布前检查仍是它的家。

## 后果

READY 现在蕴含 CI 的无条件硬门禁（便宜的先跑），不会 READY 了还被 lint/dup 拦；
同树提交不再作废 READY。代价：`release --verify` 变长（+typecheck、lint、dup、test:checks），
「同树」让 commit sha 不再是唯一身份。`vendor/dsh` 零改动。

## 验证

- `tests/repo/release/docs-only.spec.ts`：缺 `typecheck` / `lint` / `dup` / `test:checks` 任一即 `readinessProblems` 报缺发布前检查；`sameTreeShas` 相等放行、不等拒绝。
- `pnpm release --verify`：命令表缺 `REQUIRED_RELEASE_*` 任一项即 fail（`release.ts` 的对账守卫）。
- `pnpm release --check --allow-pre-publish-index`：同树 commit（`git commit --allow-empty`）后仍 READY，改内容的提交红。
