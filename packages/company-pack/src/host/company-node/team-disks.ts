/**
 * Dev:team startup gate (S1): both the owner company disk and the node-local
 * duty projection disk must be independent roots before any node is spawned.
 */
import {
  companyDiskIndependenceProblem,
  type CompanyDiskIndependenceProblem,
} from '../workspace/company-disk-independence.ts'
import { isInside } from '../fs/safe-file.ts'
import { canonicalPath } from '../run-bundle/paths.ts'

export interface TeamDiskNode {
  readonly role: string
  readonly workspace: string
  readonly dutyWorkspace: string
}

export interface TeamDiskProblem {
  readonly role: string
  readonly disk: 'owner' | 'duty'
  readonly code: CompanyDiskIndependenceProblem['code']
  readonly reason: string
}

export function teamDiskProblems(nodes: readonly TeamDiskNode[]): TeamDiskProblem[] {
  const problems: TeamDiskProblem[] = []
  for (const node of nodes) {
    const owner = companyDiskIndependenceProblem({ disk: node.workspace, bootWorkspace: node.workspace })
    if (owner !== undefined) problems.push({ role: node.role, disk: 'owner', code: owner.code, reason: owner.reason })
    const duty = companyDiskIndependenceProblem({ disk: node.dutyWorkspace, bootWorkspace: node.workspace, disallowEqualBoot: true })
    if (duty !== undefined) problems.push({ role: node.role, disk: 'duty', code: duty.code, reason: duty.reason })
  }
  for (let i = 0; i < nodes.length; i += 1) {
    for (let j = i + 1; j < nodes.length; j += 1) {
      const a = nodes[i]
      const b = nodes[j]
      if (a == null || b == null) continue
      const pairs: ReadonlyArray<readonly [string, string]> = [
        [a.workspace, b.workspace], [a.workspace, b.dutyWorkspace], [a.dutyWorkspace, b.workspace], [a.dutyWorkspace, b.dutyWorkspace],
      ]
      for (const [left, right] of pairs) {
        const leftCanon = canonicalPath(left)
        const rightCanon = canonicalPath(right)
        if (isInside(leftCanon, rightCanon) || isInside(rightCanon, leftCanon)) {
          problems.push({ role: b.role, disk: 'owner', code: 'inside-boot', reason: `Node disks overlap between ${a.role} and ${b.role}: ${leftCanon} / ${rightCanon}` })
          break
        }
      }
    }
  }
  return problems
}
