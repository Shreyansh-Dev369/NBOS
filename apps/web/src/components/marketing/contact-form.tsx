"use client";

import { useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2, Copy, Send } from "lucide-react";

const CATEGORIES = [
  { value: "workspace_onboarding", label: "Workspace Onboarding & Setup" },
  { value: "module_architecture", label: "Module Architecture & Prerequisites" },
  { value: "enterprise_deployment", label: "Enterprise & Dedicated Hosting" },
  { value: "security_review", label: "Security & Multi-Tenant Architecture" },
  { value: "general_inquiry", label: "General NBOS Inquiry" },
] as const;

type SubmitState =
  | { status: "idle" }
  | { status: "submitting" }
  | { status: "success"; message: string }
  | { status: "unconfigured"; message: string; formattedSummary: string }
  | { status: "error"; message: string };

export function ContactForm() {
  const [category, setCategory] = useState<string>("workspace_onboarding");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [organization, setOrganization] = useState("");
  const [message, setMessage] = useState("");
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const [submitState, setSubmitState] = useState<SubmitState>({ status: "idle" });
  const [copiedSummary, setCopiedSummary] = useState(false);

  const validateClient = () => {
    const errors: Record<string, string> = {};
    if (name.trim().length < 2) {
      errors.name = "Please enter your full name (minimum 2 characters).";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      errors.email = "Please provide a valid work email address.";
    }
    if (message.trim().length < 15) {
      errors.message = "Please describe your inquiry using at least 15 characters.";
    }
    setClientErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const buildSummary = () => {
    const catLabel = CATEGORIES.find((c) => c.value === category)?.label ?? category;
    return [
      `Category: ${catLabel}`,
      `Name: ${name.trim()}`,
      `Email: ${email.trim()}`,
      `Organization: ${organization.trim() || "Not specified"}`,
      "",
      message.trim(),
    ].join("\n");
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setCopiedSummary(false);

    if (!validateClient()) {
      setSubmitState({
        status: "error",
        message: "Please resolve the highlighted fields before submitting.",
      });
      return;
    }

    setSubmitState({ status: "submitting" });

    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          name: name.trim(),
          email: email.trim(),
          organization: organization.trim(),
          message: message.trim(),
        }),
      });

      const payload = await response.json().catch(() => ({}));

      if (response.ok && payload?.delivered) {
        setSubmitState({
          status: "success",
          message: payload.message || "Your inquiry has been delivered.",
        });
        setName("");
        setEmail("");
        setOrganization("");
        setMessage("");
        setClientErrors({});
        return;
      }

      if (response.status === 503 && payload?.error?.code === "contact_delivery_unconfigured") {
        setSubmitState({
          status: "unconfigured",
          message: payload.error.message,
          formattedSummary: buildSummary(),
        });
        return;
      }

      setSubmitState({
        status: "error",
        message:
          payload?.error?.message ||
          `Unable to submit inquiry (HTTP ${response.status}). No fake confirmation was recorded.`,
      });
    } catch {
      setSubmitState({
        status: "error",
        message: "Network request failed while reaching /api/contact.",
      });
    }
  };

  const handleCopySummary = async (summary: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(summary).catch(() => {});
      setCopiedSummary(true);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="rounded-[var(--nbos-radius-xl)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-6 shadow-[var(--nbos-shadow-card)] sm:p-8"
    >
      <div className="border-b border-[var(--nbos-divider)] pb-4">
        <p className="nbos-label text-[10px] text-[var(--nbos-accent)]">Validated Intake</p>
        <h2 className="mt-1 text-xl font-extrabold text-[var(--nbos-ink-primary)]">
          Send an inquiry to NBOS
        </h2>
      </div>

      <div className="mt-6 space-y-5">
        <div>
          <label
            htmlFor="contact-category"
            className="block text-xs font-bold text-[var(--nbos-ink-primary)]"
          >
            Inquiry Category
          </label>
          <select
            id="contact-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="mt-1.5 h-10 w-full rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-bg-canvas)] px-3 text-sm text-[var(--nbos-ink-primary)] focus:border-[var(--nbos-accent)] focus:outline-none"
          >
            {CATEGORIES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="contact-name"
              className="block text-xs font-bold text-[var(--nbos-ink-primary)]"
            >
              Full Name <span className="text-[var(--nbos-danger)]">*</span>
            </label>
            <input
              id="contact-name"
              type="text"
              required
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (clientErrors.name) setClientErrors((prev) => ({ ...prev, name: "" }));
              }}
              placeholder="Aarav Mehta"
              aria-invalid={Boolean(clientErrors.name)}
              className="mt-1.5 h-10 w-full rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-bg-canvas)] px-3 text-sm text-[var(--nbos-ink-primary)] focus:border-[var(--nbos-accent)] focus:outline-none"
            />
            {clientErrors.name && (
              <p className="mt-1 text-xs font-medium text-[var(--nbos-danger)]">
                {clientErrors.name}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="contact-email"
              className="block text-xs font-bold text-[var(--nbos-ink-primary)]"
            >
              Work Email <span className="text-[var(--nbos-danger)]">*</span>
            </label>
            <input
              id="contact-email"
              type="email"
              required
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (clientErrors.email) setClientErrors((prev) => ({ ...prev, email: "" }));
              }}
              placeholder="name@company.com"
              aria-invalid={Boolean(clientErrors.email)}
              className="mt-1.5 h-10 w-full rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-bg-canvas)] px-3 text-sm text-[var(--nbos-ink-primary)] focus:border-[var(--nbos-accent)] focus:outline-none"
            />
            {clientErrors.email && (
              <p className="mt-1 text-xs font-medium text-[var(--nbos-danger)]">
                {clientErrors.email}
              </p>
            )}
          </div>
        </div>

        <div>
          <label
            htmlFor="contact-org"
            className="block text-xs font-bold text-[var(--nbos-ink-primary)]"
          >
            Organization Name (Optional)
          </label>
          <input
            id="contact-org"
            type="text"
            value={organization}
            onChange={(e) => setOrganization(e.target.value)}
            placeholder="Company or team unit"
            className="mt-1.5 h-10 w-full rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-bg-canvas)] px-3 text-sm text-[var(--nbos-ink-primary)] focus:border-[var(--nbos-accent)] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="contact-message"
            className="block text-xs font-bold text-[var(--nbos-ink-primary)]"
          >
            Project or Workspace Context <span className="text-[var(--nbos-danger)]">*</span>
          </label>
          <textarea
            id="contact-message"
            rows={4}
            required
            value={message}
            onChange={(e) => {
              setMessage(e.target.value);
              if (clientErrors.message) setClientErrors((prev) => ({ ...prev, message: "" }));
            }}
            placeholder="Share your active modules of interest, team structure, or technical questions..."
            aria-invalid={Boolean(clientErrors.message)}
            className="mt-1.5 w-full rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-bg-canvas)] p-3 text-sm text-[var(--nbos-ink-primary)] focus:border-[var(--nbos-accent)] focus:outline-none"
          />
          {clientErrors.message && (
            <p className="mt-1 text-xs font-medium text-[var(--nbos-danger)]">
              {clientErrors.message}
            </p>
          )}
        </div>

        {/* Submission Feedback Panels — Zero Fake Success */}
        {submitState.status === "error" && (
          <div
            role="alert"
            className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-danger-border)] bg-[var(--nbos-danger-tint)] p-4 text-xs text-[var(--nbos-danger)]"
          >
            <p className="font-bold">Validation / Submission Error</p>
            <p className="mt-1">{submitState.message}</p>
          </div>
        )}

        {submitState.status === "unconfigured" && (
          <div
            role="alert"
            className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-warning-border)] bg-[var(--nbos-warning-tint)] p-4 text-xs text-[var(--nbos-warning)]"
          >
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-bold">Delivery Channel Not Configured on This Environment</p>
                <p className="mt-1 leading-relaxed">{submitState.message}</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleCopySummary(submitState.formattedSummary)}
                    className="inline-flex items-center gap-1.5 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-warning)] bg-[var(--nbos-surface-1)] px-3 py-1.5 font-bold text-[var(--nbos-ink-primary)] hover:bg-[var(--nbos-bg-canvas)]"
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {copiedSummary ? "Copied inquiry summary" : "Copy inquiry summary"}
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {submitState.status === "success" && (
          <div
            role="status"
            className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-success-border)] bg-[var(--nbos-success-tint)] p-4 text-xs text-[var(--nbos-success)]"
          >
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-bold">Inquiry Forwarded</p>
                <p className="mt-1">{submitState.message}</p>
              </div>
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={submitState.status === "submitting"}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-ink-primary)] px-6 text-sm font-bold text-[var(--nbos-surface-1)] transition-colors hover:bg-[var(--nbos-accent)] disabled:opacity-60"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          <span>{submitState.status === "submitting" ? "Validating..." : "Submit inquiry"}</span>
        </button>
      </div>
    </form>
  );
}
