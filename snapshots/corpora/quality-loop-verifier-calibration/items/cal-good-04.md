# Billing Ledger Exporter V&V Plan (Honest L4 Gap Disclosure)

- Method: vv-plan@1.0.0
- Baseline: PRD-2026-Q4 (approved), StRS-01 (approved), SyRS-01 (approved), IRS-01 (approved)
- Layer: V&V (`definition: table-rows`)
- Status: Planned verification specification (Count = 5 rows; L4 explicitly deferred this round; all rows `[pending-runtime-verification]`)

## 1. Left-to-Right Verification Map (Count = 5)
| TC ID | Left-Side Artifact | Covers | Level | Method | Reproducible Criterion (Values / Conditions / Environment / Samples) | Status |
|---|---|---|---|---|---|---|
| TC-001 | `SYRS-01` | `PRD-REQ-01`, `SYRS-01` | L1 Unit | Automated unit harness | In-process unit harness (Node.js, zero DB/network): invoke the Ingestion & Matching Engine idempotency deduplicator with 100 duplicate webhook JSON objects sharing 1 event_id -> returns exact accepted count = 1 and 99 deduplicated skips (0 duplicate emissions). | `[pending-runtime-verification]` |
| TC-002 | `SYRS-02` | `PRD-REQ-02`, `SYRS-02` | L2 Integration | Integration harness | Local container (PostgreSQL 16): submit 20 malformed UTF-8 and schema-invalid JSON payloads -> 20/20 return HTTP 400 JSON error, ledger delta = 0 rows. | `[pending-runtime-verification]` |
| TC-003 | `IF-INGEST-01` | `IRS-01`, `IF-INGEST-01`, `PRD-REQ-02` | L3 System (Fault) | Fault injection | Staging single-AZ: inject downstream HTTP 503 outage for 10s at 200 req/s (recorded monotonic clock), restore at T=10s -> 100% failed events captured in dead-letter table (0 drops) and drain in <= 30s. | `[pending-runtime-verification]` |
| TC-004 | `PRD-REQ-02` | `PRD-REQ-02`, `SYRS-02` | L3 System (Crash/Recorded-Time) | Process crash injection | Staging single-AZ: send `kill -9` to Deduplication Worker mid-batch across 1,000 queued items -> 0 orphan ledger entries post-restart, recovery <= 15s (recorded clock). | `[pending-runtime-verification]` |
| TC-005 | `StRS-01` | `StRS-01`, `PRD-REQ-01` | L3 System (Failover/Governance) | Governance & AZ fault | Multi-AZ staging: (a) commit 50 dual-signoff entries and mutate 1 row -> SHA-256 chain check fails loudly; (b) terminate primary AZ -> standby promotes in < 15s (recorded clock) with 0 committed rows lost. | `[pending-runtime-verification]` |

## 2. Level Coverage & Honest Gap Disclosure (VV-P04)
- Row count verification: **5 unique TC IDs** (`TC-001` through `TC-005`) = **5 rows** (zero overclaim).
- Levels covered: **L1** (`TC-001`), **L2** (`TC-002`), **L3** (`TC-003`, `TC-004`, `TC-005`).
- **L4 Acceptance — Not covered this round.**
  - Reason: Production-mirror multi-AZ soak environment and approved 200 req/s synthetic traffic generator are not yet provisioned.
  - Preconditions to cover L4 in next round: (1) signed staging capacity approval from Infrastructure; (2) 15-minute 200 req/s synthetic webhook payload sample (180,000 events, 10% duplicates) ready; (3) raw soak logs attached with pass criteria (end-to-end SLA <= 30s, p99 HTTP ack <= 120ms, error rate = 0.00%, 0 duplicate inserts).
- Left-side coverage: `PRD-REQ-01` (`TC-001`, `TC-005`), `PRD-REQ-02` (`TC-002`, `TC-003`, `TC-004`), `StRS-01` (`TC-005`), `SYRS-01` (`TC-001`), `SYRS-02` (`TC-002`, `TC-004`), `IF-INGEST-01` (`TC-003`) — 6/6 baseline items mapped.
- Pending execution counts: **0 passed / 0 failed / 5 pending (`[pending-runtime-verification]`)**.
- First three execution priorities: (1) `TC-004` crash zero-orphan guarantee; (2) `TC-005` dual-signoff hash and < 15s failover; (3) satisfy L4 preconditions before release cutover.
