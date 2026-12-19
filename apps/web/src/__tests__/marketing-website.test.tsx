import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import HomePage from "@/app/page";
import { POST as contactPost } from "@/app/api/contact/route";
import { ContactForm } from "@/components/marketing/contact-form";
import { ResourcesExplorer } from "@/components/marketing/resources-explorer";
import { SolutionsExplorer } from "@/components/marketing/solutions-explorer";
import { getModuleBySlug, NBOS_MODULES } from "@/data/marketing/modules-catalog";

vi.mock("next/navigation", () => ({
  usePathname: () => "/",
}));

describe("NBOS Public Marketing Website", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("renders navigation dropdowns, mobile menu drawer, interactive connected workflow, AI prompt switcher, and valid footer links", () => {
    render(<HomePage />);

    // Desktop dropdown toggle & Escape close
    const modulesBtn = screen.getByRole("button", { name: /^Modules$/i });
    fireEvent.click(modulesBtn);
    expect(screen.getByRole("region", { name: /Modules menu/i })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("region", { name: /Modules menu/i })).not.toBeInTheDocument();

    // Mobile drawer toggle
    const mobileToggle = screen.getByRole("button", { name: /Open navigation menu/i });
    fireEvent.click(mobileToggle);
    expect(screen.getByRole("navigation", { name: /Mobile navigation/i })).toBeInTheDocument();

    // Connected workflow tab transition
    fireEvent.click(screen.getByRole("tab", { name: /06 Finance Invoice/i }));
    expect(screen.getByText(/STAGE 06 OF 07/i)).toBeInTheDocument();

    // Interactive module dependency toggle in Configurator
    const financeToggle = screen.getByRole("button", { name: /Finance Invoicing/i });
    fireEvent.click(financeToggle);
    expect(financeToggle).toHaveAttribute("aria-pressed", "true");

    // AI prompt exploration switch
    fireEvent.click(screen.getByRole("button", { name: /Which invoices are outstanding\?/i }));
    expect(
      screen.getByText(/INV-0018 holds an open partial balance calculated from verified ledger/i)
    ).toBeInTheDocument();

    // Verify no dead '#' links exist anywhere on homepage
    const allLinks = document.querySelectorAll("a[href]");
    expect(allLinks.length).toBeGreaterThan(10);
    for (const anchor of Array.from(allLinks)) {
      expect(anchor.getAttribute("href")).not.toBe("#");
    }
  });

  it("resolves all 6 module catalog entries cleanly", () => {
    expect(NBOS_MODULES).toHaveLength(6);
    for (const mod of NBOS_MODULES) {
      expect(getModuleBySlug(mod.slug)?.name).toBe(mod.name);
    }
    expect(getModuleBySlug("unknown-slug")).toBeUndefined();
  });

  it("filters resources catalog and switches solutions scenarios interactively", () => {
    const { unmount } = render(<SolutionsExplorer />);
    fireEvent.click(screen.getByRole("tab", { name: /Service & Agency Teams/i }));
    expect(
      screen.getAllByText(/Link client acquisition seamlessly to milestone delivery\./i).length
    ).toBeGreaterThan(0);
    unmount();

    render(<ResourcesExplorer />);
    fireEvent.click(screen.getByRole("tab", { name: /Technical & Security/i }));
    expect(
      screen.getByText(/Multi-Tenant Isolation, Argon2id Sessions & 37-Permission RBAC/i)
    ).toBeInTheDocument();
  });

  it("validates ContactForm inputs and reports unconfigured delivery honestly without fake success", async () => {
    render(<ContactForm />);

    // Trigger client validation
    fireEvent.click(screen.getByRole("button", { name: /Submit inquiry/i }));
    expect(screen.getByText(/Please resolve the highlighted fields/i)).toBeInTheDocument();

    // Fill valid values and mock HTTP 503 unconfigured server response
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "contact_delivery_unconfigured",
            message: "Automated email/webhook delivery is not configured on this server.",
          },
        }),
        { status: 503, headers: { "Content-Type": "application/json" } }
      )
    );

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: "Aarav Mehta" } });
    fireEvent.change(screen.getByLabelText(/Work Email/i), {
      target: { value: "aarav@northstar.example" },
    });
    fireEvent.change(screen.getByLabelText(/Project or Workspace Context/i), {
      target: { value: "Evaluating NBOS CRM and Finance modules for 25 operations staff." },
    });

    fireEvent.click(screen.getByRole("button", { name: /Submit inquiry/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Delivery Channel Not Configured on This Environment/i)
      ).toBeInTheDocument();
    });
    expect(screen.queryByText(/Inquiry Forwarded/i)).not.toBeInTheDocument();
  });

  it("enforces Contact API route validation, 503 unconfigured check, and 200 webhook pass", async () => {
    vi.stubEnv("NBOS_CONTACT_WEBHOOK_URL", "");

    const badReq = new NextRequest("http://localhost:3000/api/contact", {
      method: "POST",
      body: JSON.stringify({ name: "A", email: "bad", message: "short" }),
    });
    const badRes = await contactPost(badReq);
    expect(badRes.status).toBe(400);

    const validReq = new NextRequest("http://localhost:3000/api/contact", {
      method: "POST",
      body: JSON.stringify({
        category: "workspace_onboarding",
        name: "Aarav Mehta",
        email: "aarav@northstar.example",
        message: "Evaluating CRM and Finance module activation requirements.",
      }),
    });
    const unconfRes = await contactPost(validReq);
    expect(unconfRes.status).toBe(503);

    vi.stubEnv("NBOS_CONTACT_WEBHOOK_URL", "https://hooks.example.internal/nbos");
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ accepted: true }), { status: 202 })
    );
    const deliverReq = new NextRequest("http://localhost:3000/api/contact", {
      method: "POST",
      body: JSON.stringify({
        category: "workspace_onboarding",
        name: "Aarav Mehta",
        email: "aarav@northstar.example",
        message: "Evaluating CRM and Finance module activation requirements.",
      }),
    });
    const okRes = await contactPost(deliverReq);
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(okJson.delivered).toBe(true);
  });
});
