# NBOS V2 — Warehouse Management Validation Report

**Module Code:** `warehouse`  
**Dependency:** `inventory`  
**Migration:** `0016_v2_inventory_warehouse`  
**Status:** Implemented & verified on PostgreSQL 16 + `pgvector`

## 1. Capabilities Implemented
- Multi-warehouse sites (`warehouses` with unique `(organization_id, code)` and default site flag).
- Storage hierarchy: `warehouse_zones` (`ambient`, `cold`, `picking`, `staging`, `quarantine`) and `warehouse_locations` (aisle, rack, bin label).
- Per-site stock balances (`warehouse_stock_levels`): `on_hand_qty`, `reserved_qty`, `damaged_qty`, `in_transit_qty`, `available_qty`, and site `avg_unit_cost`.
- Strict inter-warehouse transfer lifecycle: `requested` -> `approved` -> `dispatched` -> `received` -> `completed`.
  - Invalid stage skipping (e.g., `requested -> dispatched`) rejected with HTTP `409`.
  - **No double counting in transit:** on `dispatch`, `source.on_hand_qty` decrements immediately while `destination.in_transit_qty` increments (leaving `destination.on_hand_qty` and global stock untouched).
  - Receipt confirmation tracks `received_qty`, `damaged_qty`, and `discrepancy_qty` with shrinkage adjustment when short.
  - Uses compact `uuid.hex` idempotency keys (`trf-out`, `trf-tr`, `trf-in`) inside `VARCHAR(120)`.

## 2. Explicit Scope Boundaries
- No barcode scanning hardware or camera integration is claimed; warehouse operations run via audited web workflows.

## 3. Verified Test Evidence
- `test_v2_end_to_end_workflows_rbac_and_tenant_isolation` (PG16) confirmed `WH-A` `20 -> 12 on_hand`, `WH-B` `0 on_hand / 8 in_transit`, invalid skip `409`, receive `8`, and complete transition.
