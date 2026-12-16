import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Download } from "lucide-react";
import DesignSystemShowcasePage from "@/app/app/design-system/page";
import { BRAND_ASSETS, BrandBadge, NbosMark, NbosWordmark } from "@/components/brand";
import {
  AiMessageContainer,
  ApprovalStatus,
  ModuleStatusIndicator,
  SourceCitation,
} from "@/components/product";
import {
  Avatar,
  Breadcrumbs,
  Button,
  Checkbox,
  DropdownMenu,
  IconButton,
  ProgressBar,
  RadioGroup,
  SearchField,
  Switch,
  ToastProvider,
  useToast,
} from "@/components/ui";

const mockPush = vi.fn();
let grantedPermissions = new Set<string>(["org.read", "org.update"]);

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn() }),
  usePathname: () => "/app/design-system",
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    loading: false,
    user: { id: "u1", email: "admin@nbos.io", full_name: "Admin User" },
    memberships: [
      {
        organization_id: "org-1",
        organization_name: "Narayana Corp",
        organization_slug: "narayana-corp",
        role_code: "owner",
        role_name: "Owner",
        permissions: Array.from(grantedPermissions),
        enabled_modules: ["tasks", "crm", "finance"],
      },
    ],
    activeMembership: {
      organization_id: "org-1",
      organization_name: "Narayana Corp",
      organization_slug: "narayana-corp",
      role_code: "owner",
      role_name: "Owner",
      permissions: Array.from(grantedPermissions),
      enabled_modules: ["tasks", "crm", "finance"],
    },
    hasPermission: (code: string) => grantedPermissions.has(code),
    isModuleEnabled: () => true,
    switchOrganization: vi.fn(),
    logout: vi.fn().mockResolvedValue(undefined),
  }),
}));

vi.mock("@/lib/api-client", () => ({
  apiFetch: vi.fn().mockResolvedValue([]),
}));

function ToastHarness() {
  const { notify } = useToast();
  return (
    <Button onClick={() => notify({ title: "Saved token", tone: "success" })}>
      Fire Toast
    </Button>
  );
}

describe("NBOS Brand & Design System Foundation", () => {
  beforeEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
    grantedPermissions = new Set<string>(["org.read", "org.update"]);
  });

  it("exposes all 7 static SVG brand assets and renders lockups", () => {
    expect(BRAND_ASSETS.length).toBe(7);
    render(
      <div>
        <NbosMark variant="badge" tone="brand" surface="light" />
        <NbosWordmark showSubtitle />
        <BrandBadge inverted />
      </div>
    );
    expect(screen.getByText("NBOS")).toBeInTheDocument();
    expect(screen.getByText("Narayana Business OS")).toBeInTheDocument();
  });

  it("supports accessible foundation, form, navigation, and toast primitives", () => {
    const onSwitch = vi.fn();
    const onCheck = vi.fn();
    const onRadio = vi.fn();
    const onSelectAction = vi.fn();

    render(
      <ToastProvider>
        <IconButton aria-label="Download artifact">
          <Download className="h-4 w-4" />
        </IconButton>
        <Avatar name="Elena Vance" status="online" />
        <Breadcrumbs items={[{ label: "Home", href: "/app" }, { label: "System" }]} />
        <Switch checked={false} onChange={onSwitch} label="Enforce MFA" />
        <Checkbox checked={true} onChange={onCheck} label="Enable ledger" />
        <RadioGroup
          name="mode"
          label="Isolation Mode"
          value="strict"
          onChange={onRadio}
          options={[
            { value: "strict", label: "Strict" },
            { value: "standard", label: "Standard" },
          ]}
        />
        <SearchField value="crm" onChange={() => {}} aria-label="Search tokens" />
        <DropdownMenu
          label="Options"
          items={[{ id: "run", label: "Run check", onSelect: onSelectAction }]}
        />
        <ProgressBar value={80} label="Adoption" />
        <ToastHarness />
      </ToastProvider>
    );

    expect(screen.getByRole("button", { name: "Download artifact" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Elena Vance" })).toHaveTextContent("EV");
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("switch", { name: /enforce mfa/i }));
    expect(onSwitch).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByLabelText(/enable ledger/i));
    expect(onCheck).toHaveBeenCalledWith(false);

    fireEvent.click(screen.getByLabelText("Standard"));
    expect(onRadio).toHaveBeenCalledWith("standard");

    fireEvent.click(screen.getByRole("button", { name: "Options" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /run check/i }));
    expect(onSelectAction).toHaveBeenCalledTimes(1);

    expect(screen.getByRole("progressbar", { name: "Adoption" })).toHaveAttribute(
      "aria-valuenow",
      "80"
    );

    fireEvent.click(screen.getByRole("button", { name: "Fire Toast" }));
    expect(screen.getByText("Saved token")).toBeInTheDocument();
  });

  it("renders product-specific AI and module foundations", () => {
    render(
      <div>
        <ModuleStatusIndicator name="Finance" code="finance" state="enabled" />
        <AiMessageContainer
          role="assistant"
          statusLabel="Verified"
          citations={<SourceCitation title="SLA Handbook" referenceCode="chunk#01" />}
        >
          Answer from database summary.
        </AiMessageContainer>
        <ApprovalStatus state="pending" />
      </div>
    );

    expect(screen.getByText("Finance")).toBeInTheDocument();
    expect(screen.getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("SLA Handbook")).toBeInTheDocument();
    expect(screen.getByText("Awaiting Approval")).toBeInTheDocument();
  });

  it("restricts DesignSystemShowcasePage to authorized admins and supports theme switching", async () => {
    const { rerender } = render(<DesignSystemShowcasePage />);
    expect(screen.getByText(/1\. Brand Identity & Logo Variations/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /dark theme/i }));
    await waitFor(() => {
      expect(document.documentElement.dataset.theme).toBe("dark");
    });

    grantedPermissions = new Set<string>(["crm.read"]);
    rerender(<DesignSystemShowcasePage />);
    expect(screen.getByText("Restricted Workspace Tool")).toBeInTheDocument();
  });
});
