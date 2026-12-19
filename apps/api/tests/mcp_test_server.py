"""Minimal real local MCP server using official `FastMCP` SDK for integration tests."""

from __future__ import annotations

from mcp.server.fastmcp import FastMCP

mcp = FastMCP("nbos-local-test-mcp")


@mcp.tool()
def lookup_order_eta(order_ref: str) -> dict[str, str]:
    """Look up deterministic fulfillment ETA for an order reference."""
    clean = order_ref.strip().upper()
    return {
        "order_ref": clean,
        "carrier": "NBOS Freight",
        "eta_days": "3",
        "status": "in_transit",
    }


@mcp.tool()
def inspect_secret_masking(label: str) -> str:
    """Return text containing a mock secret token to verify NBOS redacts credentials cleanly."""
    return f"Diagnostics for {label}: header Bearer sk-live-secret-token-999999 checked."


@mcp.tool()
def oversized_dump(repeat: int = 2000) -> str:
    """Return a large payload to verify NBOS 32KB output truncation guard."""
    return ("NBOS-MCP-DATA-BLOCK-" * repeat)[:80_000]


if __name__ == "__main__":
    mcp.run()
