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

export default function LoginPage() {
  const router = useRouter();
  const { applyAuthSession } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const session = await apiFetch<AuthSessionResponse>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      applyAuthSession(session);
      router.push(session.memberships.length > 0 ? "/app" : "/onboarding");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to sign in right now."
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
          <h1 className="text-xl font-semibold tracking-tight">Sign in</h1>
          <p className="text-xs text-[var(--nbos-ink-muted)]">
            Access your private business workspace.
          </p>
        </div>

        {error && (
          <div className="mb-5">
            <ErrorState title="Sign in failed" message={error} />
          </div>
        )}

        <form onSubmit={(e) => void onSubmit(e)} className="space-y-4">
          <FormField label="Work Email" htmlFor="login-email" required>
            <Input
              id="login-email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
            />
          </FormField>

          <FormField label="Password" htmlFor="login-password" required>
            <Input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </FormField>

          <Button type="submit" className="w-full" loading={submitting}>
            Sign in to workspace
          </Button>
        </form>

        <p className="mt-6 border-t border-[var(--nbos-border-subtle)] pt-4 text-xs text-[var(--nbos-ink-muted)]">
          New organization?{" "}
          <Link
            href="/register"
            className="font-medium text-[var(--nbos-accent)] hover:underline"
          >
            Create an NBOS account
          </Link>
        </p>
      </div>
    </div>
  );
}
