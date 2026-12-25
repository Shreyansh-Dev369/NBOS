# NBOS Version 2.1 — CRM-to-Inventory Reservation Automation

**Date:** 2026-12-25  
**Migration:** `apps/api/alembic/versions/0019_v2_1_crm_deal_inventory.py`  
**Service:** `apps/api/src/nbos/services/crm_service.py` & `apps/api/src/nbos/services/inventory_service.py`  
**API Router:** `apps/api/src/nbos/api/v1/crm.py`

---

## 1. Schema Extension (Migration `0019_v2_1_crm_deal_inventory`)

Added four explicit, nullable/opt-in columns to `crm_deals` (never `crm_companies`):

| Column | Type | Default / Constraint | Purpose |
|---|---|---|---|
| `product_id` | `UUID` | Nullable FK -> `erp_products.id` (`ON DELETE SET NULL`), indexed (`ix_crm_deals_product_id`) | Canonical ERP SKU linked to the deal. |
| `warehouse_id` | `UUID` | Nullable FK -> `warehouses.id` (`ON DELETE SET NULL`), indexed (`ix_crm_deals_warehouse_id`) | Fulfillment warehouse supplying stock. |
| `product_quantity` | `Numeric(14, 3)` | Nullable; validated `> 0` when linked | Exact unit quantity to reserve. |
| `auto_reserve_on_win` | `Boolean` | `NOT NULL DEFAULT false` | Explicit opt-in trigger; never assumed true by default. |

Alembic rollback verified cleanly on `nbos_test`: `base -> 0019 -> 0018 -> 0019` (`CLEAN_UP1=0`, `CLEAN_DOWN18=0`, `CLEAN_UP2=0`).

---

## 2. Exact Trigger & Transition Rules

No hidden assumptions exist about when a sale becomes binding. Automatic reservation occurs **only** when **all** preconditions hold:

1. Caller enables `auto_reserve_on_win = True` on the deal.
2. Deal contains complete allocation fields: `product_id`, `warehouse_id`, and `product_quantity > 0`.
3. Linked `ERPProduct` belongs to the same `organization_id` and has `track_inventory = True` (service/non-tracked products rejected with HTTP `422`).
4. Linked `Warehouse` belongs to the same `organization_id`.
5. Modules `inventory` and `warehouse` are enabled for the organization.
6. Caller holds `crm.write` **and** `inventory.write` (missing `inventory.write` raises `403 AuthorizationError`).

Deals lacking product/warehouse/quantity information, or with `auto_reserve_on_win = False`, transition to Won normally with zero stock mutation.

### Stage Transition Matrix (`update_deal`)

| Transition | Condition | Behaviour |
|---|---|---|
| `open -> won` | `auto_reserve_on_win=True` & complete tracked allocation | Reserves stock inside the **same DB transaction** via `inventory_service.create_reservation(..., source_module="crm", commit=False)`. Writes `CRMInteraction` note + inventory audit event. |
| `open -> won` | Missing allocation fields or `auto_reserve_on_win=False` | Transitions to `won` with no reservation side effect. |
| `open -> won` | Insufficient available stock | Raises `409 ConflictError`; transaction rolls back **both** the stage transition and inventory ledger so neither deal nor stock is corrupted. |
| `any -> lost` | Active `crm_deal` reservation exists | Auto-releases reservation (`fulfill=False`, `source_module="crm"`, `commit=False`) in the same DB transaction and records a `CRMInteraction` note. |
| `won -> open` | No linked delivery project & active reservation exists | Auto-releases active reservation in the same DB transaction (won deals with a linked delivery project remain blocked from leaving Won with `409`). |
| Allocation edit while `active` | Changing `product_id`, `warehouse_id`, or `product_quantity` | Blocked with `409 ConflictError` until the active reservation is explicitly released (prevents silent drift). |

### Manual Endpoints

- `POST /api/v1/organizations/{org_id}/crm/deals/{deal_id}/reserve-stock` — Requires `crm.write` (tightened from `crm.read` in Prompt 11), `inventory.write`, and enabled `crm`/`inventory`/`warehouse` modules. Rejects lost deals (`409`) and incomplete allocations (`422`).
- `POST /api/v1/organizations/{org_id}/crm/deals/{deal_id}/release-stock` — Requires `crm.write` and `inventory.write`. Rejects when no `active` reservation exists (`409`).

---

## 3. Concurrency, Locking & Idempotency

- **Row-level locking:** `update_deal`, `reserve_deal_stock`, and `release_deal_stock` acquire `SELECT ... FROM crm_deals ... FOR UPDATE` (`.with_for_update()`) before inspecting or mutating reservation state.
- **Inventory stock locking:** `inventory_service.create_reservation` and `release_reservation` lock the corresponding stock ledger rows and validate `available >= quantity`.
- **Idempotency key:** `crm-deal-res:{deal.id.hex}:{cycle + 1}`, where `cycle` is the count of prior `crm_deal` reservation rows for that deal. Repeated requests while an `active` or `fulfilled` reservation already exists return the existing reservation instead of creating duplicates; re-reserving after a release cleanly increments `cycle`.
- **Same-transaction atomicity:** Both automatic reservation and auto-release execute with `commit=False` inside the deal update transaction, ensuring full rollback on insufficient stock or authorization failure.
- **Concurrency test proof:** `test_v2_1_bi_department_breakdown_concurrency_and_returns_cap` executes concurrent `asyncio.gather` auto-reserve transitions against constrained stock on PostgreSQL 16 and verifies deterministic `[200, 409]` serialization with zero overselling or duplicate reservations.

---

## 4. Audit & UI Visibility

- Every reservation and release creates both an inventory ledger audit record (`source_module="crm"`) and a `CRMInteraction` timeline note on the deal.
- `/app/crm/deals/[dealId]` exposes the linked product, warehouse, quantity, `auto_reserve_on_win` checkbox in Edit Deal, current reservation status badge, and Reserve/Release buttons strictly gated by module enablement and permissions.
