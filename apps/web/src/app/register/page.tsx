"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { FormField, Input } from "@/components/ui/form-field";
import { NbosMark } from "@/components/ui/nbos-mark";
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
    <div className="flex min-h-screen flex-col justify-center bg-[var(--nbos-bg-canvas)] px-4 py-12">
      <div className="mx-auto w-full max-w-md border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-8">
        <Link
          href="/"
          className="mb-6 inline-flex items-center gap-2 text-[var(--nbos-ink-primary)]"
        >
          <NbosMark size={22} />
          <span className="text-sm font-semibold tracking-tight">NBOS</span>
        </Link>

        <div className="mb-6 space-y-1">
          <h1 className="text-xl font-semibold tracking-tight">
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

          <Button type="submit" className="w-full" loading={submitting}>
            Continue to organization setup
          </Button>
        </form>

        <p className="mt-6 border-t border-[var(--nbos-border-subtle)] pt-4 text-xs text-[var(--nbos-ink-muted)]">
          Already registered?{" "}
          <Link
            href="/login"
            className="font-medium text-[var(--nbos-accent)] hover:underline"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
