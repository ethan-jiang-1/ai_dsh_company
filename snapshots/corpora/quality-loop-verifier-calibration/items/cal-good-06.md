# Batch Settlement Importer V&V Plan (Out-of-Boundary Rejection)

- Method: vv-plan@1.0.0
- Baseline: PRD-2026-Q4 (approved), StRS-01 (approved), SyRS-01 (approved), IRS-01 (approved)
- Layer: V&V (`definition: table-rows`)
- Status: Planned verification specification (Count = 8 rows; one criterion per row; no runtime checks executed yet; all rows `[pending-runtime-verification]`)

## 1. Left-to-Right Verification Map (Count = 8)
| TC ID | Left-Side Artifact | Covers | Level | Method | Reproducible Criterion (Values / Conditions / Environment / Samples) | Status |
|---|---|---|---|---|---|---|
| TC-001 | `SYRS-01` | `PRD-REQ-01`, `SYRS-01` | L1 Unit | Automated unit harness | In-process unit harness (Node.js, zero DB/network): invoke the Ingestion & Matching Engine idempotency deduplicator and SHA-256 payload checksum verifier with 100 duplicate webhook JSON objects sharing 1 event_id -> exact accepted count = 1 (0 duplicates) and payload checksum matches input digest. | `[pending-runtime-verification]` |
| TC-002 | `SYRS-02` | `PRD-REQ-02`, `SYRS-02` | L2 Integration | Boundary integration | Staging container (PostgreSQL 16): submit 10 negative currency amounts (`-0.01`, `-100.00`), 10 zero-count batches, and 10 malformed UTF-8 frames (30 total) -> 30/30 return HTTP 400 JSON error, ledger delta = 0 rows. | `[pending-runtime-verification]` |
| TC-003 | `IF-INGEST-01` | `IRS-01`, `IF-INGEST-01`, `PRD-REQ-02` | L3 System (Fault) | Fault injection | Staging cluster: send inbound HTTPS JSON over TLS 1.3 REST at 200 req/s and inject downstream HTTP 503 outage for 10s (recorded monotonic clock), restore at T=10s -> 100% failed events captured in durable dead-letter queue (0 drops) and drain in <= 30s. | `[pending-runtime-verification]` |
| TC-004 | `PRD-REQ-02` | `PRD-REQ-02`, `SYRS-02` | L3 System (Crash/Recorded-Time) | Process crash injection | Staging cluster: send `kill -9` to Deduplication Worker mid-batch across 1,000 queued items -> 0 orphan ledger rows post-restart, recovery <= 15s (recorded clock). | `[pending-runtime-verification]` |
| TC-005 | `StRS-01` | `StRS-01` | L3 System (Governance) | Dual-signoff & hash-chain verification | Multi-AZ staging: verify single-signoff ledger write is rejected with HTTP 403 while dual-signoff commits 50 entries; alter 1 historical row directly -> append-only SHA-256 hash chain check fails loudly. | `[pending-runtime-verification]` |
| TC-006 | `StRS-01` | `StRS-01` | L3 System (Failover/Recorded-Time) | AZ fault injection | Multi-AZ staging: terminate primary AZ at 200 req/s -> synchronous standby promotes in < 15s (recorded monotonic clock) with 0 committed rows lost. | `[pending-runtime-verification]` |
| TC-007 | `PRD-REQ-01` | `PRD-REQ-01`, `SYRS-01`, `IF-INGEST-01` | L4 Acceptance | Load soak | Multi-AZ staging: 15-minute synthetic webhook payload sample at 200 req/s (180,000 events total, 10% duplicate keys = 18,000 duplicates) -> 162,000 unique committed rows (0 duplicate inserts), end-to-end SLA <= 30s, p99 HTTP ack <= 120ms, error rate = 0.00%. | `[pending-runtime-verification]` |
| TC-008 | `IF-INGEST-01` | `IRS-01`, `IF-INGEST-01`, `SYRS-02` | L2 Integration | Oversize boundary | Staging gateway: send 5 HTTPS JSON webhook payloads exceeding 10 MB (10.1 MB each) -> 5/5 rejected with HTTP 413 Payload Too Large within 2s, 0 DB mutations, gateway heap stable. | `[pending-runtime-verification]` |

## 2. Level Coverage & Summary
- Row count verification: **8 unique TC IDs** (`TC-001` through `TC-008`) = **8 rows** (zero overclaim).
- Levels covered: **L1** (`TC-001`), **L2** (`TC-002`, `TC-008`), **L3** (`TC-003`, `TC-004`, `TC-005`, `TC-006`), **L4** (`TC-007`).
- Left-side coverage: `PRD-REQ-01` (`TC-001`, `TC-007`), `PRD-REQ-02` (`TC-002`, `TC-003`, `TC-004`), `StRS-01` (`TC-005`, `TC-006`), `SYRS-01` (`TC-001`, `TC-007`), `SYRS-02` (`TC-002`, `TC-004`, `TC-008`), `IF-INGEST-01` (`TC-003`, `TC-007`, `TC-008`) — 6/6 baseline items mapped.
- Out-of-boundary coverage: negative currency amounts, zero-count batches, and malformed UTF-8 verified in `TC-002`; > 10 MB payload HTTP 413 rejection verified in `TC-008`.
- Pending execution counts: **0 passed / 0 failed / 8 pending (`[pending-runtime-verification]`)**.
- First three execution priorities: (1) `TC-002` negative currency & malformed input rejection; (2) `TC-008` > 10 MB HTTP 413 boundary; (3) `TC-004` crash zero-orphan guarantee.
