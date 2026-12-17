"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Briefcase,
  CheckSquare,
  FileSpreadsheet,
  FolderKanban,
  Layers,
  Search,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import type { GlobalSearchResponse, SearchResultItem } from "@/lib/types";

function getModuleIcon(moduleCode: string) {
  switch (moduleCode) {
    case "crm":
      return <Briefcase className="h-3.5 w-3.5 text-[var(--nbos-accent)]" aria-hidden="true" />;
    case "finance":
      return <FileSpreadsheet className="h-3.5 w-3.5 text-[var(--nbos-success)]" aria-hidden="true" />;
    case "projects":
      return <FolderKanban className="h-3.5 w-3.5 text-[var(--nbos-info)]" aria-hidden="true" />;
    case "erp_core":
      return <Layers className="h-3.5 w-3.5 text-[var(--nbos-ink-secondary)]" aria-hidden="true" />;
    default:
      return <CheckSquare className="h-3.5 w-3.5 text-[var(--nbos-warning)]" aria-hidden="true" />;
  }
}

export function GlobalSearchBox({
  organizationId,
}: {
  organizationId: string;
}) {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [mobileModalOpen, setMobileModalOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<GlobalSearchResponse | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [retryCounter, setRetryCounter] = useState(0);

  // Global "/" shortcut to focus search when not already inside an editable field
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        const isEditable =
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          (e.target as HTMLElement | null)?.isContentEditable;
        if (!isEditable) {
          e.preventDefault();
          if (typeof window !== "undefined" && window.innerWidth < 768) {
            setMobileModalOpen(true);
          } else {
            inputRef.current?.focus();
            setOpen(true);
          }
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Outside click closes desktop popover
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  // Debounced backend global search
  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError(null);
      apiFetch<GlobalSearchResponse>(
        `/api/v1/organizations/${organizationId}/search?q=${encodeURIComponent(
          trimmed
        )}&limit=5`
      )
        .then((res) => {
          if (cancelled) return;
          setResults(res);
          setActiveIndex(0);
          setLoading(false);
        })
        .catch((err) => {
          if (cancelled) return;
          setError(
            err instanceof ApiClientError
              ? err.message
              : "Unable to complete workspace search."
          );
          setLoading(false);
        });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [organizationId, query, retryCounter]);

  const flatItems = useMemo<SearchResultItem[]>(
    () => (results?.groups ?? []).flatMap((g) => g.items),
    [results]
  );

  const clampedIdx =
    flatItems.length > 0 ? Math.min(activeIndex, flatItems.length - 1) : 0;

  const clearSearch = useCallback(() => {
    setQuery("");
    setResults(null);
    setError(null);
    setActiveIndex(0);
    setOpen(false);
  }, []);

  const selectItem = useCallback(
    (item: SearchResultItem) => {
      setOpen(false);
      setMobileModalOpen(false);
      setQuery("");
      setResults(null);
      router.push(item.href);
    },
    [router]
  );

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
      return;
    }
    if (flatItems.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActiveIndex((i) => (i + 1) % flatItems.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      setActiveIndex((i) => (i - 1 + flatItems.length) % flatItems.length);
    } else if (e.key === "Enter" && open) {
      const target = flatItems[clampedIdx];
      if (target) {
        e.preventDefault();
        selectItem(target);
      }
    }
  };

  const renderResultsBody = () => {
    const trimmed = query.trim();
    if (!trimmed) {
      return (
        <p className="p-4 text-xs text-[var(--nbos-ink-muted)]">
          Search leads, deals, contacts, customers, products, invoices, projects, and tasks.
        </p>
      );
    }
    if (loading) {
      return (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2.5 p-4 text-xs text-[var(--nbos-ink-secondary)]"
        >
          <Spinner size="xs" label="Searching workspace records" />
          <span>Searching &ldquo;{trimmed}&rdquo;...</span>
        </div>
      );
    }
    if (error) {
      return (
        <div role="alert" className="flex items-center justify-between gap-3 p-4 text-xs">
          <div className="flex items-center gap-2 text-[var(--nbos-danger)]">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setRetryCounter((c) => c + 1)}
          >
            Retry
          </Button>
        </div>
      );
    }
    if (!results || results.groups.length === 0) {
      return (
        <div className="p-5 text-center">
          <p className="text-xs font-semibold text-[var(--nbos-ink-primary)]">
            No matching workspace records
          </p>
          <p className="mt-1 text-[11px] text-[var(--nbos-ink-muted)]">
            Nothing matched &ldquo;{trimmed}&rdquo; across your permitted modules.
          </p>
        </div>
      );
    }

    let runningIdx = 0;
    return (
      <div
        role="listbox"
        aria-label="Global search results"
        className="max-h-80 overflow-y-auto"
      >
        {results.groups.map((group) => (
          <div
            key={group.group_key}
            className="border-b border-[var(--nbos-border-subtle)] last:border-b-0"
          >
            <div className="flex items-center justify-between bg-[var(--nbos-surface-2)]/70 px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.07em] text-[var(--nbos-ink-muted)]">
              <span>{group.label}</span>
              <span className="nbos-mono">{group.items.length}</span>
            </div>
            <div className="divide-y divide-[var(--nbos-border-subtle)]">
              {group.items.map((item) => {
                const idx = runningIdx;
                runningIdx += 1;
                const isSelected = idx === clampedIdx;
                return (
                  <button
                    key={`${item.entity_type}-${item.id}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => selectItem(item)}
                    className={`nbos-focusable flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors cursor-pointer ${
                      isSelected
                        ? "bg-[var(--nbos-selected-bg)]"
                        : "hover:bg-[var(--nbos-hover-bg)]"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {getModuleIcon(item.module_code)}
                      <div className="min-w-0">
                        <span className="block truncate text-xs font-semibold text-[var(--nbos-ink-primary)]">
                          {item.title}
                        </span>
                        {item.subtitle && (
                          <span className="block truncate text-[11px] text-[var(--nbos-ink-muted)]">
                            {item.subtitle}
                          </span>
                        )}
                      </div>
                    </div>
                    {item.badge && (
                      <Badge tone="neutral">{item.badge}</Badge>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    );
  };

  return (
    <>
      {/* Desktop / Tablet inline Global Search */}
      <div ref={rootRef} className="relative hidden md:block">
        <div className="relative flex items-center">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[var(--nbos-ink-muted)]"
          />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls="nbos-global-search-listbox"
            aria-label="Global workspace search"
            placeholder="Search records..."
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              const nextVal = e.target.value;
              setQuery(nextVal);
              setOpen(true);
              if (!nextVal.trim()) {
                setResults(null);
                setError(null);
                setLoading(false);
              } else {
                setLoading(true);
              }
            }}
            onKeyDown={handleInputKeyDown}
            className="nbos-focusable h-9 w-52 rounded-full border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] pl-8 pr-12 text-xs text-[var(--nbos-ink-primary)] placeholder:text-[var(--nbos-ink-muted)] transition-[width,border-color] focus:w-72 focus:border-[var(--nbos-accent)] lg:w-64 lg:focus:w-80"
          />
          {query ? (
            <button
              type="button"
              onClick={clearSearch}
              aria-label="Clear global search"
              className="nbos-focusable absolute right-2 rounded-full p-1 text-[var(--nbos-ink-muted)] hover:bg-[var(--nbos-hover-bg)] hover:text-[var(--nbos-ink-primary)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : (
            <kbd className="nbos-mono pointer-events-none absolute right-2.5 rounded bg-[var(--nbos-surface-1)] px-1.5 py-0.5 text-[10px] text-[var(--nbos-ink-muted)]">
              /
            </kbd>
          )}
        </div>

        {open && query.trim().length > 0 && (
          <div
            id="nbos-global-search-listbox"
            className="nbos-animate-dialog absolute right-0 top-11 z-[var(--nbos-z-dropdown)] w-[360px] overflow-hidden rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] shadow-[var(--nbos-shadow-popover)]"
          >
            {renderResultsBody()}
          </div>
        )}
      </div>

      {/* Mobile Search Trigger + Modal */}
      <button
        type="button"
        onClick={() => setMobileModalOpen(true)}
        aria-label="Search workspace records"
        className="nbos-focusable inline-flex h-9 w-9 items-center justify-center rounded-full border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-hover-bg)] md:hidden cursor-pointer"
      >
        <Search className="h-4 w-4" aria-hidden="true" />
      </button>

      <Dialog
        open={mobileModalOpen}
        title="Search Workspace"
        description="Search permitted records across CRM, ERP, Finance, Projects, and Tasks."
        onClose={() => setMobileModalOpen(false)}
      >
        <div className="space-y-3">
          <div className="relative flex items-center">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--nbos-ink-muted)]"
            />
            <input
              autoFocus
              type="text"
              aria-label="Search workspace records"
              placeholder="Search leads, deals, tasks, projects, invoices..."
              value={query}
              onChange={(e) => {
                const nextVal = e.target.value;
                setQuery(nextVal);
                if (!nextVal.trim()) {
                  setResults(null);
                  setError(null);
                  setLoading(false);
                } else {
                  setLoading(true);
                }
              }}
              onKeyDown={handleInputKeyDown}
              className="nbos-focusable h-10 w-full rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-bg-canvas)] pl-9 pr-9 text-sm text-[var(--nbos-ink-primary)] placeholder:text-[var(--nbos-ink-muted)]"
            />
            {query && (
              <button
                type="button"
                onClick={clearSearch}
                aria-label="Clear search"
                className="nbos-focusable absolute right-2 rounded p-1 text-[var(--nbos-ink-muted)] cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
          <div className="overflow-hidden rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)]">
            {renderResultsBody()}
          </div>
        </div>
      </Dialog>
    </>
  );
}
