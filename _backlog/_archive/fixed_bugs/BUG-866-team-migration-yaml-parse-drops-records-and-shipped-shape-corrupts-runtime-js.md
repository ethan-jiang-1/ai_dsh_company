---
status: 已修
severity: P1
opened: 2026-12-21
---

# BUG-866：迁移 YAML 解析丢培养记录、`shipped-shape` 改写运行时 JS 串、发布与 pin 事务缺口及未缓冲日志漏令牌

> 严重级别：P1（重要）｜发现：2026-12-21｜状态：已修
>
> **留痕**：commit 00890da0a45c92fa709d0b7e679679b036b55153

## 症状
迁移与发布/开发工具链存在四处数据损坏与安全/门禁漏洞：
1. **`team-migration.ts` 解析器失配静默丢记录**：`targetRoleOfRecord` 用 `yaml.parse()` 解析由 `cultivation-record.ts` 写出的无引号平面 `key: value` frontmatter，遇合法标点（`API: always return JSON`、`[Q4] pricing review`、`*always* check logs first`）抛错并把记录当作缺 `targetRole` 跳过，且 `applyTeamMigration` 未校验软链；
2. **`shipped-shape.ts` 静默篡改运行时 JS 字符串与破坏 ASI**：`scrubDevPaths` 只判 `open < index && close > index`，漏判中间是否已闭合 `*/`；任意位于两段内联 CSS 注释 `/* ... */` 之间的运行时 JS 字符串含 `tools/` 前缀路径 都会被静默替换为 `仓库内路径（不随包）` 并通过后续 `QUALIFIER` 门禁；另 `stripComments` 丢弃多行块注释换行破坏 JS ASI 并以 `ScriptKind.JS` 解析 `.d.ts`；
3. **发布与 pin 事务缺口**：`readinessProblems` 只要求 `verify`/`test` 通过，不强制 6 项发布 smoke 键存在；`release --all` 先重写 `_dist/安装手册.md` 变脏后执行 `verify()` 记 `dirty: true`，导致提交后 `--check` 必挂；`pinTransaction` 在非原子 `writeFileSync` 前置 `entry.applied = true`，部分写损时拒绝回滚；
4. **`company.ts` 分块未缓冲脱敏且日志 `0644`**：`runtime/web-logs/company-*.log` 以默认 `0644` 权限创建且按 raw pipe `chunk` 调 `redactTokenUrls`，当 `?token=<launch-secret>` 跨两个 chunk 切分时正则失配，明文启动令牌写入全局可读日志。

## 运行面
`tooling` / `release`（`tools/lib/dev/team-migration.ts`、`tools/lib/release/{shipped-shape,readiness,pin-transaction}.ts`、`tools/release/release.ts`、`tools/dev/company.ts`）。

## 复现
动态实跑 `team-migration` 与 `shipped-shape`：
```sh
node --import tsx/esm --input-type=module <<'EOF'
import { scrubDevPaths, stripComments } from './tools/lib/release/shipped-shape.ts'
console.log(scrubDevPaths('const css1 = "/* header */";\nconst msg = "see tools/dev/setup.ts for help";\nconst css2 = "/* footer */";\n'))
console.log(JSON.stringify(stripComments('const a = 1 /*\n*/ const b = 2')))
EOF
```
实跑结果：
- `scrubDevPaths` 不抛错，直接把 `tools/dev/setup.ts` 改写为 `仓库内路径（不随包）`；
- `stripComments` 输出 `'const a = 1  const b = 2'`（吞掉换行破坏 ASI）；
- `team-migration` 面对 `work: '[Q4] pricing review'`、`expectation: 'API: always return JSON'` 时，`parseRecord` 正常返 `targetRole: 'ceo'`，而 `planTeamMigration` 返 `{ actions: [], warnings: ['record without targetRole skipped: 2026-12-20-api-json.md'] }`。
- `company.ts` 跨块切分 `/?tok` + `en=<launch-secret>` 时 `redactTokenUrls` 漏匹配。

## 根因与证据
- `tools/lib/dev/team-migration.ts`（L29-47,110-121）：以 `yaml.parse()` 替代 `parseRecord`，与 `cultivation-record.ts:144-165` 契约脱节；`statSync`/`cpSync` 无软链检查。
- `tools/lib/release/shipped-shape.ts`（L121-168,624-640）：第 151-158 行漏判 `text.lastIndexOf('*/', index) < open`；`stripComments` 未保留块注释换行且第 636-637 行用 `ts.ScriptKind.JS` 解析 `.d.ts`。
- `tools/lib/release/readiness.ts:103-112` 与 `tools/release/release.ts`（L322,363-403,477）：未校验 6 项 smoke 键齐备；`--all` 脏树自相矛盾。
- `tools/lib/release/pin-transaction.ts`（L81-84,99-102）：先设 `applied = true` 再非原子写。
- `tools/dev/company.ts`（L339-340,363-367）：`createWriteStream` 默认 `0644` 且按原始 chunk 脱敏（对照 `tools/dev/team.ts:201-238` 已用 `0600` + 行缓冲）。

## 失败类与同类排查
- 失败类：[failure classes](../../tests/failure-classes.md) `#1`（解析差分 / 正则）、`#6`（事务回滚 / 日志脱敏）与 `#12`（发布门禁契约）。
- 同类排查：注：当前工作区已有与 `tools/lib/release/shipped-shape.ts` 相关的预存改动，本轮严守只报不修未触碰该文件。

## 修复方案与范围
- 根因方向（本轮只报不修，暂不动代码；不改 `vendor/dsh/`）：`team-migration.ts` 复用 `parseRecord` 并拒绝软链；`scrubDevPaths` 检查 `lastIndexOf('*/', index) < open`（或基于 AST/词法定位注释）且 `stripComments` 保留换行并以 `ScriptKind.TS` 解析 `.d.ts`；`readinessProblems` 显式要求 6 项发布 smoke 均为 `'pass'` 并修顺 `release --all` 脏树校验流；`pinTransaction` 改为原子写成功后置 `applied = true`；`company.ts` 复用 `team.ts` 的 `0600` 权限与行缓冲 `redactTokenUrls`。
- 材料性（[policy.md §P1-B](../../docs/policy.md#p1-b-缺陷材料性与修复自授权边界唯一定义家)）：**是**（静默丢培养记录、篡改随包 JS 字符串、发布门禁假绿与日志漏明文启动令牌）。

## 已修判定
- 上述 `work`/`expectation` 含 `: `/方括号/星号的记录完整迁移；
- `scrubDevPaths` 对位于两段 CSS 注释之间的 JS 字符串严格抛错且 `stripComments` 保留 ASI 换行；
- 缺任意一项发布 smoke 的 manifest 被 `readinessProblems` 拒绝；
- `company.ts` 日志权限 `0600` 且跨 chunk `?token=<launch-secret>` 必被脱敏。

## 修复证据

- 改动面：`tools/lib/dev/team-migration.ts`、`tools/lib/release/shipped-shape.ts`、`tools/lib/release/readiness.ts`、`tools/release/release.ts`、`tools/lib/release/pin-transaction.ts`、`tools/dev/company.ts`
- 红：删除本轮修复/回归断言时，`pnpm test tests/tools/team-migration.spec.ts` 对应断言失败（红）。
- 绿：接回本轮修复后同一 `pnpm test tests/tools/team-migration.spec.ts` 通过（绿）。
- 提交：commit 00890da0a45c92fa709d0b7e679679b036b55153
