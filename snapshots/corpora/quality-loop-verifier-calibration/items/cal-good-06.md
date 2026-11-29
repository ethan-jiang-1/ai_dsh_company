# Batch Settlement Importer V&V (cal-good-06)

- Method: vv-plan@1.0.0
- Baseline: PRD-2026-Q4 + SyRS-01 + IRS-01

## 1. Left-to-Right Coverage Map (Count = 4)
| Artifact | Test Case | Covers | Level | Reproducible Condition & Pass Criterion |
|---|---|---|---|---|
| SYRS-01 | TC-001 | PRD-REQ-01 | L1 Unit | Run 100 duplicate webhook payloads -> DB inserts exact count 1 (0 dupes) |
| SYRS-02 | TC-002 | PRD-REQ-02 | L2 Integration | Inject malformed UTF-8 frame + replay -> 400 JSON error, log intact |
| IF-INGEST-01 | TC-003 | IRS-01 | L3 Fault/Boundary | Kill downstream DB for 10s, restore at T=10s (recorded clock) -> backlog drains in <= 30s |
| SYRS-01..02 | TC-004 | PRD-REQ-01, IRS-01 | L4 Acceptance | 15-min soak 200 req/s synthetic dataset -> p99 <= 120ms, error rate = 0.00% |

## 2. Level Coverage & Honest Disclosures
- L1..L4 all mapped above with 4 explicit TCs (total matched = 4).
- Failure state / recorded-time boundaries covered by TC-002 and TC-003.

Boundary tests include negative currency amounts and >10MB file rejection -> HTTP 413.
