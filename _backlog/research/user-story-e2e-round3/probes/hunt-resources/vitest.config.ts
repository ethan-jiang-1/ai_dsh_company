import base from '../../../../../vitest.config.ts'

export default {
  ...base,
  test: {
    ...base.test,
    include: ['_backlog/research/user-story-e2e-round3/probes/hunt-resources/**/*.spec.{ts,tsx}'],
  },
}
