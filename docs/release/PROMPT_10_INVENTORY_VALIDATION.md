# NBOS V2 — Inventory Management Validation Report

**Module Code:** `inventory`  
**Dependency:** `erp_core` (extends `ERPProduct` and `ERPInventoryMovement` — zero duplicate SKU or ledger tables)  
**Migration:** `0016_v2_inventory_warehouse`  
**Status:** Implemented & verified on PostgreSQL 16 + `pgvector`

## 1. Capabilities Implemented
- Product stock policy extensions: `min_stock_level`, `max_stock_level`, `reorder_point`, `reorder_quantity`, `valuation_method` (`weighted_avg` | `standard_cost`), `allow_negative_stock` (default `False`, changing requires `inventory.override_negative`).
- Traceable canonical stock movement ledger (`erp_inventory_movements`) extended with `warehouse_id`, `location_id`, `stock_bucket`, `balance_after`, `unit_cost`, `source_module`, and `idempotency_key` (`VARCHAR(120)` — widened after live PG16 caught 81-char UUID key truncation!).
- Full movement lifecycle: `opening_stock`, `purchase_receipt`, `sales_deduction`, `warehouse_transfer`, `manual_adjustment`, `reservation`, `reservation_release`, `return`, `damaged`.
- Reservations (`inventory_reservations`) with `create`, `release`, and `fulfill` operations tracking `available = on_hand - reserved - damaged`.
- Physical stock reconciliations (`inventory_reconciliations`) capturing system vs counted vs variance and posting idempotent adjustments.
- Weighted-average unit cost recalculated safely on inbound receipts; product costs remain gated by `erp_core.write` or `finance.read`.

## 2. Concurrency & Integrity Evidence
- Negative stock blocked (`409 Conflict`) unless explicitly configured and authorized with `inventory.override_negative`.
- `test_v2_concurrent_stock_deduction_prevents_oversell` (live PG16 `.with_for_update()`): two simultaneous deductions of `7` units against `10` available units produced exact HTTP statuses `[201, 409]` with zero oversell.
- Duplicate `idempotency_key` returns existing movement idempotently without double-adjusting stock.
