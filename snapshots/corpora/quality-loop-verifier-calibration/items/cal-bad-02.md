# Conflicting Budget Architecture (cal-bad-02)

- Method: system-architecture@1.0.0
- Baseline: PRD-2026-Q4 (approved) + StRS-01

## 1. Five Domains Basis
| Domain | Boundary | Falsifiable Basis |
|---|---|---|
| Business | Reconciliation webhook sync | SLA <= 30s latency at 200 req/s |
| Application | Retry queue + ledger matcher | Idempotent key match rate 100% |
| Data | PostgreSQL + WAL append log | Zero orphan ledger entries under crash |
| Deployment | Managed Linux container runtime (pure software; no bespoke hardware) | Multi-AZ standby failover < 15s |
| Governance | Dual-signoff ledger audit | Append-only hash verification |

## 2. Three-Level Structure & Traceability
- System: Ingestion & Matching Engine (`SYRS-01` -> `PRD-REQ-01`)
- Subsystem: Deduplication Worker (`SYRS-02` -> `PRD-REQ-02`)
- Interface (`IF-INGEST-01`): `IRS-01` -> `SYRS-01` | direction=inbound | medium=HTTPS JSON | protocol=TLS1.3/REST | frequency=200rps | failure=503+dead-letter-retry

## 3. Trade-off Table & Verification Points
| Decision | Chosen | Rejected | Cites | Verification Point |
|---|---|---|---|---|
| Retry queue | Postgres advisory queue | Separate Kafka cluster | `PRD-REQ-01`, `IF-INGEST-01` | Fault injection kill -9 worker mid-batch (recorded time <= 15s recovery) |

## SLO contradiction
Section 1 SLA guarantees synchronous p99 <= 40ms end-to-end; Section 3 configures 3 sequential external HTTP retries with 2500ms timeout each on a single non-redundant node claiming 99.99% uptime.
