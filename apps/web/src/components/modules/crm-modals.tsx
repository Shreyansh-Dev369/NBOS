"use client";

import { useState, type FormEvent } from "react";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import type {
  CRMCompanyRead,
  CRMContactRead,
  CRMPipelineStageRead,
  ERPCustomerRead,
  MemberRead,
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

function isValidOptionalEmail(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function CreateLeadDialog({
  open,
  orgId,
  members,
  onClose,
  onCreated,
}: {
  open: boolean;
  orgId: string;
  members: readonly MemberRead[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const toast = useToast();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [source, setSource] = useState("inbound");
  const [status, setStatus] = useState("new");
  const [ownerUserId, setOwnerUserId] = useState("");
  const [nextFollowUpDate, setNextFollowUpDate] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (fullName.trim().length < 2) {
      setError("Lead full name must be at least 2 characters.");
      return;
    }
    if (!isValidOptionalEmail(email)) {
      setError("Please enter a valid work email address.");
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/crm/leads`, {
        method: "POST",
        body: JSON.stringify({
          full_name: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          company_name: companyName.trim(),
          job_title: jobTitle.trim(),
          source,
          status,
          owner_user_id: ownerUserId || null,
          next_follow_up_at: nextFollowUpDate
            ? `${nextFollowUpDate}T17:00:00Z`
            : null,
          notes: notes.trim(),
        }),
      });
      setFullName("");
      setEmail("");
      setPhone("");
      setCompanyName("");
      setJobTitle("");
      setNotes("");
      setNextFollowUpDate("");
      toast.success("Lead created", "Added to CRM pipeline.");
      onCreated();
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Could not create lead."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New Lead"
      description="Capture a prospective buyer into your CRM intake queue."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Full name" htmlFor="l-name" required>
            <Input
              id="l-name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Elena Rostova"
              required
            />
          </FormField>
          <FormField label="Work email" htmlFor="l-email">
            <Input
              id="l-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="elena@client.io"
            />
          </FormField>
          <FormField label="Company name" htmlFor="l-comp">
            <Input
              id="l-comp"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Vance Manufacturing"
            />
          </FormField>
          <FormField label="Job title" htmlFor="l-title">
            <Input
              id="l-title"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="VP Operations"
            />
          </FormField>
          <FormField label="Phone" htmlFor="l-phone">
            <Input
              id="l-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+1 555 0140"
            />
          </FormField>
          <FormField label="Source" htmlFor="l-source">
            <Select
              id="l-source"
              value={source}
              onChange={(e) => setSource(e.target.value)}
            >
              <option value="inbound">Inbound</option>
              <option value="website">Website</option>
              <option value="referral">Referral</option>
              <option value="outbound">Outbound</option>
              <option value="partner">Partner</option>
              <option value="event">Event</option>
              <option value="other">Other</option>
            </Select>
          </FormField>
          <FormField label="Initial status" htmlFor="l-status">
            <Select
              id="l-status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="new">New</option>
              <option value="contacted">Contacted</option>
              <option value="qualified">Qualified</option>
            </Select>
          </FormField>
          <FormField label="Next follow-up" htmlFor="l-followup">
            <Input
              id="l-followup"
              type="date"
              value={nextFollowUpDate}
              onChange={(e) => setNextFollowUpDate(e.target.value)}
            />
          </FormField>
        </div>

        {members.length > 0 && (
          <FormField label="Assign owner" htmlFor="l-owner">
            <Select
              id="l-owner"
              value={ownerUserId}
              onChange={(e) => setOwnerUserId(e.target.value)}
            >
              <option value="">Default (current user)</option>
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.full_name} ({m.role_name})
                </option>
              ))}
            </Select>
          </FormField>
        )}

        <FormField label="Notes" htmlFor="l-notes">
          <Textarea
            id="l-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Discovery context, requirements..."
          />
        </FormField>

        <ValidationMessage message={error ?? undefined} />
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            Create record
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function CreateDealDialog({
  open,
  orgId,
  stages,
  companies,
  contacts,
  customers,
  members,
  defaultCurrency,
  onClose,
  onCreated,
}: {
  open: boolean;
  orgId: string;
  stages: readonly CRMPipelineStageRead[];
  companies: readonly CRMCompanyRead[];
  contacts: readonly CRMContactRead[];
  customers: readonly ERPCustomerRead[];
  members: readonly MemberRead[];
  defaultCurrency: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [valueAmount, setValueAmount] = useState("0.00");
  const [stageId, setStageId] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [contactId, setContactId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [ownerUserId, setOwnerUserId] = useState("");
  const [probability, setProbability] = useState("");
  const [expectedCloseDate, setExpectedCloseDate] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (title.trim().length < 2) {
      setError("Deal title must be at least 2 characters.");
      return;
    }
    if (!/^\d+(\.\d{1,2})?$/.test(valueAmount.trim())) {
      setError("Enter a valid non-negative monetary amount.");
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/crm/deals`, {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          stage_id: stageId || stages[0]?.id || null,
          company_id: companyId || null,
          contact_id: contactId || null,
          erp_customer_id: customerId || null,
          owner_user_id: ownerUserId || null,
          value_amount: valueAmount.trim(),
          currency: defaultCurrency || "USD",
          probability: probability ? Number(probability) : null,
          expected_close_date: expectedCloseDate || null,
          notes: notes.trim(),
        }),
      });
      setTitle("");
      setValueAmount("0.00");
      setNotes("");
      toast.success("Deal created", "Added to sales pipeline.");
      onCreated();
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Could not create deal."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title="New Deal"
      description="Create a commercial opportunity linked to CRM and ERP accounts."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Deal title" htmlFor="d-title" required>
            <Input
              id="d-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Enterprise License Renewal"
              required
            />
          </FormField>
          <FormField
            label={`Expected value (${defaultCurrency || "USD"})`}
            htmlFor="d-val"
            required
          >
            <Input
              id="d-val"
              value={valueAmount}
              onChange={(e) => setValueAmount(e.target.value)}
              placeholder="1200.00"
              required
            />
          </FormField>
          <FormField label="Pipeline stage" htmlFor="d-stage">
            <Select
              id="d-stage"
              value={stageId}
              onChange={(e) => setStageId(e.target.value)}
            >
              <option value="">First stage ({stages[0]?.name ?? "Qualification"})</option>
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Expected close date" htmlFor="d-close">
            <Input
              id="d-close"
              type="date"
              value={expectedCloseDate}
              onChange={(e) => setExpectedCloseDate(e.target.value)}
            />
          </FormField>
          <FormField label="Company" htmlFor="d-company">
            <Select
              id="d-company"
              value={companyId}
              onChange={(e) => setCompanyId(e.target.value)}
            >
              <option value="">No linked company</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Primary contact" htmlFor="d-contact">
            <Select
              id="d-contact"
              value={contactId}
              onChange={(e) => setContactId(e.target.value)}
            >
              <option value="">No linked contact</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.first_name} {c.last_name}
                </option>
              ))}
            </Select>
          </FormField>
          {customers.length > 0 && (
            <FormField label="Canonical ERP customer" htmlFor="d-customer">
              <Select
                id="d-customer"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
              >
                <option value="">Infer from contact/company if linked</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.customer_code})
                  </option>
                ))}
              </Select>
            </FormField>
          )}
          <FormField label="Win probability (%)" htmlFor="d-prob">
            <Input
              id="d-prob"
              type="number"
              min={0}
              max={100}
              value={probability}
              onChange={(e) => setProbability(e.target.value)}
              placeholder="Auto by stage"
            />
          </FormField>
        </div>

        {members.length > 0 && (
          <FormField label="Deal owner" htmlFor="d-owner">
            <Select
              id="d-owner"
              value={ownerUserId}
              onChange={(e) => setOwnerUserId(e.target.value)}
            >
              <option value="">Default (current user)</option>
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.full_name} ({m.role_name})
                </option>
              ))}
            </Select>
          </FormField>
        )}

        <FormField label="Deal notes" htmlFor="d-notes">
          <Textarea
            id="d-notes"
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Decision makers, commercial terms..."
          />
        </FormField>

        <ValidationMessage message={error ?? undefined} />
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={submitting}>
            Create record
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function CreateContactDialog({
  open,
  orgId,
  companies,
  customers,
  members,
  onClose,
  onCreated,
}: {
  open: boolean;
  orgId: string;
  companies: readonly CRMCompanyRead[];
  customers: readonly ERPCustomerRead[];
  members: readonly MemberRead[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const toast = useToast();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [ownerUserId, setOwnerUserId] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!firstName.trim()) {
      setError("First name is required.");
      return;
    }
    if (!isValidOptionalEmail(email)) {
      setError("Enter a valid email address.");
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/crm/contacts`, {
        method: "POST",
        body: JSON.stringify({
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          job_title: jobTitle.trim(),
          company_id: companyId || null,
          erp_customer_id: customerId || null,
          owner_user_id: ownerUserId || null,
          notes: notes.trim(),
        }),
      });
      setFirstName("");
      setLastName("");
      setEmail("");
      setPhone("");
      setJobTitle("");
      setNotes("");
      toast.success("Contact created", "Person added to CRM directory.");
      onCreated();
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Could not create contact."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title="New Contact">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="First name" htmlFor="c-first" required>
            <Input
              id="c-first"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              required
            />
          </FormField>
          <FormField label="Last name" htmlFor="c-last">
            <Input
              id="c-last"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
            />
          </FormField>
          <FormField label="Email" htmlFor="c-email">
            <Input
              id="c-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </FormField>
          <FormField label="Phone" htmlFor="c-phone">
            <Input
              id="c-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </FormField>
          <FormField label="Job title" htmlFor="c-title">
            <Input
              id="c-title"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
            />
          </FormField>
          <FormField label="Company" htmlFor="c-comp">
            <Select
              id="c-comp"
              value={companyId}
              onChange={(e) => setCompanyId(e.target.value)}
            >
              <option value="">Independent</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </FormField>
        </div>

        {customers.length > 0 && (
          <FormField label="Canonical ERP customer" htmlFor="c-cust">
            <Select
              id="c-cust"
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
            >
              <option value="">Not linked</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.customer_code})
                </option>
              ))}
            </Select>
          </FormField>
        )}

        {members.length > 0 && (
          <FormField label="Owner" htmlFor="c-owner">
            <Select
              id="c-owner"
              value={ownerUserId}
              onChange={(e) => setOwnerUserId(e.target.value)}
            >
              <option value="">Default (current user)</option>
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.full_name}
                </option>
              ))}
            </Select>
          </FormField>
        )}

        <FormField label="Notes" htmlFor="c-notes">
          <Textarea
            id="c-notes"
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
            Create contact
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function CreateCompanyDialog({
  open,
  orgId,
  customers,
  members,
  onClose,
  onCreated,
}: {
  open: boolean;
  orgId: string;
  customers: readonly ERPCustomerRead[];
  members: readonly MemberRead[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("");
  const [website, setWebsite] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [ownerUserId, setOwnerUserId] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) {
      setError("Company name must be at least 2 characters.");
      return;
    }
    if (!isValidOptionalEmail(email)) {
      setError("Enter a valid company email.");
      return;
    }
    setSubmitting(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/crm/companies`, {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          industry: industry.trim(),
          website: website.trim(),
          email: email.trim(),
          phone: phone.trim(),
          erp_customer_id: customerId || null,
          owner_user_id: ownerUserId || null,
          notes: notes.trim(),
        }),
      });
      setName("");
      setIndustry("");
      setWebsite("");
      setEmail("");
      setPhone("");
      setNotes("");
      toast.success("Company created", "Account added to CRM.");
      onCreated();
      onClose();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : "Could not create company."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title="New Company">
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField label="Company name" htmlFor="co-name" required>
            <Input
              id="co-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </FormField>
          <FormField label="Industry" htmlFor="co-industry">
            <Input
              id="co-industry"
              value={industry}
              onChange={(e) => setIndustry(e.target.value)}
              placeholder="Precision Manufacturing"
            />
          </FormField>
          <FormField label="Email" htmlFor="co-email">
            <Input
              id="co-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </FormField>
          <FormField label="Phone" htmlFor="co-phone">
            <Input
              id="co-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </FormField>
          <div className="sm:col-span-2">
            <FormField label="Website" htmlFor="co-web">
              <Input
                id="co-web"
                value={website}
                onChange={(e) => setWebsite(e.target.value)}
                placeholder="https://example.com"
              />
            </FormField>
          </div>
        </div>

        {customers.length > 0 && (
          <FormField label="Link ERP customer" htmlFor="co-cust">
            <Select
              id="co-cust"
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
            >
              <option value="">Not linked</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.customer_code})
                </option>
              ))}
            </Select>
          </FormField>
        )}

        {members.length > 0 && (
          <FormField label="Account owner" htmlFor="co-owner">
            <Select
              id="co-owner"
              value={ownerUserId}
              onChange={(e) => setOwnerUserId(e.target.value)}
            >
              <option value="">Default (current user)</option>
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.full_name}
                </option>
              ))}
            </Select>
          </FormField>
        )}

        <FormField label="Notes" htmlFor="co-notes">
          <Textarea
            id="co-notes"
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
            Create company
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
