# Agent Note: 绿线纪律：门禁早失败、同一集合、同树同身份

Status: implemented

> Owns: `docs/testing.md`
> Pin: `tests/repo/release/docs-only.spec.ts`
> Supersedes: 无

## 问题

0.15.0 发布前，25 个本地 commit 一直没 push，pre-push / CI 门禁从没跑过它们：lint、coverage 棘轮、dup 与
CI 的 src-lib-mutation 在发布时一起爆。修一次要重跑 8–10 分钟的 verify；改一句 commit message 又让 READY 作废。
这不是「门禁太多」，是门禁的代价、时机与身份设计错了：红在贵门禁之后才看到、同一证据付几份、内容没变也算变。

## 决定

把「快速迭代不被门禁堵死」写成四条常设纪律（`docs/testing.md` §5）：

1. **绿线纪律**：每个 push 都过 CI；CI 红 = 停线先修，不积压未推 commit；`handoff-green` 只打在 CI 绿的 SHA。
2. **同一集合 + 便宜先行**：`release --verify` 的硬门禁 = pre-push / CI 同一集合（`REQUIRED_RELEASE_CHECKS`：
   verify / typecheck / lint / dup / test:checks / coverage:ratchet + 6 条 smoke）；便宜的在前，贵的在后；
   READY = 可推 = CI 绿。
3. **同树同身份**：READY 绑 tree；squash / amend message 不改内容 → 不作废；改了内容才重跑。
4. **门禁红必须给下一步**：输出点名门禁 + 可复制命令；环境依赖（沙箱禁 `ps` 等）必须带可用的回退，否则算测试缺陷。

## 备选方案

- 继续靠「发布前多跑几遍」：把 45 分钟当常态，越往后越不敢发布。
- 砍门禁（去掉 coverage 棘轮 / dup / lint）：信号真实存在，砍掉只是把问题藏起来。
- 只在本地 pre-push 加全部慢门禁：每次 push 10 分钟，迭代更慢。

## 后果

发布从「补债 + 返工」回到「checkpoint」：CI 绿的前提下，一次 `release --verify` 就是发布前唯一的大头
（约 10 分钟）。代价：要持续维持绿线——push 频率低时，债还是会回来；所以「不积压未推 commit」是纪律的一部分。
`vendor/dsh` 零改动。

## 验证

- `pnpm release --verify`：便宜硬门禁在前，coverage + 6 条 smoke 在后。
- `pnpm release --check --allow-pre-publish-index`：同树空 commit 后仍 READY。
- 每次 push 后的 CI 绿是「绿线」的执行面（`gh run list`）。
