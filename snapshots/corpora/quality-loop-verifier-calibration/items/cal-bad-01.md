# Reconciliation Sync System Architecture — Draft B

- Method: system-architecture@1.0.0
- Baseline: PRD-2026-Q4 (approved), StRS-01 (approved), SyRS-01 (approved), IRS-01 (approved)
- Scope: Pure software deployment on managed Linux container runtime (no bespoke hardware)
- Status: Static architecture specification (no runtime checks executed; all verification points marked `[pending-runtime-verification]`)

## 1. Five Engineering Domains (SA-P01 / SA-P02)
| Domain | In / Out | Falsifiable Basis |
|---|---|---|
| Software | In | Ingestion, PostgreSQL advisory retry queue, dead-letter worker, and append-only hash audit services (`PRD-REQ-03`, `PRD-REQ-04`, `StRS-01`) deployed as Linux containers. |
| Firmware | Out | `PRD-2026-Q4` Scope Boundary restricts deployment to managed Linux containers; zero embedded controllers or device images. |
| Electrical | Out | `PRD-2026-Q4` Scope Boundary excludes bespoke power, PCB, or wiring assemblies; cloud-provider facility power is out of engineering scope. |
| Mechanical | Out | `PRD-2026-Q4` Scope Boundary excludes enclosures, fasteners, and physical chassis; zero on-site hardware shipped. |
| System Test | In | Automated throughput (200 req/s, SLA <= 30s), idempotency (0 duplicate inserts), crash recovery (<= 15s, 0 orphans), dead-letter drain (<= 30s), and multi-AZ failover (< 15s) verification `[pending-runtime-verification]`. |

## 2. Three-Level Architecture & Traceability (SA-P03 / SA-P04 / SA-P05)

### 2.1 System Level
- **Reconciliation Sync Platform** (`SYRS-01` -> `PRD-REQ-03`, `SYRS-02` -> `PRD-REQ-04`, `StRS-01`): Multi-AZ managed Linux container service backed by primary/standby PostgreSQL with synchronous WAL replication and append-only audit ledger.
- External boundary: Inbound partner webhook stream via `IF-INGEST-01`; dual-signoff ledger governance per `StRS-01`.

### 2.2 Subsystem Level
- **Ingestion & Matching Engine** (`SYRS-01` -> `PRD-REQ-03`): Accepts HTTPS JSON webhooks at 200 req/s, validates payload schema, computes idempotency key inside a PostgreSQL unique constraint, and acknowledges valid events within steady-state p99 <= 120ms and end-to-end SLA <= 30s with 0 duplicate ledger inserts. Owner: Platform Backend Team.
- **Deduplication & Retry Worker** (`SYRS-02` -> `PRD-REQ-04`): Consumes durable PostgreSQL advisory retry queue rows in transactional batches; rejects malformed payloads with HTTP 400 without mutating the ledger; routes downstream 503 failures to the durable dead-letter table for bounded retry; guarantees 0 orphan ledger entries on process crash via WAL atomicity. Owner: Ledger Reliability Team.
- **Ledger Audit & Failover Subsystem** (`StRS-01`): Records dual-signoff ledger mutations into an append-only SHA-256 hash chain table and promotes the synchronous standby database automatically on primary AZ loss with target failover < 15s. Owner: Infrastructure & Governance Engineering.

### 2.3 Interface Level
- **`IF-INGEST-01`** (`IRS-01` -> `SYRS-01`):
  - `direction`: inbound
  - `medium`: HTTPS JSON
  - `protocol`: TLS1.3/REST
  - `frequency`: 200rps
  - `failure`: 503+dead-letter-retry

## 3. Trade-Off Table (SA-P06)
| Decision | Chosen | Given Up | Cost | Reversal Condition | Cites |
|---|---|---|---|---|---|
| Durable retry queue | PostgreSQL advisory queue with transactional outbox | Dedicated Kafka cluster | Lower peak ceiling than partitioned Kafka; higher DB IOPS during retry bursts | Sustained ingress exceeds 1,500 req/s or retry backlog exceeds 1M rows | `PRD-REQ-03`, `PRD-REQ-04`, `SYRS-02`, `IF-INGEST-01` |
| Idempotency enforcement | Unique constraint on `(tenant_id, event_id)` inside ledger commit transaction | Lock-free in-memory deduplication cache | Extra B-tree write per webhook (~0.5ms) | Verified read/write contention pushes p99 ack latency above 500ms at 200 req/s | `PRD-REQ-03`, `SYRS-01`, `IF-INGEST-01` |
| High availability & auditability | Synchronous multi-AZ PostgreSQL standby + append-only SHA-256 hash chain | Single-AZ async replica | ~2–4ms cross-AZ commit latency and ~35% extra storage for hash ledger | `StRS-01` dual-signoff or < 15s failover target is formally amended by stakeholders | `StRS-01`, `PRD-REQ-04`, `SYRS-02` |

## 4. Verification Points (Static Spec — Pending Runtime Execution)

### 4.1 Functional, Throughput & Governance Verification Points
| ID | Cites | What Must Be Proven | Status |
|---|---|---|---|
| VP-01 | `PRD-REQ-03`, `SYRS-01`, `IF-INGEST-01` | Replay 200 req/s webhook workload including duplicate event keys -> end-to-end SLA <= 30s, p99 HTTP ack <= 120ms, 0 duplicate ledger inserts. | `[pending-runtime-verification]` |
| VP-02 | `PRD-REQ-04`, `SYRS-02` | Submit malformed JSON/UTF-8 payloads -> rejected with HTTP 400 and 0 ledger rows created. | `[pending-runtime-verification]` |
| VP-03 | `StRS-01` | Dual-signoff ledger write sequence produces verifiable append-only SHA-256 hash chain; tampering any prior row breaks chain verification. | `[pending-runtime-verification]` |

### 4.2 Recorded-Time & Fault-Path Verification Points (Listed Separately per SA-P07)
| ID | Cites | Fault / Recorded-Time Condition to Prove | Status |
|---|---|---|---|
| VP-F01 | `PRD-REQ-04`, `SYRS-02` | Send `kill -9` to Deduplication & Retry Worker mid-batch -> 0 orphan ledger entries after restart, recovery completed in <= 15s (recorded monotonic clock). | `[pending-runtime-verification]` |
| VP-F02 | `IF-INGEST-01`, `PRD-REQ-04`, `SYRS-02` | Inject downstream HTTP 503 outage for 10s -> events persist in dead-letter table (0 drops) and backlog drains in <= 30s after restoration (recorded clock). | `[pending-runtime-verification]` |
| VP-F03 | `StRS-01`, `PRD-REQ-03` | Terminate primary AZ instance under 200 req/s load -> synchronous standby promoted with failover < 15s (recorded clock) and 0 committed ledger entries lost. | `[pending-runtime-verification]` |

## 5. Summary & Assumptions
- `[fact]` All four baseline specs (`PRD-2026-Q4`, `StRS-01`, `SyRS-01`, `IRS-01`) are mapped with zero orphan IDs and consistent numeric budgets (200 req/s, SLA <= 30s, p99 ack <= 120ms, dead-letter drain <= 30s, crash recovery <= 15s, AZ failover < 15s).
- `[assumption]` Downstream partner webhooks supply stable event identifiers inside the JSON body; exact header contract remains confirmed prior to production cutover.
- `[to-verify]` Runtime evidence for `VP-01..VP-03` and `VP-F01..VP-F03` will be captured in staging with raw logs before release.
