"use client";

export interface ApiErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
    request_id?: string;
    details?: Record<string, unknown>;
  };
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string;
  readonly details: Record<string, unknown>;

  constructor(
    message: string,
    options: {
      status: number;
      code?: string;
      requestId?: string;
      details?: Record<string, unknown>;
    }
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = options.status;
    this.code = options.code ?? "api_error";
    this.requestId = options.requestId ?? "";
    this.details = options.details ?? {};
  }
}

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

function getCookieValue(name: string): string {
  if (typeof document === "undefined") return "";
  const prefix = `${name}=`;
  const parts = document.cookie.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return "";
}

let inMemoryAccessToken: string | null = null;
let refreshInFlight: Promise<boolean> | null = null;

export function setInMemoryToken(token: string | null): void {
  inMemoryAccessToken = token;
}

async function tryRefreshSession(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  const csrf = getCookieValue("nbos_csrf_token");
  if (!csrf) {
    inMemoryAccessToken = null;
    return false;
  }
  refreshInFlight = (async () => {
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "X-NBOS-CSRF": csrf,
      };
      const resp = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers,
      });
      if (!resp.ok) {
        inMemoryAccessToken = null;
        return false;
      }
      const data = (await resp.json()) as { access_token?: string };
      if (data.access_token) {
        inMemoryAccessToken = data.access_token;
      }
      return true;
    } catch {
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

function buildRequestHeaders(
  method: string,
  body: BodyInit | null | undefined,
  initHeaders?: HeadersInit
): Headers {
  const headers = new Headers(initHeaders);
  if (
    body &&
    !(typeof FormData !== "undefined" && body instanceof FormData) &&
    !headers.has("Content-Type")
  ) {
    headers.set("Content-Type", "application/json");
  }
  if (inMemoryAccessToken && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${inMemoryAccessToken}`);
  }
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    const csrf = getCookieValue("nbos_csrf_token");
    if (csrf && !headers.has("X-NBOS-CSRF")) {
      headers.set("X-NBOS-CSRF", csrf);
    }
  }
  return headers;
}

async function parseErrorResponse(response: Response): Promise<ApiClientError> {
  let parsed: ApiErrorEnvelope | null = null;
  try {
    parsed = (await response.json()) as ApiErrorEnvelope;
  } catch {
    parsed = null;
  }
  const err = parsed?.error;
  return new ApiClientError(
    err?.message || `Request failed with HTTP ${response.status}`,
    {
      status: response.status,
      code: err?.code,
      requestId: err?.request_id,
      details: err?.details,
    }
  );
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit & { skipAuthRefresh?: boolean } = {}
): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers = buildRequestHeaders(method, init.body, init.headers);

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    method,
    headers,
    credentials: "include",
  });

  if (
    response.status === 401 &&
    !init.skipAuthRefresh &&
    !path.startsWith("/api/v1/auth/login") &&
    !path.startsWith("/api/v1/auth/register") &&
    !path.startsWith("/api/v1/auth/refresh")
  ) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      return apiFetch<T>(path, { ...init, skipAuthRefresh: true });
    }
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

export async function apiStreamFetch(
  path: string,
  init: RequestInit & { skipAuthRefresh?: boolean } = {}
): Promise<Response> {
  const method = (init.method ?? "POST").toUpperCase();
  const headers = buildRequestHeaders(method, init.body, init.headers);

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    method,
    headers,
    credentials: "include",
  });

  if (response.status === 401 && !init.skipAuthRefresh) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      return apiStreamFetch(path, { ...init, skipAuthRefresh: true });
    }
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }
  return response;
}

export async function downloadAuthenticatedFile(
  path: string,
  fallbackFilename: string
): Promise<string> {
  const response = await apiStreamFetch(path, { method: "GET" });
  const blob = await response.blob();
  const disposition = response.headers.get("Content-Disposition") ?? "";
  const match = disposition.match(/filename="?([^";]+)"?/i);
  const filename = match?.[1]?.trim() || fallbackFilename;

  if (typeof window !== "undefined") {
    const objectUrl = window.URL.createObjectURL(blob);
    try {
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      anchor.rel = "noopener";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
    } finally {
      window.URL.revokeObjectURL(objectUrl);
    }
  }
  return filename;
}
