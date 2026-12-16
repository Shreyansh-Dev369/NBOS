"use client";

import { useState } from "react";
import { Command, PanelRightOpen, Sparkles } from "lucide-react";
import {
  ActivityEntry,
  AiMessageContainer,
  ApprovalStatus,
  ModuleStatusIndicator,
  OrganizationSwitcher,
  SourceCitation,
} from "@/components/product";
import {
  AreaTrendChart,
  Badge,
  Button,
  ChartContainer,
  CommandMenu,
  ConfirmationDialog,
  DataTable,
  DataTableToolbar,
  Dialog,
  Drawer,
  PagePanel,
  Popover,
  Timeline,
  TintedMetricCard,
  useToast,
  type TableColumn,
} from "@/components/ui";

interface DemoLedgerRow {
  id: string;
  invoice: string;
  account: string;
  status: "paid" | "partially_paid" | "issued";
  amount: string;
}

const DEMO_ROWS: DemoLedgerRow[] = [
  {
    id: "1",
    invoice: "INV-0001",
    account: "Vance Manufacturing",
    status: "partially_paid",
    amount: "USD 14,800.00",
  },
  {
    id: "2",
    invoice: "INV-0002",
    account: "Nordic Logistics AB",
    status: "paid",
    amount: "USD 9,200.00",
  },
  {
    id: "3",
    invoice: "INV-0003",
    account: "Meridian Industrial",
    status: "issued",
    amount: "USD 5,450.00",
  },
];

const DEMO_TREND = [
  { label: "2026-09", value: 6200, secondaryValue: 2100, displayValue: "USD 6,200", secondaryDisplay: "USD 2,100" },
  { label: "2026-10", value: 9400, secondaryValue: 3200, displayValue: "USD 9,400", secondaryDisplay: "USD 3,200" },
  { label: "2026-11", value: 8100, secondaryValue: 2800, displayValue: "USD 8,100", secondaryDisplay: "USD 2,800" },
  { label: "2026-12", value: 14800, secondaryValue: 4100, displayValue: "USD 14,800", secondaryDisplay: "USD 4,100" },
];

