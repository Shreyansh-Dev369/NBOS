"use client";

import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AlertCircle, CheckCircle2, Info, X, AlertTriangle } from "lucide-react";

export type ToastTone = "info" | "success" | "warning" | "danger";

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: ToastTone;
}

interface ToastContextValue {
  toasts: ToastItem[];
  notify: (input: {
    title: string;
    description?: string;
    tone?: ToastTone;
    durationMs?: number;
  }) => string;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TONE_STYLES: Record<
  ToastTone,
  { border: string; iconColor: string; Icon: typeof Info }
> = {
  info: {
    border: "border-[var(--nbos-info-border)]",
    iconColor: "text-[var(--nbos-info)]",
    Icon: Info,
  },
  success: {
    border: "border-[var(--nbos-success-border)]",
    iconColor: "text-[var(--nbos-success)]",
    Icon: CheckCircle2,
  },
  warning: {
    border: "border-[var(--nbos-warning-border)]",
    iconColor: "text-[var(--nbos-warning)]",
    Icon: AlertTriangle,
  },
  danger: {
    border: "border-[var(--nbos-danger-border)]",
    iconColor: "text-[var(--nbos-danger)]",
    Icon: AlertCircle,
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const counterRef = useRef(0);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    ({
      title,
      description,
      tone = "info",
      durationMs = 4500,
    }: {
      title: string;
      description?: string;
      tone?: ToastTone;
      durationMs?: number;
    }) => {
      counterRef.current += 1;
      const id = `nbos-toast-${counterRef.current}`;
      setToasts((prev) => [...prev.slice(-3), { id, title, description, tone }]);
      if (durationMs > 0 && typeof window !== "undefined") {
        window.setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== id));
        }, durationMs);
      }
      return id;
    },
    []
  );

  return (
    <ToastContext.Provider value={{ toasts, notify, dismiss }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed bottom-4 right-4 z-[var(--nbos-z-toast)] flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0"
      >
        {toasts.map((toast) => {
          const cfg = TONE_STYLES[toast.tone];
          const Icon = cfg.Icon;
          return (
            <div
              key={toast.id}
              role="status"
              className={`nbos-animate-in pointer-events-auto flex items-start gap-3 rounded-[var(--nbos-radius-md)] border ${cfg.border} bg-[var(--nbos-surface-1)] p-3.5 shadow-[var(--nbos-shadow-popover)]`}
            >
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${cfg.iconColor}`} aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-[var(--nbos-ink-primary)]">
                  {toast.title}
                </p>
                {toast.description && (
                  <p className="mt-0.5 text-xs leading-relaxed text-[var(--nbos-ink-secondary)]">
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismiss(toast.id)}
                className="nbos-focusable rounded-[var(--nbos-radius-xs)] p-1 text-[var(--nbos-ink-muted)] hover:bg-[var(--nbos-hover-bg)] hover:text-[var(--nbos-ink-primary)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

interface ExtendedToastValue extends ToastContextValue {
  success: (title: string, description?: string) => string;
  error: (title: string, description?: string) => string;
}

const NOOP_TOAST: ToastContextValue = {
  toasts: [],
  notify: () => "noop",
  dismiss: () => {},
};

export function useToast(): ExtendedToastValue {
  const ctx = useContext(ToastContext) ?? NOOP_TOAST;
  return {
    ...ctx,
    success: (title: string, description?: string) =>
      ctx.notify({ title, description, tone: "success" }),
    error: (title: string, description?: string) =>
      ctx.notify({ title, description, tone: "danger" }),
  };
}
