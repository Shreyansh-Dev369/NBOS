# NBOS RAG Document Pipeline & Vector Retrieval

---

## 1. Supported Formats & Upload Validation (`ai/ingestion.py`)

Every uploaded file (`POST /api/v1/organizations/{org_id}/ai/knowledge/upload`) passes strict validation before extraction:

1. **Size Guard:** Rejects empty files (`0` bytes) and files exceeding `AI_MAX_UPLOAD_BYTES` (default `10 MB`).
2. **Extension Allowlist:** `.pdf`, `.docx`, `.md`, `.markdown`, `.txt`.
3. **MIME & Binary Signature Verification (Never Extension-Only):**
   - **`.pdf`**: MIME `application/pdf` (or `application/octet-stream` verified by header) AND `%PDF-` signature within the first 1,024 bytes. Encrypted (`/Encrypt`) PDFs and PDFs without extractable text streams record an explicit `"failed"` document status with `error_message` instead of throwing an unhandled 500 or leaving corrupt chunks.
   - **`.docx`**: ZIP signature `PK\x03\x04`, valid OOXML container containing `word/document.xml`, `< 25 MB` uncompressed size guard (zip-bomb protection), and DOCTYPE/ENTITY XML rejection prior to parsing Word headings and paragraphs.
   - **`.md` / `.txt`**: Valid UTF-8 text free of NUL `\x00` bytes; preserves Markdown ATX headings (`#`–`####`).

---

## 2. Structure-Aware Chunking & Reprocessing

- `chunk_extracted_sections(...)` respects document headings (`heading`) and PDF page boundaries (`page_number`), targeting `AI_RAG_CHUNK_SIZE` (default `1000` chars) with `AI_RAG_CHUNK_OVERLAP` (default `180` chars) snapped to paragraph/word boundaries.
- **Idempotent Reprocessing (`POST /ai/knowledge/{source_id}/reprocess`):** Atomically deletes existing `ai_knowledge_chunks` rows for `(organization_id, source_id)`, increments `source.version`, re-chunks from preserved `extracted_text`, and re-indexes inside one transaction—preventing duplicate chunks.
- **Embedding Dimension Consistency:** Embedding batches check that every returned vector has identical positive length (`embedding_dim`), stored on both `ai_knowledge_sources` and `ai_knowledge_chunks`.

---

## 3. Permission-Aware `pgvector` Retrieval (`services/rag_service.py`)

Authorization is enforced **inside the SQL query prior to similarity ranking (`ORDER BY` / `LIMIT`)**—never via post-filtering after top-k retrieval:

```sql
WHERE ai_knowledge_chunks.organization_id = :org_id
  AND ai_knowledge_sources.organization_id = :org_id
  AND ai_knowledge_sources.status = 'indexed'
  AND ai_knowledge_sources.required_permission IN (:caller_permissions)
  AND (
        ai_knowledge_sources.collection_id IS NULL
        OR ai_knowledge_collections.required_permission IN (:caller_permissions)
      )
  AND ai_knowledge_chunks.embedding_model = :active_embedding_model
  AND ai_knowledge_chunks.embedding_dim = :active_embedding_dim
```

- On PostgreSQL 16 + `pgvector`, cosine distance (`ai_knowledge_chunks.embedding <=> :query_vec`) executes directly in SQL filtering `(1 - distance) >= min_similarity`.
- On isolated offline SQLite tests (`tests/test_ai_rag.py`), the exact same SQL authorization query filters rows before Python cosine scoring runs.

---

## 4. Document Deletion & Lifecycle

Deleting a document (`DELETE /api/v1/organizations/{org_id}/ai/knowledge/{source_id}`) atomically purges all associated chunks and vector rows (`ai_knowledge_chunks`), removes retrieval visibility immediately, and writes an immutable `audit_events` entry containing only metadata (`title`, `filename`, `version`) without preserving document body text.