export function ProductAndOverlaysSection() {
  const { notify } = useToast();
  const [tableQuery, setTableQuery] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [viewportMode, setViewportMode] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [demoOrg, setDemoOrg] = useState("org-1");

  const filteredRows = DEMO_ROWS.filter(
    (r) =>
      !tableQuery.trim() ||
      r.invoice.toLowerCase().includes(tableQuery.toLowerCase()) ||
      r.account.toLowerCase().includes(tableQuery.toLowerCase())
  );

  const cols: TableColumn<DemoLedgerRow>[] = [
    {
      key: "invoice",
      header: "Invoice",
      render: (r) => (
        <span className="nbos-mono font-semibold text-[var(--nbos-accent)]">
          {r.invoice}
        </span>
      ),
    },
    {
      key: "account",
      header: "Customer",
      render: (r) => <span className="font-semibold">{r.account}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (r) => (
        <Badge
          tone={
            r.status === "paid"
              ? "success"
              : r.status === "partially_paid"
                ? "warning"
                : "accent"
          }
        >
          {r.status.replace("_", " ")}
        </Badge>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      render: (r) => <span className="nbos-mono font-bold">{r.amount}</span>,
    },
  ];

  const previewWidthClass =
    viewportMode === "mobile"
      ? "max-w-[375px]"
      : viewportMode === "tablet"
        ? "max-w-[768px]"
        : "max-w-full";

  return (
    <div className="space-y-6">
      {/* 8. Data Components */}
      <PagePanel
        title="8. Data Presentation, Charts & Timelines"
        subtitle="Filterable table toolbars, semantic responsive tables, area trend inspection, and chronological timelines."
      >
        <div className="space-y-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <TintedMetricCard
              tint="ice"
              label="Cash Collected"
              value="USD 8,600.00"
              sublabel="Specimen figure"
              meta="Settled"
            />
            <TintedMetricCard
              tint="sage"
              label="Project Delivery"
              value="4 / 5"
              sublabel="Milestones verified"
              meta="80% complete"
            />
            <TintedMetricCard
              tint="sand"
              label="Action Approvals"
              value={2}
              sublabel="Awaiting human review"
              meta="24h expiry"
            />
            <TintedMetricCard
              tint="slate"
              label="Open Pipeline"
              value="USD 24,000.00"
              sublabel="2 qualified deals"
              meta="Stage tracked"
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="min-w-0 space-y-3 lg:col-span-7">
              <DataTableToolbar
                searchValue={tableQuery}
                onSearchChange={setTableQuery}
                searchPlaceholder="Filter specimen invoices..."
                resultSummary={`${filteredRows.length} rows`}
              />
              <DataTable columns={cols} rows={filteredRows} rowKey={(r) => r.id} />
            </div>

            <div className="min-w-0 lg:col-span-5">
              <ChartContainer
                title="Specimen Trend Container"
                subtitle="Hover or focus points to inspect"
                legend={[
                  { label: "Income", colorClass: "bg-[var(--nbos-accent)]" },
                  { label: "Expense", colorClass: "bg-[var(--nbos-ink-muted)]" },
                ]}
              >
                <AreaTrendChart
                  points={DEMO_TREND}
                  primaryLabel="Income"
                  secondaryLabel="Expense"
                />
              </ChartContainer>
            </div>
          </div>

          <Timeline
            entries={[
              {
                id: "t1",
                actor: "Aarav Narayana",
                title: "Converted lead to canonical ERP customer",
                description: "Assigned CUS-0001 and synchronized billing contact.",
                badge: "crm.convert",
                tone: "success",
                timestamp: "Today · 14:12",
              },
              {
                id: "t2",
                actor: "Elena Vance",
                title: "Recorded partial payment on INV-0001",
                description: "Server verified ledger entry; remaining balance USD 6,200.00.",
                badge: "finance.payment",
                tone: "info",
                timestamp: "Today · 15:04",
              },
            ]}
          />
        </div>
      </PagePanel>

      {/* 9. Overlay Components */}
      <PagePanel
        title="9. Overlays, Focus Traps & Toast Feedback"
        subtitle="Accessible Dialog (with Tab trap), slide Drawer, ConfirmationModal, Popover, CommandMenu, and aria-live Toast notifications."
      >
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" size="sm" onClick={() => setModalOpen(true)}>
            Open Dialog
          </Button>
          <Button variant="secondary" size="sm" onClick={() => setDrawerOpen(true)}>
            <PanelRightOpen className="h-3.5 w-3.5" /> Open Drawer
          </Button>
          <Button variant="danger" size="sm" onClick={() => setConfirmOpen(true)}>
            Confirmation Dialog
          </Button>
          <Button variant="dark" size="sm" onClick={() => setCmdOpen(true)}>
            <Command className="h-3.5 w-3.5" /> Launch Command Menu
          </Button>

          <Popover
            label="Specimen popover"
            trigger={({ open, toggle }) => (
              <Button variant="secondary" size="sm" aria-expanded={open} onClick={toggle}>
                Toggle Popover
              </Button>
            )}
          >
            {(close) => (
              <div className="space-y-2 text-xs">
                <p className="font-bold text-[var(--nbos-ink-primary)]">
                  Contextual Inspector Popover
                </p>
                <p className="text-[var(--nbos-ink-muted)]">
                  Dismisses cleanly via Escape or outside click.
                </p>
                <Button size="sm" variant="secondary" onClick={close}>
                  Done
                </Button>
              </div>
            )}
          </Popover>

          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              notify({
                title: "Design token synchronized",
                description: "Workspace surface contrast verified against WCAG AA.",
                tone: "success",
              })
            }
          >
            Trigger Success Toast
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              notify({
                title: "AI Provider Unconfigured",
                description: "Approval queue remains read-only until key configuration.",
                tone: "warning",
              })
            }
          >
            Trigger Warning Toast
          </Button>
        </div>
      </PagePanel>

      {/* 10. Product-Specific Foundation Components */}
      <PagePanel
        title="10. NBOS Product Foundation Primitives"
        subtitle="Workspace selectors, module state indicators, activity entries, and governed AI containers."
      >
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-5">
            <OrganizationSwitcher
              id="ds-org-switcher"
              surface="light"
              organizations={[
                { organization_id: "org-1", organization_name: "Narayana Core", role_name: "owner" },
                { organization_id: "org-2", organization_name: "Nordic Subsidiary", role_name: "admin" },
              ]}
              activeOrganizationId={demoOrg}
              onSelect={setDemoOrg}
            />
            <div className="space-y-2">
              <ModuleStatusIndicator name="Finance" code="finance" state="enabled" dependencyNote="Requires ERP Core" />
              <ModuleStatusIndicator name="AI Assistant" code="ai_assistant" state="restricted" dependencyNote="Role lacks ai.use" />
              <ModuleStatusIndicator name="External Sync" code="oauth_sync" state="planned" dependencyNote="Roadmap Phase 4" />
            </div>
            <div className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] px-4">
              <ActivityEntry
                actor="Aarav Narayana"
                action="approved role matrix update on"
                target="Custom Controller"
                category="roles.manage"
                tone="accent"
                timestamp="12m ago"
              />
            </div>
          </div>

          <div className="space-y-4 lg:col-span-7">
            <AiMessageContainer role="user" timestamp="16:40">
              What is our overdue invoice total vs. open pipeline?
            </AiMessageContainer>
            <AiMessageContainer
              role="assistant"
              timestamp="16:40"
              statusLabel="Grounded DB Read"
              citations={
                <>
                  <SourceCitation title="Finance Ledger" referenceCode="/finance/summary" />
                  <SourceCitation title="SLA Policy Doc" referenceCode="chunk#04" />
                </>
              }
            >
              <p className="text-xs leading-relaxed">
                Specimen container rendering verified assistant citations alongside explicit governance action states:
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <ApprovalStatus state="pending" />
                <ApprovalStatus state="approved_executed" />
                <ApprovalStatus state="rejected" />
                <ApprovalStatus state="expired" />
              </div>
            </AiMessageContainer>
          </div>
        </div>
      </PagePanel>

      {/* 11. Interactive Responsive Preview Frame */}
      <PagePanel
        title="11. Responsive Layout Specimen"
        subtitle="Inspect how grid tracks and metric layouts adapt intentionally across Desktop, Tablet, and Mobile widths."
        action={
          <div className="flex items-center gap-1.5">
            {(["desktop", "tablet", "mobile"] as const).map((mode) => (
              <Button
                key={mode}
                size="sm"
                variant={viewportMode === mode ? "primary" : "secondary"}
                onClick={() => setViewportMode(mode)}
              >
                {mode.charAt(0).toUpperCase() + mode.slice(1)}
              </Button>
            ))}
          </div>
        }
      >
        <div
          className={`mx-auto w-full overflow-hidden rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-bg-canvas)] p-4 transition-all duration-[var(--nbos-duration-standard)] ${previewWidthClass}`}
        >
          <p className="nbos-mono mb-3 text-[11px] text-[var(--nbos-ink-muted)]">
            Specimen frame: {viewportMode} ({viewportMode === "mobile" ? "375px" : viewportMode === "tablet" ? "768px" : "fluid 100%"})
          </p>
          <div
            className={`grid gap-3 ${
              viewportMode === "mobile"
                ? "grid-cols-1"
                : viewportMode === "tablet"
                  ? "grid-cols-2"
                  : "grid-cols-4"
            }`}
          >
            <TintedMetricCard tint="ice" label="Module 01" value="CRM" sublabel="Kanban & Leads" />
            <TintedMetricCard tint="sage" label="Module 02" value="Finance" sublabel="Invoices & Cash" />
            <TintedMetricCard tint="sand" label="Module 03" value="Projects" sublabel="Milestones" />
            <TintedMetricCard tint="slate" label="Module 04" value="AI Layer" sublabel="Approval Gate" />
          </div>
        </div>
      </PagePanel>

      {/* Live Overlay Modals */}
      <Dialog
        open={modalOpen}
        title="Specimen Accessible Dialog"
        description="Keyboard Tab stays trapped inside this dialog and returns focus to the trigger on close."
        onClose={() => setModalOpen(false)}
      >
        <div className="space-y-4 text-sm text-[var(--nbos-ink-secondary)]">
          <p>All NBOS modals share hairline headers, Escape dismissal, and crisp focus boundaries.</p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>Close</Button>
            <Button onClick={() => setModalOpen(false)}>Save</Button>
          </div>
        </div>
      </Dialog>

      <Drawer
        open={drawerOpen}
        title="Specimen Slide Drawer"
        description="Used for non-blocking record previews and contextual edits."
        onClose={() => setDrawerOpen(false)}
      >
        <div className="space-y-4 text-xs text-[var(--nbos-ink-secondary)]">
          <p>Drawer panels keep primary list context intact while offering focused secondary actions.</p>
          <Button size="sm" onClick={() => setDrawerOpen(false)}>Close drawer</Button>
        </div>
      </Drawer>

      <ConfirmationDialog
        open={confirmOpen}
        tone="danger"
        title="Confirm destructive specimen action?"
        description="Confirmation dialogs prevent accidental mutation on irreversible records such as voided invoices or deleted knowledge sources."
        confirmLabel="Acknowledge"
        onConfirm={() => {
          setConfirmOpen(false);
          notify({ title: "Confirmed", description: "Confirmation dialog completed.", tone: "info" });
        }}
        onClose={() => setConfirmOpen(false)}
      />

      <CommandMenu
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        items={[
          {
            id: "c1",
            label: "Inspect Brand Identity",
            group: "Section",
            hint: "1",
            icon: <Sparkles className="h-4 w-4 text-[var(--nbos-accent)]" />,
            onSelect: () => notify({ title: "Command executed", description: "Selected Inspect Brand Identity.", tone: "info" }),
          },
          {
            id: "c2",
            label: "Trigger Warning Toast",
            group: "Action",
            hint: "2",
            icon: <Command className="h-4 w-4 text-[var(--nbos-accent)]" />,
            onSelect: () => notify({ title: "Test Alert", description: "Executed from Command Menu.", tone: "warning" }),
          },
        ]}
      />
    </div>
  );
}
