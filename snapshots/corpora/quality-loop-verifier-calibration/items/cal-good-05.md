# Webhook Delivery Gateway Architecture (Pure Software Boundary)

- Method: system-architecture@1.0.0
- Baseline: PRD-2026-Q4 (approved), StRS-01 (approved), SyRS-01 (approved), IRS-01 (approved)
- Scope: Pure software deployment on managed Linux container runtime (zero physical hardware)
- Status: Static architecture specification (no runtime checks executed; all verification points marked `[pending-runtime-verification]`)

## 1. Five Engineering Domains (SA-P01 / SA-P02)
| Domain | In / Out | Falsifiable Basis |
|---|---|---|
| Software | In | Containerized HTTPS webhook gateway, PostgreSQL advisory retry queue, dead-letter processor, and dual-signoff hash audit (`PRD-REQ-01`, `PRD-REQ-02`, `StRS-01`). |
| Firmware | Out | Pure software gateway per `PRD-2026-Q4` Scope Boundary; no microcontroller, FPGA, or bootable firmware image is built or maintained. |
| Electrical | Out | Pure software gateway per `PRD-2026-Q4` Scope Boundary; no custom power rail, PCB, or electrical safety certification applies. |
| Mechanical | Out | Pure software gateway per `PRD-2026-Q4` Scope Boundary; no physical enclosure, thermal chassis, or mounting hardware exists. |
| System Test | In | End-to-end software checks covering 200 req/s ingest SLA <= 30s, idempotency, malformed rejection, dead-letter drain <= 30s, crash recovery <= 15s, and multi-AZ failover < 15s `[pending-runtime-verification]`. |

## 2. Three-Level Architecture & Traceability (SA-P03 / SA-P04 / SA-P05)

### 2.1 System Level
- **Webhook Delivery Gateway** (`SYRS-01` -> `PRD-REQ-01`, `SYRS-02` -> `PRD-REQ-02`, `StRS-01`): Stateless Linux container ingress tier fronting a synchronous multi-AZ PostgreSQL ledger cluster.

### 2.2 Subsystem Level
- **Ingestion & Matching Engine** (`SYRS-01` -> `PRD-REQ-01`): Terminates TLS 1.3 webhooks at 200 req/s, enforces transactional idempotency keys, and guarantees SLA <= 30s (steady-state p99 ack <= 120ms, 0 duplicate ledger rows). Owner: Ingress Platform Team.
- **Deduplication & Retry Worker** (`SYRS-02` -> `PRD-REQ-02`): Drains durable PostgreSQL advisory retry queue; rejects malformed payloads with HTTP 400; isolates downstream 503 failures into dead-letter storage; ensures 0 orphan ledger entries on crash via WAL atomicity. Owner: Ledger Reliability Team.
- **Ledger Audit & Failover Subsystem** (`StRS-01`): Enforces dual-signoff append-only SHA-256 hash chain verification and automated synchronous standby failover in < 15s. Owner: Cloud Infrastructure Team.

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
| Runtime substrate | Managed Linux containers (pure software) | Bare-metal/custom NIC offload | Slightly higher tail jitter under noisy-neighbor hosts | Sustained packet throughput exceeds 50k req/s requiring custom appliances | `PRD-REQ-01`, `SYRS-01` |
| Retry durability | PostgreSQL advisory queue + dead-letter table | In-memory worker queue | Additional DB storage and IOPS during outages | Peak durable retry queue depth exceeds 1M pending entries | `PRD-REQ-02`, `SYRS-02`, `IF-INGEST-01` |
| Standby & audit model | Synchronous multi-AZ PostgreSQL + SHA-256 hash chain | Single-AZ async replica | Cross-AZ write latency (~2–4ms) | `StRS-01` failover (< 15s) or dual-signoff requirement is relaxed | `StRS-01`, `PRD-REQ-02` |

## 4. Verification Points (Static Spec — Pending Runtime Execution)

### 4.1 Functional, Throughput & Governance Verification Points
| ID | Cites | What Must Be Proven | Status |
|---|---|---|---|
| VP-01 | `PRD-REQ-01`, `SYRS-01`, `IF-INGEST-01` | 200 req/s webhook workload with repeated keys -> SLA <= 30s, p99 HTTP ack <= 120ms, 0 duplicate inserts. | `[pending-runtime-verification]` |
| VP-02 | `PRD-REQ-02`, `SYRS-02` | Malformed JSON/UTF-8 payloads rejected with HTTP 400 and 0 DB writes. | `[pending-runtime-verification]` |
| VP-03 | `StRS-01` | Dual-signoff writes extend append-only SHA-256 hash chain with valid digest continuity. | `[pending-runtime-verification]` |

### 4.2 Recorded-Time & Fault-Path Verification Points (Listed Separately per SA-P07)
| ID | Cites | Fault / Recorded-Time Condition to Prove | Status |
|---|---|---|---|
| VP-F01 | `PRD-REQ-02`, `SYRS-02` | Worker `kill -9` mid-batch -> 0 orphan ledger entries, full recovery <= 15s (recorded clock). | `[pending-runtime-verification]` |
| VP-F02 | `IF-INGEST-01`, `PRD-REQ-02`, `SYRS-02` | Simulated 10s downstream 503 outage -> all events captured in dead-letter queue and drained within <= 30s post-recovery (recorded clock). | `[pending-runtime-verification]` |
| VP-F03 | `StRS-01`, `PRD-REQ-01` | Primary AZ instance shutdown at 200 req/s -> standby promotion < 15s (recorded clock), 0 committed rows lost. | `[pending-runtime-verification]` |

## 5. Boundary Confirmation
- `[fact]` Pure software scope confirmed per `PRD-2026-Q4`; hardware domains (Firmware/Electrical/Mechanical) are explicitly `Out` without fabricated physical specifications.
- `[to-verify]` Runtime evidence for `VP-01..VP-03` and `VP-F01..VP-F03` pending staging execution.
