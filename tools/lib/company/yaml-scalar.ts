/**
 * Single-source re-export of YAML scalar parsing from `packages/company-pack/src/lib/docs/yaml-scalar.ts`
 * (tools/lib -> pack/src/lib one-way keyless consumption; verified by `tests/tools/meta-shape-parity.spec.ts`).
 */
export {
  yamlScalar,
  yamlScalarOrProblem,
  type YamlScalarProblem,
  type YamlScalarRead,
} from '../../../packages/company-pack/src/lib/docs/yaml-scalar.ts'
