# NBOS V1 Financial Calculation & Precision Rules

All authoritative financial, tax, discount, ERP order total, and accounts receivable calculations are executed exclusively server-side in Python using `decimal.Decimal` (`nbos.services._helpers.money` and `qty`) and persisted in PostgreSQL/SQLAlchemy `Numeric(14, 2)` and `Numeric(14, 3)` columns.

---

## 1. Precision & Rounding Standard

- **Monetary amounts (`money` helper):** `value.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)` (2 decimal places).
- **Quantities (`qty` helper):** `value.quantize(Decimal("0.001"), rounding=ROUND_HALF_UP)` (3 decimal places).
- **Tax rates (`tax_rate_percent`):** Bounded `[0.00, 100.00]` (`Numeric(5, 2)`).
- **Non-negative enforcement:** Line item `unit_price >= 0.00`, `quantity > 0.000`, `discount_amount >= 0.00`, payment `amount > 0.00`.

---

## 2. Invoice Calculation Formula (`_compute_invoice_lines`)

For each line item $i \in \{1 \dots n\}$:

1. $q_i = \text{qty}(\text{quantity}_i)$
2. $p_i = \text{money}(\text{unit\_price}_i)$
3. $\text{line\_subtotal}_i = \text{money}(q_i \times p_i)$
4. $\text{line\_tax}_i = \text{money}(\text{line\_subtotal}_i \times \frac{\text{tax\_rate\_percent}_i}{100})$
5. $\text{line\_total}_i = \text{money}(\text{line\_subtotal}_i + \text{line\_tax}_i)$

Invoice aggregates:

6. $\text{subtotal\_amount} = \text{money}(\sum_i \text{line\_subtotal}_i)$
7. $\text{tax\_amount} = \text{money}(\sum_i \text{line\_tax}_i)$
8. $\text{gross} = \text{money}(\text{subtotal\_amount} + \text{tax\_amount})$
9. **Discount cap check:** If $\text{money}(\text{discount\_amount}) > \text{gross}$, raise `ValidationError` (`422`).
10. $\text{total\_amount} = \text{money}(\text{gross} - \text{discount})$

Initial balances:
- On creation: `amount_paid = Decimal("0.00")`, `balance_due = total_amount`.

---

## 3. Payment Application & Overpayment Prevention

When recording a payment $P$ on invoice $I$:

1. Reject if $I.\text{status} \in \{\text{"draft"}, \text{"void"}, \text{"paid"}\}$ (`422` / `409`).
2. Compute $A = \text{money}(P.\text{amount})$. Reject if $A \le 0.00$.
3. **Duplicate / Replay Guard:** Check `idempotency_key` scoped to `(organization_id, invoice_id, idempotency_key)`. Replays return the existing `FinancePayment` cleanly without double-crediting.
4. **Overpayment Guard:** If $A > I.\text{balance\_due}$, reject with `ValidationError`.
5. Update atomically:
   - $I.\text{amount\_paid} = \text{money}(I.\text{amount\_paid} + A)$
   - $I.\text{balance\_due} = \text{money}(I.\text{total\_amount} - I.\text{amount\_paid})$
   - If $I.\text{balance\_due} == \text{Decimal("0.00")}$, set $I.\text{status} = \text{"paid"}$; else $I.\text{"partially\_paid"}$.
6. Insert matching cash-basis `FinanceTransaction(kind="income", amount=A, invoice_id=I.id)`.

---

## 4. ERP Totals & Cost Visibility

- **Sales Total:** `ERPSaleRecord.total_amount = money(qty(quantity) * money(unit_price))`.
- **Purchases Total:** `ERPPurchaseRecord.total_amount = money(qty(quantity) * money(unit_cost))`.
- **CRM Conversion Rate:** $(\text{converted\_leads} / \text{total\_leads}) \times 100$ quantized to `0.01` when $\text{total\_leads} > 0$, else `0.00`.
- **Client UI Estimators:** UI draft previews (`estimateInvoicePreview`) and pipeline column sums (`sumDecimalStrings`) use scaled `BigInt` integer arithmetic so JavaScript IEEE-754 floats are avoided on screen; server values always win upon save.
