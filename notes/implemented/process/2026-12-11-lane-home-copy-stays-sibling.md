# Agent Note: 车道 home 副本必须与 harness-home 同级

Status: implemented

> Owns: `docs/guides/run-ops.md#1-运行环境双-home-与双-dsh-隔离`
> Pin: 无 — 代价：车道只在活 home 被占时拒绝，不检查副本是不是同级。深一层的假红靠拒绝文案，keyless 规格看不出来。
> Supersedes: 无

## 问题

活 dev home 被观察窗占住时，preset-smoke 按独占拒绝进入。把 home 拷到更深的目录再跑，profile 里 `node_modules/dsh-company-pack` 的相对链接（按 `runtime/<home>/` 这一层写的）会指到不存在的 pack。会话仍能创建，skills 列表却是空的，看起来像 persona 坏了。

## 决定

副本只放在 `runtime/<name>/`，与 `runtime/harness-home` 同级。用 `DSH_DEV_HOME=<copy>` 覆盖 dev home，由 `env.sh` 统一导出 `DSH_HOME`；不为此停掉正在用的观察窗。相对链接失效时的红是 skills 缺席，不是会话创建失败。

## 备选方案

- 停掉观察窗再占活 home。会打断正在用的 GUI，而且锁的 pid 在沙箱里可能被误判成还活着。
- 把 profile 里的 pack 链接改成绝对路径。下次安装会写回相对链接，副本深度问题还在。
- 拷到 `runtime/tmp/` 再跑。深了一层，相对链接必断，skills 假红。

## 后果

多一次同级复制，跑完删掉（副本里有凭据）。副本先删 `company-pack.lock`（或等 >120s）再跑；`DSH_DEV_HOME` 一次性用后 unset，避免后续会话/凭据落进待删副本。换来的是：独占冲突不再靠停观察窗解决。再深一层仍会让 skills 假红，所以副本不许往下嵌。

## 验证

- 活 home 被观察窗占住时，`tsx checks/lanes/preset.entry.ts` 拒绝进入、不建会话。pack 相对链接失效时，角色 skills 缺席即红；会话创建成功不能抵消这条。
- 同级副本上，preset 车道挂上全部角色与 support，各角色只看见自己的 skills。`tsx checks/lanes/client-load.entry.ts` 真页面的挂载、控制台与样式注入都没有失败。
- `pnpm smoke:surface` 在活 home 上停在同一把锁。`DSH_DEV_HOME` 指向同级副本后（`env.sh` 导出 `DSH_HOME`），client-load、preset、surface 三条都通过。副本用完已删除。keyless spec 不经过 profile 的相对链接，深一层拷贝在那里看不出来。
