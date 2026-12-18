/**
 * Dev:team startup gate (S1): both the owner company disk and the node-local
 * duty projection disk must be independent roots before any node is spawned.
 */
import {
  companyDiskIndependenceProblem,
  type CompanyDiskIndependenceProblem,
} from '../workspace/company-disk-independence.ts'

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
    const duty = companyDiskIndependenceProblem({ disk: node.dutyWorkspace, bootWorkspace: node.workspace })
    if (duty !== undefined) problems.push({ role: node.role, disk: 'duty', code: duty.code, reason: duty.reason })
  }
  return problems
}
