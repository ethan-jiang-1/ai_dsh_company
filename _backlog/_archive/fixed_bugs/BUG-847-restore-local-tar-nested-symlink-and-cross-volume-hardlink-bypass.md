---
status: 已修
severity: P0
opened: 2026-12-21
---

# BUG-847：`restore-local.sh` 归档校验漏嵌套软链与跨卷硬链，致 `root` 任意文件覆写与跨卷窃取 Hub SQLite

> 严重级别：P0（阻断）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
`BUG-830` 为 `restore-local.sh` 增加了 `tar -tzf` 路径穿越校验和顶层 `-L "$STAGE/$vol"` 检查，但完全未检查归档内的嵌套软链、跨卷硬链与特殊条目（字符/块设备节点、FIFO）：
1. **跨卷硬链窃取 Hub SQLite**：恶意 `.tgz` 在 `company-s4-ceo-home/exfil.sqlite` 放硬链（`typeflag='1'`）指向 `company-s4-hub-data/hub.sqlite`，可通过所有 pre-check，最终随 `(cd "$STAGE/$vol" && tar cf - .)` 把全公司令牌哈希与私有消息复制进 `ceo` 卷；
2. **嵌套软链致 `root` 任意文件覆写**：`company-s4-ceo-home/.env`（或 `collaboration.json`）做成指向 `/app/packages/company-pack/package.json` 等任意路径的软链（`typeflag='2'`），容器以 `root` 启动时 `node-entry.ts` 沿软链执行 `writeFileSync` + `chmodSync(0o600)` 覆写目标文件。

## 运行面
`deploy`（`tools/deploy/restore-local.sh`、`tools/deploy/node-entry.ts`）。

## 复现
构造包含 `company-s4-ceo-home/exfil.sqlite`（硬链至 `company-s4-hub-data/hub.sqlite`）或 `company-s4-ceo-home/.env`（软链至 `/app/target`）的 tar 归档并校验：
```sh
tar -tzf crafted.tgz | head -n 5
# tar -tzf 仅输出成员名，不输出 typeflag 与 linkname，现有 pre-check 与顶层 `-L "$STAGE/$vol"` 均放行
```
对照 `tools/deploy/restore-local.sh`（L53-54,105-113） 可见解压与拷回全程以容器 `root` 执行，且从未检验成员类型与 `linkname`。

## 根因与证据
- `tools/deploy/restore-local.sh:53-81`：预检调用 `tar -tzf "$ARCHIVE"`，仅见路径名而无条目类型（`d`/`-`/`l`/`h`/`c`/`b`/`p`）与链接目标。
- `tools/deploy/restore-local.sh:100-113`：仅检查顶层 13 个卷目录 `[ ! -d "$STAGE/$vol" ] || [ -L "$STAGE/$vol" ]`，未扫描 `$STAGE/$vol` 内部软链、跨卷硬链及特殊文件节点；`tar xzf` 以 `root` 直接解包。
- `tools/deploy/node-entry.ts`（L89-93,139）：容器 `root` 进程启动时直接 `writeFileSync` + `chmodSync` 写 `.env` 与 `collaboration.json`（不校验非软链）。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#8`（文件系统 / 容器安全 / 软链硬链逃逸）。
- 同类排查：直接绕过 `BUG-830`（`tests/checks/deploy-scripts.test.ts:199-227` 仅测路径穿越与顶层软链）；同一脚本的非原子 wipe-before-copy 与覆盖 S4-cloud 编排问题另立 `BUG-865`。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：在宿主机与容器解包前用可靠方式（如 `tar -tvzf` 或 Python/Node tar 头解析器）逐条验证所有归档成员仅允许普通文件与目录（拒绝任何硬链、跨卷/绝对路径/逃逸软链、设备节点与 FIFO），解包时加安全标志并在拷贝前复查 `find "$STAGE/$vol" ! -type f ! -type d`；`node-entry.ts` 写入 `.env` / `collaboration.json` 前也应校验非软链。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（可导致 Hub 全量凭据/消息跨卷泄露与容器 `root` 任意文件覆写）。

## 已修判定
- 含嵌套软链、跨卷硬链、设备节点或 FIFO 的归档在 `restore-local.sh` 阶段即被拒绝退出（非 0），不改动任何卷数据；
- `tests/checks/deploy-scripts.test.ts` 新增嵌套软链与跨卷硬链负例并转绿。

## 修复证据

- 改动面：`tools/deploy/restore-local.sh`、`tools/deploy/node-entry.ts`
- 红：删除本轮修复/回归断言时，`pnpm test:checks tests/checks/deploy-scripts.test.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test:checks tests/checks/deploy-scripts.test.ts` 通过（绿）。
- 提交：commit 00890da0a45c92fa709d0b7e679679b036b55153
