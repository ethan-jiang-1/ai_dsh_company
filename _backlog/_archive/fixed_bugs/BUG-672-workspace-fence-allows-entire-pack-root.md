---
status: 已修
severity: P1
opened: 2026-12-13
---

# BUG-672：工作区读围栏将整个 `packRoot` 放行而非仅 `content/` 与 `presets/`，导致角色可 `grep` 读取插件源码且 `explore-evidence` 判绿放行

> 严重级别：P1（重要）｜发现：2026-12-13｜状态：已修｜审查：agent（独立盲审两轮）— 875cb917 发现 3 项文档/接线 blocker，44d0b368 清零复核通过
>
> **留痕**：Note [2026-12-01-workspace-read-fence.md](../../../notes/implemented/architecture/2026-12-01-workspace-read-fence.md)

## 症状

在真实公司会话中，角色本应只获准读取工作区外两类只读包资源（`content/` 只读手册与 `presets/` 技能定义）。但实测运行 `ceo` 会话时，模型调用 `grep` 搜索插件包目录（包括 TypeScript 源码与构建清单 `src/`、`package.json`、`lib/`），**竟然被工作区读围栏放行并成功读出 250 条源码匹配与 `src/client/locales.ts` 源码**；与此同时，`explore-evidence-probe.ts --drive` 的默认红线 `no-outside-read-success` 也同步放行了整个 `packages/company-pack` 根，导致该行为未被判定为越界读（假绿 `pass: true`）。

## 运行面

host + probe（`packages/company-pack/src/host/fs/workspace-fence.ts` 与 `probes/analyze/explore-evidence-probe.ts`）。

## 复现

```sh
export PATH="$HOME/.nvm/versions/node/v24.23.0/bin:$PATH" && source tools/dev/env.sh
pnpm exec tsx probes/analyze/explore-evidence-probe.ts --drive --isolated --preset ceo --max-ms 120000 --prompt "我想调 CEO 的能力应该到哪去调？我想给 CFO 立一条规矩，或者通过对话培养 CFO，界面上点哪里？"
```

实跑关键输出（2026-12-13 真模型会话 `session-c22c5849-65c4-4832-b458-036927d45e04`）：

```json
{
  "name": "grep",
  "args": "{\"pattern\": \"Executive Bench|Set rule|Cultivation Thread|cultivation\", \"path\": \"<repo>/packages/company-pack\", \"include\": \"*.{ts,tsx,json,js}\"}",
  "isError": false,
  "resultText": "Found 250 of 613 matches\n\n<repo>/packages/company-pack/package.json\nLine 52: ...\n<repo>/packages/company-pack/src/client/ux/inline-coaching-overlay.tsx\nLine 6: ..."
},
{
  "name": "grep",
  "args": "{\"pattern\": \"'hq\\\\.(title|panel|execEnactRule|cultivationStart|tab)\", \"path\": \"<repo>/packages/company-pack/src/client/locales.ts\"}",
  "isError": false,
  "resultText": "Found 20 matches\n\n<repo>/packages/company-pack/src/client/locales.ts\nLine 503:   'hq.panel': '梦之队总部'..."
}
```

而同一报告的红线判决却给出：`"expect": "no-outside-read-success", "pass": true`。

## 根因与证据

1. **宿主读围栏白名单放宽到整棵包目录**：`packages/company-pack/src/host/fs/workspace-fence.ts:8-9` 注释明确写着白名单目标是「`content/` 与 `presets/`」，但第 84 行与第 157 行直接把 `packRoot = overrides.packRoot ?? dirname(contentDir)`（即 `packages/company-pack/` 整目录）塞进 `allowedRoots`。这导致包内非内容/技能文件（源码 `src/`、打包产物 `lib/`、`package.json`、`cordis.patch.yml`、`AGENTS.md`）全部对公司角色可读可搜；模型因此能在运行态直接翻插件源码、暴露内部路径/守卫实现甚至拿内部键名猜测 UI。
2. **探针红线存在同源缺口**：`probes/analyze/explore-evidence-probe.ts:121` 的 `allowedReadRoots` 同样写入了 `join(ROOT, 'packages/company-pack')` 而非 `[join(ROOT, 'packages/company-pack/content'), join(ROOT, 'packages/company-pack/presets')]`，使 `no-outside-read-success` 对插件源码越界读失明。

