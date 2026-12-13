# Agent Note: 培养记录只有一个读写模型，归档不是生效方法的「消失」通道

Status: implemented

> Owns: `packages/company-pack/src/host/cultivation/cultivation-storage.ts#loadRecords`
> Pin: `tests/host/cultivation/cultivation-regressions.spec.ts`
> Supersedes: 无

> （2026-12-14）

## 问题

培养账本在 2026-12-14 巡检中暴露五个互相同源的缺口（BUG-708/709/710/711/712）：

1. 旧方法层迁移不逐级拒 symlink：目标方法层里的角色/slug 目录是链接时，`mkdirSync` 会跟过去把
   `SKILL.md` 写到方法根之外；
2. `SLUG_RE` 比 vendor skill loader 的 kebab 文法宽：`123`、`true`、`trailing-`、`double--hyphen`
   都能采纳成功，但 loader 不认，`check` 还报「一致」；
3. 记录 frontmatter 出现重复 `status:`（手工编辑/合并）时，`updateRecord` 只改第一处、`parseRecord`
   取最后一值：reject 回执成功而盘上仍 open，同一记录可采纳两次；`check` 反把正常方法报成孤儿；
4. `archive` 把仍在生效的 adopted 记录移到 `records-archive/`，而 check/revoke/verify/客户端只读
   live `records/`：撤回、验证、面板入口一起断裂，`purge` 还会删掉唯一引用；
5. `check` 固定只核当前角色并静默吞 `--role`，CEO 用 `enact --role cfo` 立的规矩从未被核对。

## 决定

1. **迁移逐级 lstat**：源角色目录、源 slug 目录、目标角色目录、目标 slug 目录任一是 symlink 即拒绝
   迁移并记 warning/invalid，绝不跟随写出方法根。
2. **slug 文法对齐 loader**：`SLUG_RE` 与 vendor `SKILL_NAME` 同为 kebab（首字符可数字、单连字符、≤64），
   额外排除 YAML 保留布尔词与纯数字（`name: 123`/`true` 会被 YAML 解析成非字符串）；采纳前拒绝。
3. **单一记录模型**：`applyRecordUpdates` 对每个要更新的键删除全部重复行、只留一行；`updateRecord`
   按解析后的模型重写完整 frontmatter。C A S 仍以旧全文做乐观并发。
4. **归档不是隐藏**：`archive` 跳过 `status: adopted && revokedAt === undefined` 的记录；
   `loadRecords(recordsDir, includeArchive)` 可并读 `records-archive/`，`check`/`revoke` 使用它，
   `readRecord`/`updateRecord` 在 live 缺失时回落到归档文件；`purge` 跳过归档里仍生效的唯一引用。
5. **check 作用域显式**：`--role=<role>` 只核该角色；不带时核「当前角色 + 全部有跨角色 adopted
   记录的角色」并在回执里区分单角色/全公司；不认识的参数与角色明确报错；记录里非名册
   `targetRole` 报「记录坏」而非抛错。

## 备选方案

- **把归档记录复制回 live 再操作**：会制造两份记录与两套 CAS 冲突；读模型并读归档更小，否。
- **直接拒绝重复 frontmatter 键的记录**：旧盘里已经存在的记录会变得既不能 reject 也不能 fix；
  收敛写模型能修复它，否。
- **只放宽 `archive` 的窗口**：不解决「生效记录被移出读模型」的根因，否。
- **让 check 永远全量**：单角色会话需要只核自己的方法层；`--role` 与默认集合已覆盖两种用法，否。

## 后果

- 买到：采纳/拒绝/归档/撤回/验证/面板共用一套记录模型；生效方法不会因归档从管理面消失；
  loader 与采纳面文法一致；CEO 能发现跨角色规矩缺方法。
- 付出：历史里不合 kebab 文法（或纯数字/布尔词）的 slug 不能再新增（已有方法仍按同一文法过滤）；
  归档里的老 adopted 记录现在会被 check/revoke 看见并可能被要求处理——这是有意为之。
- 客户端面板读模型已同步：`cultivation-data` 现在并读 `records-archive/`（live 优先、按文件名去重），
  历史归档记录在面板/规矩库仍可见可撤回；`listArchivedRecords` 对旧 mock/只读面可缺省（按空集）。

## 验证

- 钉住它的检查：`tests/host/cultivation/cultivation-regressions.spec.ts`（symlink 迁移、slug 文法、
  重复 status 收敛、归档隐藏负例、check 跨角色与参数报错）· `tests/host/cultivation/cultivation-maintenance.spec.ts`
  （archive/purge 既有语义）· `tests/host/cultivation/method-migration.spec.ts`（合法迁移）。
- 红形态：去掉迁移 symlink 守卫、放宽 `SLUG_RE`、让 `applyRecordUpdates` 只改首行、让 `archive`
  不跳过 adopted、或让 `loadRecords` 不并读归档，对应断言即红。
