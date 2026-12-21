---
status: 已修
severity: P0
opened: 2026-12-21
---

# BUG-833：macOS 大小写不敏感路径下 `realpathSync` 保留入参大小写绕过跨盘围栏与危险根校验

> 严重级别：P0（阻断）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
在仓库主认证平台 macOS（APFS 大小写不敏感）上，Node 的 `fs.realpathSync` 保留调用方传入的大小写（仅 `fs.realpathSync.native` 规范化为磁盘真实大小写），同时 `hasCompanySegment`、`isDangerousRoot`、`validateCompanyHome`、`wikiRootFor` 与 `companyDiskIndependenceProblem` 均使用大小写敏感字符串比较。攻击者或异常路径只需改写目录名大小写（如 `.DSH-COMPANY` 或全大写父路径），即可：
1. 读取外部 wiki 目录内其他公司的 `.dsh-company/` 数据，或将 `.DSH-COMPANY` 配为 `wiki` 绕过禁配校验；
2. 令 `validateCompanyHome` 放行 `DSH_HOME`、OS 家目录或危险根（如 `'/PRIVATE/TMP'`），并令 `companyDiskIndependenceProblem` 漏拦 `inside-boot`。

## 运行面
`host`（`workspace-fence-rules.ts`、`workspace-fence.ts`、`dangerous-roots.ts`、`bootstrap.ts`、`company-disk-independence.ts`；macOS APFS）。

## 复现
在 macOS 上通过 `node --import tsx/esm --input-type=module` 直测：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { hasCompanySegment, fenceVerdict } from './packages/company-pack/src/host/fs/workspace-fence-rules.ts'
import { validateCompanyHome } from './packages/company-pack/src/host/run-bundle/bootstrap.ts'
// 将真实临时目录中的 .dsh-company 改写为 .DSH-COMPANY，将 dshHome 改写为全大写
console.log({
  hasSeg: hasCompanySegment(upperCompanyPath),
  wikiRead: fenceVerdict({ tool: 'read', args: { file_path: upperCompanyPath }, anchorRoot: ws, cwd: ws, allowedRoots: [wikiRoot], denyWhenUnanchored: true }),
  homeCheck: validateCompanyHome(dshHome, dshHome.toUpperCase()),
})
EOF
```
实跑结果：`hasCompanySegment(upperPath)` → `false`；`fenceVerdict` 读取 wiki 内 `.DSH-COMPANY/kb/company.md` → `{ kind: 'allow' }`；`validateCompanyHome(dshHome, dshHome.toUpperCase())` → `{ ok: true }`。另实测 `fs.realpathSync('/PRIVATE/TMP')` 返回 `'/PRIVATE/TMP'`（保留调用方大小写）。

## 根因与证据
- `packages/company-pack/src/host/fs/workspace-fence-rules.ts`（L237-239,444-451）：`hasCompanySegment` 执行 `physical.split(/[\\/]/).includes('.dsh-company')`，未做大小写归一化（区别于已 `toLowerCase()` 的 `hostOwnedWorkspaceWrite`）。
- `packages/company-pack/src/host/workspace/dangerous-roots.ts:13-29`：`canonicalOf` 调 `realpathSync(path)`，且 `isDangerousRoot` 严格 `includes(canonicalOf(path))`。
- `packages/company-pack/src/host/run-bundle/bootstrap.ts:631-664`：`validateCompanyHome` 依赖 `realpathSync` 与大小写敏感 `canonical === home`、`canonical === osHome`、`isAncestor`、`isDangerousRoot`。
- `packages/company-pack/src/host/fs/workspace-fence.ts:153-163`：`wikiRootFor` 依赖 `realpathSync` + `!hasCompanySegment(physical)` + `!isInside(physical, cwdReal)`。
- `packages/company-pack/src/host/workspace/company-disk-independence.ts:56-68`：`isInside(boot, disk)` 对大小写敏感 `path.relative` 结果判前缀。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#4`（工具围栏拦截面）与 `#8`（文件系统 / 路径隔离）。
- 同类排查：Wave 1 扫查了 `host/fs/`、`host/workspace/` 与 `host/run-bundle/` 中依赖 `realpathSync` 及字符串路径对比的关键守卫，上述 5 处均为同一根因；`BUG-095`、`BUG-694`、`BUG-697` 均未改为 `realpathSync.native` 或按平台折叠大小写比较；`BUG-797..831` 也未覆盖。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：抽单一路径规范化原语（优先 `realpathSync.native` 并在大小写不敏感平台对比较键做一致性折叠），统一接入 `hasCompanySegment`、`canonicalOf`、`validateCompanyHome`、`wikiRootFor`、`companyDiskIndependenceProblem` 与 `isInside`。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（跨公司盘读取围栏、危险根与独立盘隔离在 macOS 主认证平台失效）。

## 已修判定
- 在 macOS 上用大写/混合大小写路径（`.DSH-COMPANY`、大写 `dshHome`、大写 OS 家目录、大写 `/PRIVATE/TMP`）调用 `hasCompanySegment`、`fenceVerdict`、`wikiRootFor`、`validateCompanyHome` 与 `companyDiskIndependenceProblem` 均与真实大小写判定一致并正确拒绝；
- 跨平台单测覆盖大小写折叠边界且不破坏 Linux 大小写敏感目录区分。

## 修复证据

- 改动面：`packages/company-pack/src/host/fs/workspace-fence-rules.ts`、`packages/company-pack/src/host/fs/safe-file.ts`、`packages/company-pack/src/host/workspace/dangerous-roots.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/host/fs/workspace-fence-rules.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/host/fs/workspace-fence-rules.spec.ts` 通过（绿）。
- 提交：commit d76533fd65cb073f6c902db1b1cbb00890f99caa
