# NBOS Phase 3 AI Intelligence API Reference

Base prefix: `/api/v1/organizations/{org_id}/ai`  
Module gate on every endpoint: `ai_assistant` (`403 module_disabled` when disabled).

| Method | Path | Permission | Purpose |
|---|---|---|---|
| `GET` | `/status` | `ai.use` | Provider & embedding adapter readiness (`configured`, model names) |
| `GET` | `/collections` | `ai.use` | List permission-accessible knowledge collections |
| `POST` | `/collections` | `ai.knowledge.write` | Create permission-scoped knowledge collection |
| `GET` | `/knowledge` | `ai.use` | List documents filtered by document & collection permissions |
| `POST` | `/knowledge` | `ai.knowledge.write` | Register metadata (and optional `content_text` ingestion) |
| `POST` | `/knowledge/upload` | `ai.knowledge.write` | Multipart file upload (`.pdf`, `.docx`, `.md`, `.txt`) + extract/chunk/embed |
| `GET` | `/knowledge/{source_id}` | `ai.use` + doc/coll perm | Document metadata, errors, text preview, and chunk diagnostics |
| `POST` | `/knowledge/{source_id}/reprocess` | `ai.knowledge.write` | Idempotently purge stale chunks and re-chunk/re-embed (`version += 1`) |
| `DELETE` | `/knowledge/{source_id}` | `ai.knowledge.write` | Delete document and immediately purge all vector chunks |
| `POST` | `/rag/search` | `ai.use` | Permission-filtered `pgvector` semantic similarity search |
| `GET` | `/conversations` | `ai.use` | List caller's own private conversations in tenant |
| `GET` | `/conversations/{conversation_id}` | `ai.use` + owner | Read conversation messages, citations, and linked proposals |
| `DELETE` | `/conversations/{conversation_id}` | `ai.use` + owner | Delete caller's conversation and messages |
| `POST` | `/assistant/chat` | `ai.use` | Synchronous grounded Business Assistant turn (or `503`/`429`) |
| `POST` | `/assistant/chat/stream` | `ai.use` | Server-Sent Events (`text/event-stream`) assistant turn (`delta` + `done`) |
| `GET` | `/actions` | `ai.use` | List staged AI action proposals (`status` filter supported) |
| `POST` | `/actions` | `ai.use` + target perm | Explicitly propose an allowlisted action (`create_task`, etc.) |
| `POST` | `/actions/{proposal_id}/approve` | `ai.approve` + target perm | Validate hash/expiry/RBAC & execute approved action transactionally |
| `POST` | `/actions/{proposal_id}/reject` | `ai.approve` | Reject pending proposal with optional reviewer note |
| `GET` | `/executions` | `ai.use` | Inspect recent AI execution ledger rows |
| `GET` | `/usage` | `ai.usage.read` | Recorded usage stats, tokens, cost, provider/feature breakdown, quota policy |
| `PUT` | `/policy` | `ai.approve` | Configure tenant `daily_request_limit` and `monthly_token_limit` |
