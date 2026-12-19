# Agent Note: S3 单机盘按席位迁移：journal / records / methods，默认 dry-run

Status: implemented

> Owns: `tools/lib/dev/team-migration.ts#planTeamMigration`
> Pin: `tests/tools/team-migration.spec.ts`
> Supersedes: 无

> （2026-12-19）

## 问题

旧单机盘里六个角色的 journal、培养记录、方法混在同一公司盘/DSH home。切成 `dev:team`
一角一节点后，要把各角色私有数据送到对应席位，不能让别人的 journal/记录漏进某节点，也不能
删掉旧数据（它要继续作为冻结视图）。

## 决定

- `planTeamMigration` 读单机 workspace、DSH home 与 team.json 的节点，产出 per-seat actions：
  `kb/<role>/journal` 与 `kb/<role>/interface.md` → 对应节点 workspace；
  `cultivation/records` 按 frontmatter `targetRole` 过滤 → 对应节点；
  `company/methods/<company-role>` → 该角色节点，support methods（非公司角色目录）→ 每席。
- CLI `tools/dev/migrate-team.ts` 读 `team.json`，**默认 dry-run**，`--apply` 才用 `cpSync` 复制；
  `--force` 才覆盖已有目标文件；源公司盘始终不修改、不删除。
- v1 只迁 journal / interface / records / methods；共享 docs、档案室等不在本片；无 targetRole 的
  record 跳过并 warning；要求已有 `dev:team` team.json（S4 Docker 暂不支持）。

## 备选方案

- **把整个公司盘复制给每个节点**：会让某角色的 journal/记录泄漏给所有节点；否。
- **移动/删除源盘数据**：破坏「旧数据保留为冻结视图」；否。
- **一并迁移共享成品与档案室**：范围大且归属复杂，留待后续；本片只做角色私有切片，否。
- **把 support methods 只给某一席**：质量环等 support 每席都可能用，复制给每席；是。

## 后果

- 买到：按角色导出/导入 journal、interface、records、methods；dry-run 可审；源盘保留；support
  methods 每席都有。
- 付出：不是全量公司盘迁移；只认 `targetRole` frontmatter；已有目标文件默认不覆盖；依赖
  dev:team team.json，S4 Docker 无此清单。
- 仍未覆盖：共享 docs/档案室迁移、冲突合并策略、S4-local team 清单支持。

## 验证

- `tests/tools/team-migration.spec.ts`：两席 fixture 上 journal/interface/record/method 计划、support
  method 复制给两席、apply 后目标有角色私有数据且源数据仍在；缺 targetRole 的 record 产生 warning。
- CLI 对真实 2 席 `team.json` 的 dry-run 能列出动作且不写盘；索引生成器收录新入口。
