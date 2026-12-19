"use client";

import { useState, type FormEvent } from "react";
import { Plus, Trash2 } from "lucide-react";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import type {
  ERPCustomerRead,
  ERPProductRead,
  FinanceCategoryRead,
  FinanceInvoiceDetailRead,
  FinanceInvoiceRead,
} from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  FormField,
  Input,
  Select,
  Textarea,
  ValidationMessage,
} from "@/components/ui/form-field";
import { useToast } from "@/components/ui/toast";
import { formatMoney } from "@/components/modules/module-shared";
import { formatLocalDateKey } from "@/components/dashboard/dashboard-utils";

interface DraftLineItem {
  product_id: string;
  description: string;
  quantity: string;
  unit_price: string;
  tax_rate_percent: string;
}

function estimateInvoicePreview(
  items: readonly DraftLineItem[],
  discountStr: string
): { subtotal: string; tax: string; total: string } {
  // Pure integer-basis arithmetic in 1/10000th cents for UI preview only;
  // backend recalculates and enforces authoritative Decimal totals.
  let subScaled = BigInt(0);
  let taxScaled = BigInt(0);

  const parseScaled = (val: string, decimals: number): bigint => {
    const clean = (val || "0").trim();
    const [intP = "0", fracP = ""] = clean.split(".");
    const i = intP.replace(/[^0-9]/g, "") || "0";
    const f = fracP
      .replace(/[^0-9]/g, "")
      .padEnd(decimals, "0")
      .slice(0, decimals);
    return BigInt(i) * BigInt(10 ** decimals) + BigInt(f || "0");
  };

  for (const item of items) {
    const qty = parseScaled(item.quantity, 3); // 10^3
    const price = parseScaled(item.unit_price, 2); // 10^2
    const taxRate = parseScaled(item.tax_rate_percent, 2); // 10^2 (percent)
    // lineSub in cents = (qty * price) / 1000 rounded half-up
    const rawSub = qty * price;
    const lineSubCents = (rawSub + BigInt(500)) / BigInt(1000);
    // lineTax in cents = (lineSubCents * taxRate) / 10000
    const rawTax = lineSubCents * taxRate;
    const lineTaxCents = (rawTax + BigInt(5000)) / BigInt(10000);
    subScaled += lineSubCents;
    taxScaled += lineTaxCents;
  }

  const discCents = parseScaled(discountStr, 2);
  const netCents =
    subScaled + taxScaled > discCents ? subScaled + taxScaled - discCents : BigInt(0);

  const fmtCents = (cents: bigint) => {
    const intPart = (cents / BigInt(100)).toString();
    const fracPart = (cents % BigInt(100)).toString().padStart(2, "0");
    return `${intPart}.${fracPart}`;
  };

  return {
    subtotal: fmtCents(subScaled),
    tax: fmtCents(taxScaled),
    total: fmtCents(netCents),
  };
}

