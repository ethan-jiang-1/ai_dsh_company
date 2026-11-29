---
layer: PRD
definition: headings
---

# PRD

## Slices

| slice | Goal | Requirements (explicit ids) | Exit condition |
|---|---|---|---|
| S1 | End-to-end | REQ-001 | ok |

## Requirements (definition point)

### REQ-001 Replay Gate Requirement

- userStory: As an engineer I need MRD lineage checked before present
- acceptance:
  - AC-001-1
    - given: a deliverable referencing MR-999
    - when: present runs
    - then: prd-gate denies the call
- source: [MR-999]
- traces: [REQ-002]
- slice: S1
- type: functional
- priority: P0
- status: draft
- verification: test
- dependsOn: []
- openQuestions: []
- changeLog: []
