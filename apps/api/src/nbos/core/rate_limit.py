"""Sliding-window rate limiter abstraction for authentication and API routes."""

from __future__ import annotations

import time
from collections import defaultdict, deque
from threading import Lock

from nbos.core.errors import RateLimitError


class InMemoryRateLimiter:
    """Thread-safe per-key sliding-window rate limiter.

    Designed behind a simple check() contract so Redis-backed distributed limiting
    can drop in without changing callers when multi-replica deployments require it.
    """

    def __init__(self) -> None:
        self._events: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(self, *, key: str, limit: int, window_seconds: int = 60) -> None:
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            stale_keys = [
                k
                for k, q in self._events.items()
                if not q or q[-1] <= cutoff
            ]
            for stale_key in stale_keys:
                self._events.pop(stale_key, None)

            bucket = self._events[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= limit:
                oldest = bucket[0]
                retry_after = max(1, int((oldest + window_seconds) - now) + 1)
                raise RateLimitError(retry_after_seconds=retry_after)
            bucket.append(now)

    def reset(self) -> None:
        """Clear all counters (primarily for isolated test suites)."""
        with self._lock:
            self._events.clear()


rate_limiter = InMemoryRateLimiter()
