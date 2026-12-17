"use client";

import { useState, type FormEvent } from "react";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import type {
  ERPCustomerRead,
  ERPProductRead,
  ERPVendorRead,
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

export function CreateProductDialog({
  open,
  orgId,
  defaultCurrency,
  canViewCost,
  onClose,
  onCreated,
}: {
  open: boolean;
  orgId: string;
  defaultCurrency: string;
  canViewCost: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const toast = useToast();
  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [itemType, setItemType] = useState("product");
  const [category, setCategory] = useState("General");
  const [unit, setUnit] = useState("unit");
  const [unitPrice, setUnitPrice] = useState("0.00");
  const [costPrice, setCostPrice] = useState("");
  const [trackInventory, setTrackInventory] = useState(true);
  const [stockQty, setStockQty] = useState("0");
  const [description, setDescription] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (sku.trim().length < 2 || name.trim().length < 2) {
      setError("SKU and product/service name are required.");
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/erp/products`, {
        method: "POST",
        body: JSON.stringify({
          sku: sku.trim(),
          name: name.trim(),
          item_type: itemType,
          category: category.trim() || "General",
          unit: unit.trim() || "unit",
          description: description.trim(),
          unit_price: unitPrice.trim() || "0.00",
          cost_price: canViewCost && costPrice.trim() ? costPrice.trim() : null,
          currency: defaultCurrency || "USD",
          track_inventory: itemType === "service" ? false : trackInventory,
          stock_quantity:
            itemType === "service" || !trackInventory
              ? "0.000"
              : stockQty.trim() || "0",
        }),
      });
      setSku("");
      setName("");
      setCostPrice("");
      setDescription("");
      toast.success("Catalog item created", `${name.trim()} (${sku.trim()})`);
      onCreated();
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Could not create item."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} size="lg" title="New Product / Service">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="SKU / Code" htmlFor="erp-p-sku" required>
            <Input
              id="erp-p-sku"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder="SKU-1001"
              required
            />
          </FormField>
          <FormField label="Name" htmlFor="erp-p-name" required>
            <Input
              id="erp-p-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Industrial Control Valve"
              required
            />
          </FormField>
          <FormField label="Item type" htmlFor="erp-p-type">
            <Select
              id="erp-p-type"
              value={itemType}
              onChange={(e) => {
                const next = e.target.value;
                setItemType(next);
                if (next === "service") {
                  setTrackInventory(false);
                  setUnit("hour");
                } else {
                  setUnit("unit");
                }
              }}
            >
              <option value="product">Physical Product</option>
              <option value="service">Service</option>
            </Select>
          </FormField>
          <FormField label="Category" htmlFor="erp-p-cat">
            <Input
              id="erp-p-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
          </FormField>
          <FormField label="Unit of measure" htmlFor="erp-p-unit">
            <Input
              id="erp-p-unit"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="unit, hour, kg, seat"
            />
          </FormField>
          <FormField
            label={`Selling price (${defaultCurrency || "USD"})`}
            htmlFor="erp-p-price"
            required
          >
            <Input
              id="erp-p-price"
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              required
            />
          </FormField>
          {canViewCost && (
            <FormField
              label={`Cost price (${defaultCurrency || "USD"}, optional)`}
              htmlFor="erp-p-cost"
            >
              <Input
                id="erp-p-cost"
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                placeholder="0.00"
              />
            </FormField>
          )}
          {itemType === "product" && trackInventory && (
            <FormField label="Opening stock quantity" htmlFor="erp-p-stock">
              <Input
                id="erp-p-stock"
                value={stockQty}
                onChange={(e) => setStockQty(e.target.value)}
              />
            </FormField>
          )}
        </div>

        {itemType === "product" && (
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--nbos-ink-primary)]">
            <input
              type="checkbox"
              checked={trackInventory}
              onChange={(e) => setTrackInventory(e.target.checked)}
            />
            Track stock quantity and movements (adjustments, sales deductions, purchase restocks)
          </label>
        )}

        <FormField label="Description" htmlFor="erp-p-desc">
          <Textarea
            id="erp-p-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </FormField>
        <ValidationMessage message={error ?? undefined} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            Create catalog item
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function CreateCustomerDialog({
  open,
  orgId,
  onClose,
  onCreated,
}: {
  open: boolean;
  orgId: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [billingAddress, setBillingAddress] = useState("");
  const [taxId, setTaxId] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError("Customer name is required.");
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/erp/customers`, {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          company_name: companyName.trim(),
          billing_address: billingAddress.trim(),
          tax_id: taxId.trim(),
          notes: notes.trim(),
        }),
      });
      setName("");
      setEmail("");
      setPhone("");
      setCompanyName("");
      setBillingAddress("");
      setTaxId("");
      setNotes("");
      toast.success("Customer created", "Canonical customer identity added.");
      onCreated();
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Could not create customer."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} size="lg" title="New Canonical Customer">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Customer name" htmlFor="erp-c-name" required>
            <Input
              id="erp-c-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </FormField>
          <FormField label="Legal / Company name" htmlFor="erp-c-comp">
            <Input
              id="erp-c-comp"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
            />
          </FormField>
          <FormField label="Billing email" htmlFor="erp-c-email">
            <Input
              id="erp-c-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </FormField>
          <FormField label="Phone" htmlFor="erp-c-phone">
            <Input
              id="erp-c-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </FormField>
          <FormField label="Tax / VAT ID" htmlFor="erp-c-tax">
            <Input
              id="erp-c-tax"
              value={taxId}
              onChange={(e) => setTaxId(e.target.value)}
            />
          </FormField>
          <FormField label="Billing address" htmlFor="erp-c-addr">
            <Input
              id="erp-c-addr"
              value={billingAddress}
              onChange={(e) => setBillingAddress(e.target.value)}
            />
          </FormField>
        </div>
        <FormField label="Notes" htmlFor="erp-c-notes">
          <Textarea
            id="erp-c-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </FormField>
        <ValidationMessage message={error ?? undefined} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            Create customer
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function VendorFormDialog({
  open,
  orgId,
  vendor,
  onClose,
  onSaved,
}: {
  open: boolean;
  orgId: string;
  vendor?: ERPVendorRead | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(vendor?.name ?? "");
  const [email, setEmail] = useState(vendor?.email ?? "");
  const [phone, setPhone] = useState(vendor?.phone ?? "");
  const [category, setCategory] = useState(vendor?.category ?? "Supplier");
  const [paymentTerms, setPaymentTerms] = useState(
    vendor?.payment_terms ?? "Net 30"
  );
  const [status, setStatus] = useState(vendor?.status ?? "active");
  const [notes, setNotes] = useState(vendor?.notes ?? "");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (vendor) {
        await apiFetch(
          `/api/v1/organizations/${orgId}/erp/vendors/${vendor.id}`,
          {
            method: "PATCH",
            body: JSON.stringify({
              name: name.trim(),
              email: email.trim(),
              phone: phone.trim(),
              category: category.trim(),
              payment_terms: paymentTerms.trim(),
              status,
              notes: notes.trim(),
            }),
          }
        );
        toast.success("Vendor updated", name.trim());
      } else {
        await apiFetch(`/api/v1/organizations/${orgId}/erp/vendors`, {
          method: "POST",
          body: JSON.stringify({
            name: name.trim(),
            email: email.trim(),
            phone: phone.trim(),
            category: category.trim() || "Supplier",
            payment_terms: paymentTerms.trim() || "Net 30",
            notes: notes.trim(),
          }),
        });
        toast.success("Vendor created", name.trim());
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Could not save vendor."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={vendor ? `Edit Vendor · ${vendor.vendor_code}` : "New Vendor"}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Vendor name" htmlFor="erp-v-name" required>
            <Input
              id="erp-v-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </FormField>
          <FormField label="Category" htmlFor="erp-v-cat">
            <Input
              id="erp-v-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            />
          </FormField>
          <FormField label="Email" htmlFor="erp-v-email">
            <Input
              id="erp-v-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </FormField>
          <FormField label="Phone" htmlFor="erp-v-phone">
            <Input
              id="erp-v-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </FormField>
          <FormField label="Payment terms" htmlFor="erp-v-terms">
            <Input
              id="erp-v-terms"
              value={paymentTerms}
              onChange={(e) => setPaymentTerms(e.target.value)}
            />
          </FormField>
          {vendor && (
            <FormField label="Status" htmlFor="erp-v-status">
              <Select
                id="erp-v-status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </Select>
            </FormField>
          )}
        </div>
        <FormField label="Notes" htmlFor="erp-v-notes">
          <Textarea
            id="erp-v-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </FormField>
        <ValidationMessage message={error ?? undefined} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            {vendor ? "Save vendor" : "Create vendor"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function CreateSaleDialog({
  open,
  orgId,
  customers,
  products,
  defaultCustomerId = "",
  onClose,
  onCreated,
}: {
  open: boolean;
  orgId: string;
  customers: readonly ERPCustomerRead[];
  products: readonly ERPProductRead[];
  defaultCustomerId?: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const toast = useToast();
  const [customerId, setCustomerId] = useState(
    defaultCustomerId || customers[0]?.id || ""
  );
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unitPrice, setUnitPrice] = useState("0.00");
  const [saleDate, setSaleDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [status, setStatus] = useState("confirmed");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleProductChange = (nextId: string) => {
    setProductId(nextId);
    const chosen = products.find((p) => p.id === nextId);
    if (chosen) {
      setUnitPrice(chosen.unit_price);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const targetCustomer = customerId || defaultCustomerId || customers[0]?.id;
    if (!targetCustomer) {
      setError("Please select a customer.");
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/erp/sales`, {
        method: "POST",
        body: JSON.stringify({
          customer_id: targetCustomer,
          product_id: productId || null,
          quantity: quantity.trim() || "1",
          unit_price: unitPrice.trim() || "0.00",
          sale_date: saleDate,
          status,
          notes: notes.trim(),
        }),
      });
      setNotes("");
      toast.success("Sale recorded", "Operational sale created.");
      onCreated();
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Could not record sale."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title="Record Sale Order">
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormField label="Customer" htmlFor="erp-s-cust" required>
          <Select
            id="erp-s-cust"
            value={customerId || defaultCustomerId || customers[0]?.id || ""}
            onChange={(e) => setCustomerId(e.target.value)}
            required
          >
            <option value="">Select customer...</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.customer_code})
              </option>
            ))}
          </Select>
        </FormField>

        <FormField label="Catalog product/service (optional)" htmlFor="erp-s-prod">
          <Select
            id="erp-s-prod"
            value={productId}
            onChange={(e) => handleProductChange(e.target.value)}
          >
            <option value="">Custom service / manual item</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.sku})
              </option>
            ))}
          </Select>
        </FormField>

        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Quantity" htmlFor="erp-s-qty" required>
            <Input
              id="erp-s-qty"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              required
            />
          </FormField>
          <FormField label="Unit price" htmlFor="erp-s-price" required>
            <Input
              id="erp-s-price"
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              required
            />
          </FormField>
          <FormField label="Sale date" htmlFor="erp-s-date" required>
            <Input
              id="erp-s-date"
              type="date"
              value={saleDate}
              onChange={(e) => setSaleDate(e.target.value)}
              required
            />
          </FormField>
          <FormField label="Initial status" htmlFor="erp-s-status">
            <Select
              id="erp-s-status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="confirmed">Confirmed (deduct stock)</option>
              <option value="draft">Draft (no stock movement)</option>
            </Select>
          </FormField>
        </div>

        <FormField label="Notes" htmlFor="erp-s-notes">
          <Textarea
            id="erp-s-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </FormField>
        <ValidationMessage message={error ?? undefined} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            Record sale
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function CreatePurchaseDialog({
  open,
  orgId,
  vendors,
  products,
  onClose,
  onCreated,
}: {
  open: boolean;
  orgId: string;
  vendors: readonly ERPVendorRead[];
  products: readonly ERPProductRead[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const toast = useToast();
  const [vendorId, setVendorId] = useState(vendors[0]?.id ?? "");
  const [productId, setProductId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [unitCost, setUnitCost] = useState("0.00");
  const [purchaseDate, setPurchaseDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [status, setStatus] = useState("received");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const chosenVendor = vendorId || vendors[0]?.id;
    if (!chosenVendor) {
      setError("Please select a vendor.");
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/erp/purchases`, {
        method: "POST",
        body: JSON.stringify({
          vendor_id: chosenVendor,
          product_id: productId || null,
          quantity: quantity.trim() || "1",
          unit_cost: unitCost.trim() || "0.00",
          purchase_date: purchaseDate,
          status,
          notes: notes.trim(),
        }),
      });
      setNotes("");
      toast.success("Purchase recorded", "Supplier record saved.");
      onCreated();
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Could not record purchase."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title="Record Supplier Purchase">
      <form onSubmit={handleSubmit} className="space-y-4">
        <FormField label="Vendor" htmlFor="erp-pu-vend" required>
          <Select
            id="erp-pu-vend"
            value={vendorId || vendors[0]?.id || ""}
            onChange={(e) => setVendorId(e.target.value)}
            required
          >
            <option value="">Select vendor...</option>
            {vendors.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} ({v.vendor_code})
              </option>
            ))}
          </Select>
        </FormField>

        <FormField label="Catalog product (optional)" htmlFor="erp-pu-prod">
          <Select
            id="erp-pu-prod"
            value={productId}
            onChange={(e) => setProductId(e.target.value)}
          >
            <option value="">Non-stock procurement</option>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.sku})
              </option>
            ))}
          </Select>
        </FormField>

        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Quantity" htmlFor="erp-pu-qty" required>
            <Input
              id="erp-pu-qty"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              required
            />
          </FormField>
          <FormField label="Unit cost" htmlFor="erp-pu-cost" required>
            <Input
              id="erp-pu-cost"
              value={unitCost}
              onChange={(e) => setUnitCost(e.target.value)}
              required
            />
          </FormField>
          <FormField label="Purchase date" htmlFor="erp-pu-date" required>
            <Input
              id="erp-pu-date"
              type="date"
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
              required
            />
          </FormField>
          <FormField label="Initial status" htmlFor="erp-pu-status">
            <Select
              id="erp-pu-status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="received">Received (add stock)</option>
              <option value="draft">Draft (ordered, pending receipt)</option>
            </Select>
          </FormField>
        </div>

        <FormField label="Notes" htmlFor="erp-pu-notes">
          <Textarea
            id="erp-pu-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </FormField>
        <ValidationMessage message={error ?? undefined} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            Record purchase
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
