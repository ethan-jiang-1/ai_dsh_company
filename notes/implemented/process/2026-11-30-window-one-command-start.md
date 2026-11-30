# Agent Note: 观察窗一条命令交付：`pnpm window`

Status: implemented

> （2026-11-30）

> 关联：启动判据 owner = [demo-scenes §前置](../../../docs/guides/demo-scenes.md#前置本机)；触发面 = [web-window-ops skill](../../../.agents/skills/web-window-ops/SKILL.md)；命令登记 = [commands.md](../../../docs/reference/commands.md)；编排入口 = [window.mjs](../../../tools/dev/window.mjs)。

## 决定

把「启动一下这个插件给我看看」压成一条命令：后台任务里跑 `pnpm window`，尾部输出唯一交付行 `READY <token URL>`。
命令内部按原生次序走 `tools/dev/company.mjs`（同形安装：构建缓存 + `npm pack` + `plugin add file:` → exec），
在**同一个实例**上做只读自检（roster 6 角色 + 5 support 零 broken → 真浏览器品牌/composer/公司页签/console/error-ring
→ 扫启动输出里的「落点不安全/公司数据已停写」），全绿才打印 READY；失败即 exit 1 并给证据目录。

配套四条（缺一条就不算「一条命令」）：

1. **幂等**：状态文件 `<DSH_HOME>/tmp/window/last.json`（0600，含 token，只住 gitignored runtime）记录 pid/port/url；
   重跑时健康窗口直接复用同一 URL（实测 0.4s），`--restart` 重起，`--stop` 停窗（只认自己的状态文件）。
2. **契约可单测**：横幅解析、READY 行、roster 判据收在 [window-contract.mjs](../../../tools/lib/core/window-contract.mjs)，
   由 [window-contract.spec.ts](../../../tests/tools/window-contract.spec.ts) 钉住——横幅/交付面漂移先在这里红，不用起进程。
3. **指令放在最早的可注入面**：根 [AGENTS.md](../../../AGENTS.md) 命令表（每个会话必读）换成 `pnpm window`；
   [web-window-ops skill](../../../.agents/skills/web-window-ops/SKILL.md) 第 2 步指同一条命令并明说「不要再手工跑
   client-load / preset / cdp-probe」；[demo-scenes §前置](../../../docs/guides/demo-scenes.md#前置本机) 把它写成默认交付路径，
   手排序列降级为红/逐步观察时的回退。
4. **不越权**：不建会话、不跑 demo、不写公司数据、不杀别人的实例（`--stop` 只认自己写的状态文件）。

## 时间账（为什么不是「再写一份 playbook」）

上一轮「启动给我看看」实测约 4 分钟，拆开看 **boot 只有 ~4s**：

| 段 | 实测/估算 | 结论 |
|---|---|---|
| boot（暖树：复用 tarball + `plugin add` + exec） | ~4s | 不是瓶颈 |
| `client-load` + `preset` 两条车道（各 boot 一个实例） | ~55s | 开门不需要：它们是改动面门禁，不是交付判据 |
| 我额外跑的 2 次 cdp-probe（截图/取证） | ~40s | 重复验证；一次探针已够 |
| 读文档、选入口、编排后台任务与检查 | ~60–90s | 真正的瓶颈是「多步编排」，不是启动 |

所以修的是**入口形状**，不是找更快的启动参数。四分钟里没有一步需要人重新发明；需要的是把它们收成一条有交付行的命令。

## 备选方案

- **只写一份 playbook 文档，不改命令**：发现面已经通了（web-window-ops 由「启动一下」触发，AGENTS.md 必读），
  慢的是串行编排与重复验证；文档无法把四步压成一步，也拿不掉「等两个车道各 boot 一次」的成本。
- **把自检塞进 `tools/dev/company.mjs`**：它的合同只做定位、pack/add、exec（[dev-product-parity](../../../docs/guides/dev-product-parity.md) 面）；
  把验证并进去会让「dev 启动器」与产品同形安装面互相拖累，且 `--install-only` 等既有语义要重新定义。
- **detached daemon / supervisor 保活**：父进程退出后由中间进程持管道，能在前台命令里直接返回 URL；
  但它会留下持 writer lease 的孤儿（与 BUG-284 同类），token 还得经盘或 fd 落一次。改为「前台常驻 + 后台任务」，
  幂等复用解决重复启动，`--stop` 解决收摊。
- **复用 `client-load` + `preset` 作为开门自检**：两者各自 boot 一个实例（+~55s），且 owner 是 client/preset 改动面的
  完成定义；开门只需要「这个实例渲染对 + roster 齐」，同一实例的 cdp-probe + roster RPC 已覆盖。

## 状态事实与载体

| 事实 | 唯一载体 | 边界 |
|---|---|---|
| 交付行 `READY <url>` 与启动横幅解析 | [window-contract.mjs](../../../tools/lib/core/window-contract.mjs) | 只认 `127.0.0.1` + `?token=`；认不出即 fail，不交付打不开的地址 |
| 编排：boot → roster → 真页面 → 停写扫描 → READY | [window.mjs](../../../tools/dev/window.mjs) | 同形安装入口仍是 company.mjs；不建会话、不写公司数据 |
| 幂等复用 / 停窗 / 重起 | `$DSH_HOME/tmp/window/last.json`（0600） | 含 token，gitignored runtime；`--stop` 只认这个文件 |
| 指令入口 | [AGENTS.md](../../../AGENTS.md) 命令表 · [skill](../../../.agents/skills/web-window-ops/SKILL.md) · [demo-scenes §前置](../../../docs/guides/demo-scenes.md#前置本机) · [commands.md](../../../docs/reference/commands.md) · [tools/README](../../../tools/README.md) | 事实只写一遍，其余处只留命令与指针 |
| 预算 | `WINDOW_BUDGETS`（boot/探针 240s、roster 15s） | 到限即停并报证据（policy §P3 轻任务） |

## 未覆盖轴

- [covered] preset 的**真挂载**（行 config 校验）不归开门判据 → [`checks/lanes/preset.entry.mjs`](../../../checks/lanes/preset.entry.mjs)：改 presets/组合行后仍由该车道建会话验证。
- [covered] client 入口 apply 抛错的独立冒烟 → [`checks/lanes/client-load.entry.mjs`](../../../checks/lanes/client-load.entry.mjs)：改 client 面时跑它；window 的真页面断言只覆盖开门路径。
- [environment-gap] 无 Chrome/Playwright 时 `pnpm window` 会红（探针起不来）→ [`probes/browser-visual/cdp-probe.mjs`](../../../probes/browser-visual/cdp-probe.mjs)：与既有真页面车道同一前置，`--no-probe` 只是调试口，不冒充验证。
- [unprovable] 真模型回合与交付物内容不在开门面（不建会话）→ [`docs/contracts/demo.md`](../../../docs/contracts/demo.md)：交付质量看 demo 场景与 `deliverables-check`。

## 验证

| 检查 | 命令 | 结果 |
|---|---|---|
| 首跑（暖树） | `pnpm window` | `boot 4.6s`；`PASS roster 11/11`；`PASS 真页面（品牌 · composer · 2 公司页签 · console 0 · error-ring 已装）`；`ready 11.5s`；`READY http://127.0.0.1:56165/?token=…` |
| 幂等复用 | 再次 `pnpm window` | `复用已在跑的窗口（pid 23328）`，0.4s 交同一 URL，不新起进程 |
| 停窗 | `pnpm window --stop` | `已停（状态文件已清）`；`lsof -nP -iTCP:55860` 无监听；状态文件消失 |
| 红：遗留 writer | 另一个窗口占着 home 时跑 `pnpm window` | exit 1：`FAIL 启动输出含 workspace 停写信号`，点名 `pid 57348` 并给停窗指令；停掉旧窗后同一条命令绿 |
| 单测红→绿 | 放宽横幅正则（去掉 `?token=`） | `vitest run tests/tools/window-contract.spec.ts` → 2 failed；还原 → 5 passed |
| 结构门禁 | `pnpm verify` | 见提交点：ALL PASS（此前同一命令先红 4 项：spec 硬编码 token、生成索引未更新、skill frontmatter 冒号、commands.md 超 4B——逐项修后绿） |
