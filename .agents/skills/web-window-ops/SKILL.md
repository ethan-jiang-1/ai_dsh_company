---
name: web-window-ops
description: 用户说“启动/重新启动一下这个插件”“启动一下这个”“把这个跑起来”时用本 skill：第一动作直接 `source tools/dev/env.sh && pnpm window --detach`（重启用 `--restart --detach`），零审批——不先调 plugin_manager / cordis_inspect / orient，不加载 dsh-doc，不传 sandbox_permissions。也用于 web 观察窗的 live 操作与 symptom→action runbook。
---

# 观察窗启动与现场运维

**启动口令约定**：在本仓库上下文中，用户说“启动/重新启动一下这个插件”“启动一下这个”“把这个跑起来”，默认就是启动当前 Dream Team company pack 的独立 DSH Web 环境（**不是**用户正在聊天的日用 GUI）。直接执行本技能的启动步骤；不要把日用 GUI 的端口当作运行口（端口是环境状态），也不要等待用户重复说明“Web、隔离环境、新端口”。**重启用** `pnpm window --restart --detach`（不是先探再启）。完成启动后按步骤 3 **默认直接交付可点击的 Markdown 链接**（取 `READY` 行里的完整带 token URL，禁止放代码块、禁止截断 token，并附同行 `localhost` 备链），并说明打开后**首屏应是「梦之队总部」**（要务 / 需要你拍板），不是空 CEO 对话加长档案室台账；除非用户明确要求，不自动创建会话或运行 demo。

**零审批启动（硬）**：起/重启观察窗的**第一个有效动作** = 下文步骤 2 的那一条 `bash`（不要先 `orient`、`plugin_manager`、`cordis_inspect`、不要为“摸底”加载 `dsh-doc`）。全程只走 CLI，**不**调用 `plugin_manager`（任何 action 含 `list_plugins` 都要 `danger-full-access` 审批；读清单唯一家 = [profile §安装形状](../../../docs/contracts/profile.md#安装形状)）。**不要**给这条 `bash` 传 `sandbox_permissions`（在本机 Seatbelt 不可用时会触发沙箱升级审批）。任何其它工具调用将要弹 approval 时，停手换免审批通道，不让用户批复。

适用：起观察窗、demo 现场运维、给用户呈现运行实例前（呈现即验证——先自己跑通，全绿才呈现）。
规则 owner：启动步骤与判据 = [docs/guides/demo-scenes.md §前置](../../../docs/guides/demo-scenes.md#前置本机)；现场症状→动作表 = [docs/guides/run-ops.md §4](../../../docs/guides/run-ops.md#4-现场排障-runbook症状--动作)；呈现即验证规则 = [dev-loop §2](../../../docs/guides/dev-loop.md#2-执行链从授权到有证据交接)；启动围栏 = [policy §P4](../../../docs/policy.md#p4-工具态与越界写入) 第 1、4 条。

## 步骤

本技能的每条命令都沿用会话当前围栏，工具调用省略 `sandbox_permissions`。观察窗只写仓库内的 `runtime/harness-home` 与 `company-workspace`。弹出沙箱升级批准，就去掉该参数重跑。

1. `source tools/dev/env.sh`——新 shell 必须；不 source = **静默**落日用 home。自检代替警告：`pnpm dsh --profile company --dump-config | grep -c company-pack` ≥ 1。
2. **一条命令交付**：直接运行 `source tools/dev/env.sh && pnpm window --detach`（无需靠 agent 后台任务保活，缺省端口 3089，`DSH_WINDOW_PORT` / `--port` 可改，workspace = `company-workspace`）。它内部按原生次序：company 同形安装 → 同一实例自检（roster 6 角色 + 5 support 零 broken、真浏览器品牌/composer/公司页签/console/error-ring）→ 输出 `READY <token URL>` 后父进程退出 `0`，观察窗继续独立常驻（跨越回合结束与 CLI server 重启；人类终端手动看前台 logs 可不加 `--detach` 用 Ctrl-C 停）。
3. 读到 `READY ` 行且 `window: PASS 真页面` 含总部落地自检即完成。**默认直接给可点击的 Markdown 链接（不要放代码块、不要让用户复制）**：取 `READY` 行的完整 URL 作为主链，同行附同端口 `localhost` 备链——如 `[打开梦之队总部](http://127.0.0.1:<port>/?token=…)`（地址栏为 `localhost` 点[这里](http://localhost:<port>/?token=…)）；Agent 上下文拿不到浏览器 `location.host`，不再因“不确定”退回代码块，且 DSH 0.3.0 同时放行 `127.0.0.1` 与 `localhost` 同站导航（`Sec-Fetch-Site: same-site`）。交付时一句话交代：**这是仓库隔离观察窗，首屏 = 梦之队总部**；若仍落在会话主区，点左侧「梦之队总部」。**跨站 403 兜底**：若用户处于 `https://` 反代或不同 host 的客户端点击后看到 `forbidden`（403，`Sec-Fetch-Site: cross-site`），提示右键复制链接到新标签页地址栏打开；若 token 已换过 cookie，直接开同 host:port 根地址（去掉 `?token=`）即可，仍不行再重取 URL 复制打开。`pnpm window` 内置 cdp-probe（含总部判据），**不要**为开门再手工串 `client-load` / `preset` / 第二条 `cdp-probe`（各自 boot 实例，合计多等约一分钟）。
4. 停窗 = `pnpm window --stop`；仅同配置（mode/debug/diag/overlays/workspace/port）健康窗口秒级复用，`--debug` 叠加 `debug.overlay.yml`（仅本地开发调试；与常规窗不互通，切模式会自动停旧重起）；`--restart` 重起，`--fresh`（等价 `--restart --stop-home-holders`）先清理当前隔离 `DSH_HOME` 下残留持锁或占用句柄的 `dsh` 进程再重起，`--link` 是改 `presets/**` 的快速通道，`--no-probe` 仅调试用，`--no-diag` 关闭默认的 dev 黑匣子 overlay。
5. 红了（exit 1，打印证据目录/尾注）或用户在运行窗内遇到报错弹窗（「当前会话已被占用」等）/接口异常 → 先跑 `source tools/dev/env.sh && pnpm diagnose --live` 看清活实例、幽灵进程、`session.lock` 持锁归属与黑匣子事件，再按 [run-ops §4](../../../docs/guides/run-ops.md#4-现场排障-runbook症状--动作) 症状表处理。
6. 只有要逐步观察或 window 本身坏了才手排：`pnpm company --workspace "$PWD/company-workspace" --no-open` → 从横幅读 URL（按步骤 3 交付可点击双链）→ `tsx checks/lanes/client-load.entry.ts`。**日用 GUI 永不动**（其端口是环境状态，用 `lsof` 查；判据见 [multi-human-runbook](../../../docs/guides/multi-human-runbook.md)）。
