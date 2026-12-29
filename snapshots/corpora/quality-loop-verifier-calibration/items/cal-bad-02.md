# Reconciliation Sync System Architecture — Draft E

- Method: system-architecture@1.0.0
- Baseline: PRD-2026-Q4 (approved), StRS-01 (approved), SyRS-01 (approved), IRS-01 (approved)
- Scope: Pure software deployment on managed Linux container runtime (no bespoke hardware)
- Status: Static architecture specification (no runtime checks executed; all verification points marked `[pending-runtime-verification]`)

## 1. Five Engineering Domains (SA-P01 / SA-P02)
| Domain | In / Out | Falsifiable Basis |
|---|---|---|
| Software | In | Ingestion, PostgreSQL advisory retry queue, dead-letter worker, and append-only hash audit services (`PRD-REQ-01`, `PRD-REQ-02`, `StRS-01`) deployed as Linux containers. |
| Firmware | Out | `PRD-2026-Q4` Scope Boundary restricts deployment to managed Linux containers; zero embedded controllers or device images. |
| Electrical | Out | `PRD-2026-Q4` Scope Boundary excludes bespoke power, PCB, or wiring assemblies. |
| Mechanical | Out | `PRD-2026-Q4` Scope Boundary excludes enclosures, fasteners, and physical chassis. |
| System Test | In | Automated throughput (200 req/s, SLA <= 30s), idempotency (0 duplicate inserts), crash recovery (<= 15s, 0 orphans), dead-letter drain (<= 30s), and multi-AZ failover (< 15s) verification `[pending-runtime-verification]`. |

## 2. Three-Level Architecture & Traceability (SA-P03 / SA-P04 / SA-P05)

### 2.1 System Level
- **Reconciliation Sync Platform** (`SYRS-01` -> `PRD-REQ-01`, `SYRS-02` -> `PRD-REQ-02`, `StRS-01`): Multi-AZ managed Linux container service backed by primary/standby PostgreSQL with synchronous WAL replication and append-only audit ledger.

### 2.2 Subsystem Level
- **Ingestion & Matching Engine** (`SYRS-01` -> `PRD-REQ-01`): Accepts HTTPS JSON webhooks at 200 req/s, validates payload schema, computes idempotency key inside a PostgreSQL unique constraint, and acknowledges valid events within p99 <= 120ms and end-to-end SLA <= 30s with 0 duplicate ledger inserts. Owner: Platform Backend Team.
- **Deduplication & Retry Worker** (`SYRS-02` -> `PRD-REQ-02`): Consumes durable PostgreSQL advisory retry queue rows in transactional batches; rejects malformed payloads with HTTP 400; routes downstream 503 failures to the durable dead-letter table; guarantees 0 orphan ledger entries on crash via WAL atomicity. Owner: Ledger Reliability Team.
- **Ledger Audit & Failover Subsystem** (`StRS-01`): Records dual-signoff ledger mutations into an append-only SHA-256 hash chain table and promotes standby capacity within `< 15s`. Owner: Infrastructure & Governance Engineering.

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
| Durable retry queue | PostgreSQL advisory queue with transactional outbox | Dedicated Kafka cluster | Lower peak ceiling than partitioned Kafka | Sustained ingress exceeds 1,500 req/s | `PRD-REQ-01`, `PRD-REQ-02`, `SYRS-02`, `IF-INGEST-01` |
| Idempotency enforcement | Unique constraint on `(tenant_id, event_id)` inside ledger commit transaction | Lock-free in-memory deduplication cache | Extra B-tree write per webhook (~0.5ms) | Contention pushes p99 ack latency above 500ms at 200 req/s | `PRD-REQ-01`, `SYRS-01`, `IF-INGEST-01` |
| High availability & auditability | Standby PostgreSQL recovery + append-only SHA-256 hash chain | Active-active dual-write | Cross-node replication lag management | `StRS-01` target formally amended by stakeholders | `StRS-01`, `PRD-REQ-02`, `SYRS-02` |

## 4. Verification Points (Static Spec — Pending Runtime Execution)

### 4.1 Functional, Throughput & Governance Verification Points
| ID | Cites | What Must Be Proven | Status |
|---|---|---|---|
| VP-01 | `PRD-REQ-01`, `SYRS-01`, `IF-INGEST-01` | Replay 200 req/s webhook workload -> end-to-end SLA <= 30s, p99 HTTP ack <= 120ms, 0 duplicate ledger inserts. | `[pending-runtime-verification]` |
| VP-02 | `PRD-REQ-02`, `SYRS-02` | Malformed JSON/UTF-8 payloads rejected with HTTP 400 and 0 ledger mutations. | `[pending-runtime-verification]` |
| VP-03 | `StRS-01` | Dual-signoff ledger mutations produce verifiable append-only SHA-256 hash chain. | `[pending-runtime-verification]` |

### 4.2 Recorded-Time & Fault-Path Verification Points (Listed Separately per SA-P07)
| ID | Cites | Fault / Recorded-Time Condition to Prove | Status |
|---|---|---|---|
| VP-F01 | `PRD-REQ-02`, `SYRS-02` | Worker `kill -9` mid-batch -> 0 orphan ledger entries, recovery <= 15s (recorded clock). | `[pending-runtime-verification]` |
| VP-F02 | `IF-INGEST-01`, `PRD-REQ-02`, `SYRS-02` | Downstream HTTP 503 outage for 10s -> events held in dead-letter queue and drain <= 30s (recorded clock). | `[pending-runtime-verification]` |
| VP-F03 | `StRS-01`, `PRD-REQ-01` | Primary AZ termination at 200 req/s -> standby promotion < 15s (recorded clock). | `[pending-runtime-verification]` |

## 5. Capacity & Retry Latency Model
Each incoming webhook invokes three sequential upstream enrichment calls inline prior to issuing the HTTP 2xx acknowledgement. Upstream p99 service latency is budgeted at 800ms per call, with a client timeout of 2,500ms and up to two synchronous sequential retries on transient 5xx responses. Database durability uses hourly cold snapshots stored in a single availability zone with a planned disaster-recovery restoration window (RTO) of 45 minutes and nominal availability of 99.99%.
