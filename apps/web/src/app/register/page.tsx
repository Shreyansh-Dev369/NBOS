"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField, Input } from "@/components/ui/form-field";
import { NbosWordmark } from "@/components/ui/nbos-mark";
import { ErrorState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { AuthSessionResponse } from "@/lib/types";

export default function RegisterPage() {
  const router = useRouter();
  const { applyAuthSession } = useAuth();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 10) {
      setError("Password must be at least 10 characters with letters and numbers.");
      return;
    }
    setSubmitting(true);
    try {
      const session = await apiFetch<AuthSessionResponse>(
        "/api/v1/auth/register",
        {
          method: "POST",
          body: JSON.stringify({
            full_name: fullName,
            email,
            password,
          }),
        }
      );
      applyAuthSession(session);
      router.push("/onboarding");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to register account."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--nbos-bg-canvas)] lg:grid lg:grid-cols-12">
      {/* Left Onboarding Guidance Panel */}
      <aside className="hidden flex-col justify-between bg-[var(--nbos-shell-bg)] p-10 text-[var(--nbos-shell-ink)] lg:col-span-5 lg:flex xl:p-14">
        <div className="space-y-8">
          <Link href="/" className="inline-block">
            <NbosWordmark size={28} inverted showSubtitle />
          </Link>
          <div className="space-y-4 pt-6">
            <p className="nbos-mono text-xs uppercase tracking-[0.08em] text-[var(--nbos-accent-muted)]">
              STEP 1 OF 2 · IDENTITY SETUP
            </p>
            <h2 className="text-3xl font-extrabold leading-[1.12] tracking-[-0.03em]">
              Establish your workspace account.
            </h2>
            <p className="max-w-md text-sm leading-relaxed text-[var(--nbos-shell-muted)]">
              Next, you can initialize a new private organization with your
              chosen business modules—or accept an existing team invitation.
            </p>
          </div>
          <ul className="space-y-3 border-t border-[var(--nbos-shell-border)] pt-6 text-xs text-[var(--nbos-shell-ink)]">
            {[
              "Create or join multiple isolated organizations",
              "Configure CRM, ERP Core, Finance, Projects, Tasks & AI",
              "Role-based permissions enforced on every server boundary",
            ].map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--nbos-accent-muted)]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="nbos-mono text-[11px] text-[var(--nbos-shell-muted)]">
          NBOS · Narayana Business Operating Systems
        </p>
      </aside>

      {/* Right Registration Form */}
      <main className="flex min-h-screen flex-col justify-center px-4 py-10 sm:px-8 lg:col-span-7">
        <div className="mx-auto w-full max-w-md">
          <div className="mb-8 flex items-center justify-between">
            <Link href="/" className="lg:hidden">
              <NbosWordmark size={24} />
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--nbos-ink-secondary)] hover:text-[var(--nbos-ink-primary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to home
            </Link>
          </div>

          <div className="rounded-[var(--nbos-radius-xl)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-7 shadow-[var(--nbos-shadow-card)] sm:p-9">
            <div className="mb-6 space-y-1.5">
              <h1 className="text-2xl font-extrabold tracking-[-0.02em] text-[var(--nbos-ink-primary)]">
                Create your account
              </h1>
              <p className="text-xs text-[var(--nbos-ink-muted)]">
                Step 1 of 2 — Establish your identity before configuring an
                organization workspace.
              </p>
            </div>

            {error && (
              <div className="mb-5">
                <ErrorState title="Registration error" message={error} />
              </div>
            )}

            <form onSubmit={(e) => void onSubmit(e)} className="space-y-4">
              <FormField label="Full Name" htmlFor="reg-name" required>
                <Input
                  id="reg-name"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Aarav Narayana"
                />
              </FormField>

              <FormField label="Work Email" htmlFor="reg-email" required>
                <Input
                  id="reg-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="aarav@company.com"
                />
              </FormField>

              <FormField
                label="Password"
                htmlFor="reg-password"
                hint="Minimum 10 characters, including letters and numbers."
                required
              >
                <Input
                  id="reg-password"
                  type="password"
                  required
                  minLength={10}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </FormField>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                loading={submitting}
              >
                Continue to organization setup
              </Button>
            </form>

            <p className="mt-6 border-t border-[var(--nbos-border-subtle)] pt-4 text-xs text-[var(--nbos-ink-muted)]">
              Already registered?{" "}
              <Link
                href="/login"
                className="font-semibold text-[var(--nbos-accent)] hover:underline"
              >
                Sign in
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
