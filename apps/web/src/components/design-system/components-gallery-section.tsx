"use client";

import { useState } from "react";
import { Bell, Download, Plus, Settings, Trash2 } from "lucide-react";
import {
  Avatar,
  Badge,
  Breadcrumbs,
  Button,
  Checkbox,
  DatePicker,
  DropdownMenu,
  EmptyState,
  ErrorState,
  FormField,
  IconButton,
  Input,
  LoadingState,
  PagePanel,
  Pagination,
  ProgressBar,
  RadioGroup,
  SearchField,
  SectionTabs,
  Select,
  SkeletonCard,
  Spinner,
  StatusIndicator,
  Switch,
  Textarea,
  Tooltip,
  ValidationMessage,
} from "@/components/ui";

export function ComponentsGallerySection() {
  const [loadingBtn, setLoadingBtn] = useState(false);
  const [textVal, setTextVal] = useState("Acme Operations");
  const [searchVal, setSearchVal] = useState("");
  const [dateVal, setDateVal] = useState("2026-12-16");
  const [checkedA, setCheckedA] = useState(true);
  const [checkedB, setCheckedB] = useState(false);
  const [switchVal, setSwitchVal] = useState(true);
  const [radioVal, setRadioVal] = useState<"strict" | "balanced">("strict");
  const [tabVariantVal, setTabVariantVal] = useState("all");
  const [underlineTab, setUnderlineTab] = useState("overview");
  const [pageNum, setPageNum] = useState(1);

  return (
    <div className="space-y-6">
      {/* 5. Buttons, IconButtons & Statuses */}
      <PagePanel
        title="5. Buttons, Icon Actions, Statuses & Avatars"
        subtitle="Accessible interactive controls with focus rings, disabled rules, and semantic status tags."
      >
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="primary">
              <Plus className="h-4 w-4" /> Primary CTA
            </Button>
            <Button variant="dark">Dark Editorial</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">
              <Trash2 className="h-4 w-4" /> Danger
            </Button>
            <Button variant="secondary" disabled>
              Disabled
            </Button>
            <Button
              variant="primary"
              loading={loadingBtn}
              onClick={() => {
                setLoadingBtn(true);
                window.setTimeout(() => setLoadingBtn(false), 900);
              }}
            >
              {loadingBtn ? "Processing..." : "Trigger Loading"}
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-4 border-t border-[var(--nbos-divider)] pt-4">
            <div className="flex items-center gap-2">
              <Tooltip content="Export ledger CSV">
                <IconButton aria-label="Download export" variant="secondary">
                  <Download className="h-4 w-4" />
                </IconButton>
              </Tooltip>
              <IconButton aria-label="Workspace alerts" variant="ghost">
                <Bell className="h-4 w-4" />
              </IconButton>
              <IconButton aria-label="Open settings" variant="primary">
                <Settings className="h-4 w-4" />
              </IconButton>
              <IconButton aria-label="Delete item" variant="danger">
                <Trash2 className="h-4 w-4" />
              </IconButton>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="neutral">Neutral</Badge>
              <Badge tone="accent">Accent</Badge>
              <Badge tone="info">Info</Badge>
              <Badge tone="success">Connected</Badge>
              <Badge tone="warning">Pending</Badge>
              <Badge tone="danger">Overdue</Badge>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <StatusIndicator tone="connected" label="Live" />
              <StatusIndicator tone="pending" label="Queued" />
              <StatusIndicator tone="warning" label="Unconfigured" />
              <StatusIndicator tone="error" label="Failed" />
            </div>

            <div className="flex items-center gap-2">
              <Avatar name="Aarav Narayana" size="xs" status="online" />
              <Avatar name="Elena Vance" size="sm" status="away" />
              <Avatar name="Marcus Chen" size="md" status="busy" />
            </div>
          </div>
        </div>
      </PagePanel>

      {/* 6. Form Controls */}
      <PagePanel
        title="6. Form Primitives & Selection Controls"
        subtitle="Consistent field wrappers, explicit alert announcements, search, date picker, checkboxes, radios, and switches."
      >
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Workspace Title" htmlFor="ds-input-name" required>
                <Input
                  id="ds-input-name"
                  value={textVal}
                  onChange={(e) => setTextVal(e.target.value)}
                />
              </FormField>
              <FormField label="Default Currency" htmlFor="ds-select-curr">
                <Select id="ds-select-curr" defaultValue="USD">
                  <option value="USD">USD — US Dollar</option>
                  <option value="INR">INR — Indian Rupee</option>
                  <option value="EUR">EUR — Euro</option>
                </Select>
              </FormField>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Invalid Input Example" htmlFor="ds-input-err" error="Tenant slug must be lowercase URL-safe.">
                <Input id="ds-input-err" defaultValue="Invalid Slug!" invalid />
              </FormField>
              <FormField label="Disabled Control" htmlFor="ds-input-dis">
                <Input id="ds-input-dis" value="Immutable Audit Lock" disabled />
              </FormField>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Search Field" htmlFor="ds-search">
                <SearchField
                  id="ds-search"
                  value={searchVal}
                  onChange={setSearchVal}
                  shortcutHint="⌘K"
                  placeholder="Filter workspace..."
                />
              </FormField>
              <FormField label="Date Picker" htmlFor="ds-date">
                <DatePicker
                  id="ds-date"
                  label="Reporting date"
                  value={dateVal}
                  onChange={setDateVal}
                />
              </FormField>
            </div>

            <FormField label="Operational Notes" htmlFor="ds-textarea">
              <Textarea id="ds-textarea" placeholder="Enter scope constraints..." />
            </FormField>
          </div>

          <div className="space-y-5 lg:col-span-6">
            <div className="space-y-3 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/40 p-4">
              <p className="nbos-label">Checkboxes & Switches</p>
              <Checkbox
                checked={checkedA}
                onChange={setCheckedA}
                label="Enforce dual approval on invoice voiding"
                description="Requires role with finance.write permission."
              />
              <Checkbox
                checked={checkedB}
                onChange={setCheckedB}
                label="Enable automated knowledge re-indexing"
              />
              <div className="border-t border-[var(--nbos-divider)] pt-3">
                <Switch
                  checked={switchVal}
                  onChange={setSwitchVal}
                  label="Strict tenant isolation guard"
                  description="Blocks cross-organization token lookups."
                />
              </div>
            </div>

            <RadioGroup
              name="ds-rbac-mode"
              label="Permission Evaluation Policy"
              value={radioVal}
              onChange={setRadioVal}
              orientation="horizontal"
              options={[
                {
                  value: "strict",
                  label: "Fail-Closed Strict",
                  description: "Deny unless explicitly permitted.",
                },
                {
                  value: "balanced",
                  label: "Module + Role Bound",
                  description: "Requires both active module and role grant.",
                },
              ]}
            />

            <ValidationMessage
              tone="success"
              message="Form validation check verified cleanly."
            />
          </div>
        </div>
      </PagePanel>

      {/* 7. Navigation, Progress & Feedback States */}
      <PagePanel
        title="7. Navigation, Progress & System States"
        subtitle="Keyboard-navigable tabs, breadcrumbs, dropdown menus, pagination, skeletons, and state banners."
      >
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--nbos-divider)] pb-4">
            <Breadcrumbs
              items={[
                { label: "Workspace", href: "/app" },
                { label: "Settings", href: "/app/settings" },
                { label: "Design System" },
              ]}
            />
            <DropdownMenu
              label="Workspace Actions"
              align="right"
              items={[
                { id: "export", label: "Export tokens", shortcut: "⌘E", onSelect: () => {} },
                { id: "inspect", label: "Validate contrast", onSelect: () => {} },
                { id: "reset", label: "Reset filters", tone: "danger", onSelect: () => {} },
              ]}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3">
              <p className="nbos-label">Pill & Underline Tab Variants (Arrow Key Navigable)</p>
              <SectionTabs
                value={tabVariantVal}
                onChange={setTabVariantVal}
                tabs={[
                  { code: "all", label: "All Records", count: 24 },
                  { code: "active", label: "Active", count: 18 },
                  { code: "archived", label: "Archived", count: 6 },
                ]}
              />
              <SectionTabs
                variant="underline"
                value={underlineTab}
                onChange={setUnderlineTab}
                tabs={[
                  { code: "overview", label: "Overview" },
                  { code: "ledger", label: "Ledger" },
                  { code: "audit", label: "Audit Trail" },
                ]}
              />
            </div>

            <div className="space-y-3">
              <p className="nbos-label">Progress Indicators & Pagination</p>
              <ProgressBar value={72} label="Q4 Delivery Completion" tone="accent" />
              <ProgressBar value={100} label="Invoice Settled" tone="success" size="sm" />
              <Pagination
                page={pageNum}
                totalPages={5}
                totalItems={46}
                pageSize={10}
                onPageChange={setPageNum}
              />
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <LoadingState label="Syncing ledger..." />
            <EmptyState
              title="No pending proposals"
              description="Action proposals appear here when an assistant workflow requests write sign-off."
              action={<Button size="sm" variant="secondary">Inspect log</Button>}
            />
            <div className="space-y-3">
              <ErrorState
                title="Provider Unconfigured"
                message="Set LLM_PROVIDER and LLM_API_KEY on the API server to activate live inference."
              />
              <div className="flex items-center gap-3">
                <Spinner size="sm" className="text-[var(--nbos-accent)]" />
                <span className="text-xs text-[var(--nbos-ink-muted)]">Inline Spinner</span>
              </div>
              <SkeletonCard lines={2} />
            </div>
          </div>
        </div>
      </PagePanel>
    </div>
  );
}