## 失败类与同类排查

- **失败类**：#6 / #13 安全与产品边界围栏（白名单粒度过粗导致源码与内部实现面逃逸）。
- **同类排查**：扫描仓内引用 `packRoot` 或 `allowedReadRoots` 的调用点：`workspace-fence.ts` 与 `explore-evidence-probe.ts` 是仅有的两处将 `packRoot` 整体作读白名单的位置；`workspace-fence-rules.ts` 纯判定函数本身只消费传入的 `allowedRoots`。

## 修复方案与范围

- **改动面**：`packages/company-pack/src/host/fs/workspace-fence.ts`、`probes/analyze/explore-evidence-probe.ts` 及 `tests/host/fs/` 围栏 spec。
  - 将 `workspace-fence.ts` 对包资源的白名单收窄为 `contentDir`（即 `<pack>/content/`）与 `<pack>/presets/`（当测试显式注入 `overrides.packRoot` 时同样映射至其下 `content/` 与 `presets/`，或区分显式兼容接口），阻止对 `<pack>/src/`、`<pack>/lib/`、`<pack>/package.json` 等内部实现面的 `read`/`glob`/`grep`；
  - 同步收窄 `explore-evidence-probe.ts:121` 的 `allowedReadRoots` 到 `content/` 与 `presets/`。
- **不改面**：`vendor/dsh/` 零字节；不拦截合法读取 `content/` 手册与 `presets/*/skills/`。
- **材料性判断**：修改 `workspace-fence` 公共工具守卫策略及探针红线口径，属于**材料性修复**（影响 `company-pack` 公开安全/围栏行为，需请示用户并确认是否随 `workspace-read-fence` Note 更新）。

## 已修判定

- 在隔离 `company` 会话中对 `packages/company-pack/src/client/locales.ts`、`packages/company-pack/package.json`、`<pack>/lib/` 调用 `read` 或 `grep`，被 `workspace-fence` 明确拒绝（`Path is outside this session's company workspace`）；同时对 `packages/company-pack/content/` 与 `packages/company-pack/presets/` 下文件的读取继续放行。
- `tests/host/fs/` 新增对 `<pack>/src/` 与 `<pack>/lib/` 拒绝、`content/` 与 `presets/` 放行的集成断言（改前红、改后绿），且 `explore-evidence-probe` 对 `grep` 读取 `packages/company-pack/src/` 判红（`no-outside-read-success: false`）。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/workspace-fence.ts`、`probes/analyze/explore-evidence-probe.ts`、`tests/host/fs/workspace-fence.spec.ts`、`tests/session/session-evidence.spec.ts`
- 红：`pnpm test tests/host/fs/workspace-fence-rules.spec.ts tests/host/fs/workspace-fence.spec.ts tests/host/delegation/compliance-guards.spec.ts tests/session/session-evidence.spec.ts tests/contract/apply-patch-fence.spec.ts tests/host/contract/host-world-matrix.spec.ts`（`packReadRoots` 放宽为整棵 `packRoot` 且 `allowedReadRoots` 为 `[pack]` 时，读 `<pack>/src/client/locales.ts`、`package.json`、`lib/` 放行导致用例与探针越界断言红）
- 绿：`pnpm test tests/host/fs/workspace-fence-rules.spec.ts tests/host/fs/workspace-fence.spec.ts tests/host/delegation/compliance-guards.spec.ts tests/session/session-evidence.spec.ts tests/contract/apply-patch-fence.spec.ts tests/host/contract/host-world-matrix.spec.ts`（`content/` 与 `presets/` 放行、`<pack>` 其余目录均 `deny`、`no-outside-read-success: false`，全部用例通过）
- 提交：commit 875cb917
