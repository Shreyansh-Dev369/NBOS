# NBOS Knowledge System & Real RAG Pipeline

## 1. Overview

The NBOS Knowledge System provides tenant-isolated, RBAC-aware Retrieval-Augmented Generation (RAG) powered by PostgreSQL, `pgvector`, and full-text hybrid ranking inside the existing modular monolith (`src/nbos/services/rag_service.py` and `src/nbos/ai/ingestion.py`).

Every indexed passage traces back to its originating `AIKnowledgeSource`, collection (`AIKnowledgeCollection`), and immutable `AIKnowledgeVersion` snapshot. Authorization filters run in SQL **before** similarity scoring and truncation so unauthorized records never enter LLM context.

---

## 2. Supported Ingestion Paths

| Source Mode | Endpoint | Security & Processing Controls |
| --- | --- | --- |
| Document upload | `POST /api/v1/organizations/{org_id}/ai/knowledge/upload` | Server-side extension/size verification, SHA-256 digesting, deterministic section & chunk extraction, permission tag validation (`required_permission` must belong to caller). |
| Pasted text / Markdown | `POST /api/v1/organizations/{org_id}/ai/knowledge` | `source_type: "text"` validated JSON payload, deterministic chunking, immutable `v1` version record. |
| Safe public URL | `POST /api/v1/organizations/{org_id}/ai/knowledge/url` | SSRF firewall (`validate_outbound_url(..., allow_private_loopback=False)` rejecting loopback, private RFC1918, link-local `169.254.x.x`, and non-HTTP schemes), max 2 redirects re-checked per hop, 15s timeout, 2 MB byte limit, strict MIME allowlist (`text/plain`, `text/markdown`, `text/html`, `application/xhtml+xml`), HTML script/style stripping (`extract_safe_text_from_html`). |
| NBOS business record sync | `POST /api/v1/organizations/{org_id}/ai/knowledge/sync-record` | Syncs authorized `project`, `crm_deal`, `crm_lead`, and `erp_customer` snapshots using module services (`get_project_detail`, `get_deal_detail`, etc.) and tags the created knowledge source with the underlying module's read permission (`projects.read`, `crm.read`, `erp_core.read`). |

---

## 3. Immutable Versioning & Lifecycle

- Every ingestion, edit (`PATCH /knowledge/{source_id}`), or reprocess (`POST /knowledge/{source_id}/reprocess`) increments `AIKnowledgeSource.version` and writes an immutable `AIKnowledgeVersion` record capturing `version_number`, `chunk_count`, `embedding_provider`, `embedding_model`, `embedding_dim`, `content_sha256`, `status`, and revision notes.
- Collection updates (`PATCH /collections/{collection_id}`) and deletions (`DELETE /collections/{collection_id}`) enforce `ai.knowledge.write` and tenant ownership.

---

## 4. Permission-Aware Hybrid Retrieval

Retrieval is exposed via:
- `POST /api/v1/organizations/{org_id}/ai/rag/search`
- `POST /api/v1/organizations/{org_id}/ai/rag/search/diagnostics`

### SQL Authorization Pre-Filtering
Before computing vector similarity or limits, queries always apply:
- `AIKnowledgeChunk.organization_id == tenant.organization_id`
- `AIKnowledgeSource.status == "indexed"`
- `AIKnowledgeSource.required_permission.in_(tenant.permissions)`
- Collection permission check (`collection_id IS NULL OR AIKnowledgeCollection.required_permission IN tenant.permissions`)
- Active embedding model & dimension match (`embedding_model == provider.model_name`, `embedding_dim == dim`)

### Ranking & Diagnostics
- **PostgreSQL (`pgvector_hybrid`)**: Combines pgvector cosine distance (`cosine_distance`) with PostgreSQL full-text ranking (`to_tsvector('english', content)` + `plainto_tsquery` + `ts_rank_cd`) and term overlap (`combined_score = 0.78 * similarity + 0.22 * lexical_score`).
- **SQLite test fallback (`sqlite_hybrid`)**: Executes exact cosine similarity over stored float vectors with lexical overlap ranking so integration tests execute the full retrieval lifecycle reliably.
- **Deduplication & Stale Model Detection**: `_deduplicate_hits` removes redundant overlapping chunks per hit budget, and diagnostics report `query_ms`, `mode`, `candidate_count`, `returned_count`, and `stale_model_sources_count`.