export function InvoiceBuilderDialog({
  open,
  orgId,
  customers,
  products,
  defaultCurrency,
  initialCustomerId = "",
  existingDraft = null,
  onClose,
  onSaved,
}: {
  open: boolean;
  orgId: string;
  customers: readonly ERPCustomerRead[];
  products: readonly ERPProductRead[];
  defaultCurrency: string;
  initialCustomerId?: string;
  existingDraft?: FinanceInvoiceDetailRead | null;
  onClose: () => void;
  onSaved: (invoice: FinanceInvoiceRead) => void;
}) {
  const toast = useToast();
  const isEditing = Boolean(existingDraft);

  const [customerId, setCustomerId] = useState(
    existingDraft?.customer_id ?? initialCustomerId ?? ""
  );
  const [issueDate, setIssueDate] = useState(
    () => existingDraft?.issue_date ?? formatLocalDateKey(new Date())
  );
  const [dueDate, setDueDate] = useState(
    () =>
      existingDraft?.due_date ??
      formatLocalDateKey(new Date(Date.now() + 30 * 86400_000))
  );
  const [paymentTerms, setPaymentTerms] = useState(
    existingDraft?.payment_terms ?? "Net 30"
  );
  const [discountAmount, setDiscountAmount] = useState(
    existingDraft?.discount_amount ?? "0.00"
  );
  const [notes, setNotes] = useState(existingDraft?.notes ?? "");
  const [items, setItems] = useState<DraftLineItem[]>(
    existingDraft?.items.length
      ? existingDraft.items.map((it) => ({
          product_id: it.product_id ?? "",
          description: it.description,
          quantity: it.quantity,
          unit_price: it.unit_price,
          tax_rate_percent: it.tax_rate_percent,
        }))
      : [
          {
            product_id: "",
            description: "",
            quantity: "1",
            unit_price: "0.00",
            tax_rate_percent: "0.00",
          },
        ]
  );
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const preview = estimateInvoicePreview(items, discountAmount);

  const addLine = () => {
    setItems((prev) => [
      ...prev,
      {
        product_id: "",
        description: "",
        quantity: "1",
        unit_price: "0.00",
        tax_rate_percent: "0.00",
      },
    ]);
  };

  const removeLine = (index: number) => {
    setItems((prev) =>
      prev.length <= 1 ? prev : prev.filter((_, idx) => idx !== index)
    );
  };

  const updateLine = (
    index: number,
    patch: Partial<DraftLineItem>
  ) => {
    setItems((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row))
    );
  };

  const applyCatalogProduct = (index: number, productId: string) => {
    const prod = products.find((p) => p.id === productId);
    if (!prod) {
      updateLine(index, { product_id: "" });
      return;
    }
    updateLine(index, {
      product_id: prod.id,
      description: prod.name,
      unit_price: prod.unit_price,
    });
  };

  const submitInvoice = async (targetStatus: "draft" | "issued") => {
    setError(null);
    const selectedCustomer =
      customerId || initialCustomerId || existingDraft?.customer_id || "";
    if (!selectedCustomer) {
      setError("Please select a canonical customer.");
      return;
    }
    if (dueDate < issueDate) {
      setError("Due date must be on or after the issue date.");
      return;
    }
    const cleanItems = items.map((it) => ({
      product_id: it.product_id || null,
      description: it.description.trim(),
      quantity: it.quantity.trim() || "1",
      unit_price: it.unit_price.trim() || "0.00",
      tax_rate_percent: it.tax_rate_percent.trim() || "0.00",
    }));
    if (cleanItems.some((it) => it.description.length < 2)) {
      setError("Every invoice line item requires a description.");
      return;
    }

    setSubmitting(true);
    try {
      let saved: FinanceInvoiceRead;
      if (existingDraft) {
        saved = await apiFetch<FinanceInvoiceRead>(
          `/api/v1/organizations/${orgId}/finance/invoices/${existingDraft.id}`,
          {
            method: "PATCH",
            body: JSON.stringify({
              customer_id: selectedCustomer,
              issue_date: issueDate,
              due_date: dueDate,
              payment_terms: paymentTerms.trim() || "Net 30",
              discount_amount: discountAmount.trim() || "0.00",
              notes: notes.trim(),
              items: cleanItems,
            }),
          }
        );
        toast.success("Draft updated", saved.invoice_number);
      } else {
        saved = await apiFetch<FinanceInvoiceRead>(
          `/api/v1/organizations/${orgId}/finance/invoices`,
          {
            method: "POST",
            body: JSON.stringify({
              customer_id: selectedCustomer,
              issue_date: issueDate,
              due_date: dueDate,
              currency: defaultCurrency || "USD",
              payment_terms: paymentTerms.trim() || "Net 30",
              discount_amount: discountAmount.trim() || "0.00",
              status: targetStatus,
              notes: notes.trim(),
              items: cleanItems,
            }),
          }
        );
        toast.success(
          targetStatus === "draft" ? "Draft invoice saved" : "Invoice issued",
          saved.invoice_number
        );
      }
      onSaved(saved);
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Could not save invoice."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitInvoice(isEditing ? "draft" : "issued");
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={
        isEditing
          ? `Edit Draft ${existingDraft?.invoice_number}`
          : "Create Customer Invoice"
      }
      description="Line subtotals, tax, discounts, and balances are computed authoritatively on the server."
    >
      <form onSubmit={handleFormSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Customer" htmlFor="inv-cust" required>
            <Select
              id="inv-cust"
              value={customerId || initialCustomerId}
              onChange={(e) => setCustomerId(e.target.value)}
              required
            >
              <option value="">Select canonical customer...</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.customer_code})
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Payment terms" htmlFor="inv-terms">
            <Select
              id="inv-terms"
              value={paymentTerms}
              onChange={(e) => setPaymentTerms(e.target.value)}
            >
              <option value="Due on Receipt">Due on Receipt</option>
              <option value="Net 7">Net 7</option>
              <option value="Net 15">Net 15</option>
              <option value="Net 30">Net 30</option>
              <option value="Net 60">Net 60</option>
            </Select>
          </FormField>
          <FormField label="Issue date" htmlFor="inv-issue" required>
            <Input
              id="inv-issue"
              type="date"
              value={issueDate}
              onChange={(e) => setIssueDate(e.target.value)}
              required
            />
          </FormField>
          <FormField label="Due date" htmlFor="inv-due" required>
            <Input
              id="inv-due"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              required
            />
          </FormField>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-[var(--nbos-ink-secondary)]">
              Line Items
            </p>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={addLine}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add line item
            </Button>
          </div>

          {items.map((item, idx) => (
            <div
              key={idx}
              className="grid gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] p-3 sm:grid-cols-12"
            >
              {products.length > 0 && (
                <div className="sm:col-span-12">
                  <Select
                    aria-label={`Select catalog item for line ${idx + 1}`}
                    value={item.product_id}
                    onChange={(e) => applyCatalogProduct(idx, e.target.value)}
                    className="h-8 text-xs"
                  >
                    <option value="">Custom line item (or pick catalog item)</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.sku}) — {formatMoney(p.unit_price, p.currency)}
                      </option>
                    ))}
                  </Select>
                </div>
              )}
              <div className="sm:col-span-5">
                <Input
                  aria-label={`Line ${idx + 1} description`}
                  placeholder="Description"
                  value={item.description}
                  onChange={(e) =>
                    updateLine(idx, { description: e.target.value })
                  }
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <Input
                  aria-label={`Line ${idx + 1} quantity`}
                  placeholder="Qty"
                  value={item.quantity}
                  onChange={(e) =>
                    updateLine(idx, { quantity: e.target.value })
                  }
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <Input
                  aria-label={`Line ${idx + 1} unit price`}
                  placeholder="Price"
                  value={item.unit_price}
                  onChange={(e) =>
                    updateLine(idx, { unit_price: e.target.value })
                  }
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <Input
                  aria-label={`Line ${idx + 1} tax rate percent`}
                  placeholder="Tax %"
                  value={item.tax_rate_percent}
                  onChange={(e) =>
                    updateLine(idx, { tax_rate_percent: e.target.value })
                  }
                />
              </div>
              <div className="flex items-center justify-end sm:col-span-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  aria-label={`Remove line ${idx + 1}`}
                  disabled={items.length <= 1}
                  onClick={() => removeLine(idx)}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <FormField
            label={`Invoice discount (${defaultCurrency || "USD"})`}
            htmlFor="inv-disc"
          >
            <Input
              id="inv-disc"
              value={discountAmount}
              onChange={(e) => setDiscountAmount(e.target.value)}
            />
          </FormField>
          <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] p-3 text-xs">
            <div className="flex justify-between">
              <span className="text-[var(--nbos-ink-muted)]">Est. Subtotal</span>
              <span className="nbos-mono font-medium">
                {formatMoney(preview.subtotal, defaultCurrency)}
              </span>
            </div>
            <div className="mt-1 flex justify-between">
              <span className="text-[var(--nbos-ink-muted)]">Est. Tax</span>
              <span className="nbos-mono font-medium">
                {formatMoney(preview.tax, defaultCurrency)}
              </span>
            </div>
            <div className="mt-1.5 flex justify-between border-t border-[var(--nbos-border-subtle)] pt-1.5 font-bold text-[var(--nbos-ink-primary)]">
              <span>Estimated Total</span>
              <span className="nbos-mono">
                {formatMoney(preview.total, defaultCurrency)}
              </span>
            </div>
          </div>
        </div>

        <FormField label="Invoice notes" htmlFor="inv-notes">
          <Textarea
            id="inv-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Remittance instructions, PO number..."
          />
        </FormField>

        <ValidationMessage message={error ?? undefined} />
        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          {!isEditing && (
            <Button
              type="button"
              variant="secondary"
              loading={submitting}
              onClick={() => void submitInvoice("draft")}
            >
              Save as draft
            </Button>
          )}
          <Button type="submit" loading={submitting}>
            {isEditing ? "Save draft changes" : "Issue invoice"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function CreateTransactionDialog({
  open,
  orgId,
  categories,
  customers,
  defaultCurrency,
  onClose,
  onCreated,
}: {
  open: boolean;
  orgId: string;
  categories: readonly FinanceCategoryRead[];
  customers: readonly ERPCustomerRead[];
  defaultCurrency: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const toast = useToast();
  const [kind, setKind] = useState<"income" | "expense">("expense");
  const [categoryId, setCategoryId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [amount, setAmount] = useState("0.00");
  const [txDate, setTxDate] = useState(formatLocalDateKey(new Date()));
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const filteredCategories = categories.filter((c) => c.kind === kind);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/finance/transactions`, {
        method: "POST",
        body: JSON.stringify({
          kind,
          category_id: categoryId || null,
          customer_id: customerId || null,
          amount: amount.trim(),
          currency: defaultCurrency || "USD",
          transaction_date: txDate,
          description: description.trim(),
        }),
      });
      setAmount("0.00");
      setDescription("");
      toast.success("Transaction recorded", `Added ${kind} ledger entry.`);
      onCreated();
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Could not record transaction."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title="Record Ledger Transaction">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Entry type" htmlFor="tx-kind">
            <Select
              id="tx-kind"
              value={kind}
              onChange={(e) => {
                setKind(e.target.value as "income" | "expense");
                setCategoryId("");
              }}
            >
              <option value="expense">Expense</option>
              <option value="income">Income</option>
            </Select>
          </FormField>
          <FormField label="Amount" htmlFor="tx-amount" required>
            <Input
              id="tx-amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </FormField>
          <FormField label="Date" htmlFor="tx-date" required>
            <Input
              id="tx-date"
              type="date"
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
              required
            />
          </FormField>
          <FormField label="Category" htmlFor="tx-cat">
            <Select
              id="tx-cat"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">Uncategorized</option>
              {filteredCategories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        {customers.length > 0 && kind === "income" && (
          <FormField label="Associated customer (optional)" htmlFor="tx-cust">
            <Select
              id="tx-cust"
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
            >
              <option value="">None</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.customer_code})
                </option>
              ))}
            </Select>
          </FormField>
        )}

        <FormField label="Description" htmlFor="tx-desc" required>
          <Input
            id="tx-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Cloud hosting infrastructure, office lease..."
            required
          />
        </FormField>
        <ValidationMessage message={error ?? undefined} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            Save entry
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
