# Agent Note: pre-push 改动面增量覆盖底线与前道研发纪律收紧

Status: implemented

> Owns: `checks/lib/coverage-baseline.ts#checkIncrementalCoverage`
> Pin: `tests/tools/coverage-baseline.spec.ts`
> Supersedes: 部分 notes/implemented/process/2026-11-27-prepush-fast-path-and-test-budget.md

## 问题

[2026-11-27-prepush-fast-path-and-test-budget](2026-11-27-prepush-fast-path-and-test-budget.md) 将全量 `coverage:ratchet` 移出 `.githooks/pre-push` 后，解决了 300+ spec 插桩打满 CPU 的超时问题，但留下了两处前道漏口：
1. 新增零覆盖源码模块或对已有模块引入大面积覆盖率回退，可以无阻进入主干，直到发版前 `pnpm release --verify` 或每周 CI 才集中暴露；
2. 开发与收尾环缺少硬约束的动手前契约核对/全仓 `git grep` 清单、提审前 60 秒低级错自查、先盲审后 `git mv` 归档，以及「`push` 绿不等于收口绿」的显式口径，导致同类低级错与验证欠账反复流入评审与收口阶段。

## 决定

1. **改动/新增源码的增量覆盖底线前移到 `pre-push` 单次 Vitest 热路径**：
   - 在 [coverage-baseline.ts](../../../checks/lib/coverage-baseline.ts) 新增 `isInstrumentedSource()`（对齐 `vitest.config.ts` 插桩路径集合并排除 `.d.ts`）与 `checkIncrementalCoverage()`，直接复用 `NEW_FILE_FLOOR` 与 `coverage-baseline.json`（含 `exemptions`）单一真相源；
   - [pre-push-surfaces.ts](../../../checks/pre-push-surfaces.ts) 在 `--exec-plan` 的单次 Vitest 调用中仅对本次出站 diff 触碰且未豁免的插桩源码附带 `--coverage.include=<file>`，既零额外冷启，又拦截零覆盖新模块与覆盖率回退；若基线文件缺失则 fail-closed 拦下。
2. **劳动纪律与防假绿四条规则写进现行开发与收尾文档**：
   - [dev-loop.md](../../../docs/guides/dev-loop.md)、[testing.md](../../../docs/testing.md) 与 [close-out-definition](../../../.agents/skills/close-out-definition/SKILL.md) 固化：① 动手前真实契约核对 + 删改旧名全仓 `git grep`；② 零计数/反向断言必须带非空全集前置（fail-closed）且安全/围栏 spec 保留至少一条零 `overrides` 生产默认路径用例；③ 提审前 60 秒五项硬自查与先盲审后 `git mv` 归档；④ 非 docs-only 改动收口前实跑受影响面 `smoke:surface` 与改动面增量覆盖。

## 备选方案

1. **把全量 `coverage:ratchet` 重新放回 `.githooks/pre-push`**：被否。全量 V8 插桩耗时数分钟且打满本机 CPU，会重新诱发维护者频繁 `--no-verify` 绕过钩子。
2. **仅靠发版前 `pnpm release --verify` 兜底**：被否。发版时已堆积多轮改动，零覆盖模块与回归欠账集中爆发，返工成本成倍放大。
3. **把前道纪律做成新的结构门禁**：被否。`policy.md §P2` 限制门禁封顶，且研发自查次序与归档顺序属于工作流纪律而非纯静态源码不变量，归 [dev-loop.md](../../../docs/guides/dev-loop.md) 与 [close-out-definition](../../../.agents/skills/close-out-definition/SKILL.md)。

## 后果

- **买到**：0% 覆盖新模块与单文件覆盖率回退在 `git push` 当场被拦下，无需等待发版或周跑 CI；全量棘轮仍留在收口/发布链，不牺牲日常推送响应速度。
- **付出**：触碰插桩源码时 `pre-push` 会为改动文件开启 scoped V8 覆盖率（秒级额外开销）；收口阶段必须显式核对增量覆盖与受影响真入口面，不能用 `push` 通过替代收口验收。

## 验证

- 增量覆盖逻辑：[coverage-baseline.spec.ts](../../../tests/tools/coverage-baseline.spec.ts)（新增未达 `NEW_FILE_FLOOR` 的插桩文件或已有文件跌破基线即触发 `incremental-coverage:*` 红灯）。
- `pre-push` 执行计划与 fail-closed：[pre-push-surfaces.test.ts](../../../tests/checks/pre-push-surfaces.test.ts)（缺失 `coverage-baseline.json`、未过滤豁免文件或丢掉 `--coverage.include` 即红）。
- 文档预算与双向取代回链：`pnpm verify`（`doc-budget`、`notes-format`、`notes-supersession`、`surface-coverage`）。
- 后续补测与真挂载传输根因：[2026-12-22-preset-smoke-keepalive-econnreset-and-coverage-ratchet](../testing/2026-12-22-preset-smoke-keepalive-econnreset-and-coverage-ratchet.md)。
