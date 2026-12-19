"use client";

import { useState, type FormEvent } from "react";
import { Database, FileText, Globe } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import type {
  AIKnowledgeCollectionRead,
  AIKnowledgeSourceRead,
} from "@/lib/types";
import { Button } from "@/components/ui/button";
import {
  FormField,
  Input,
  Select,
  Textarea,
  ValidationMessage,
} from "@/components/ui/form-field";
import { PagePanel } from "@/components/ui/page-panel";
import { SectionTabs } from "@/components/ui/section-tabs";
import { useToast } from "@/components/ui/toast";

type IngestMode = "paste" | "url" | "sync";

export function KnowledgeExtendedPanel({
  orgId,
  collections,
  onIngested,
}: {
  orgId: string;
  collections: AIKnowledgeCollectionRead[];
  onIngested: () => void;
}) {
  const { hasPermission, isModuleEnabled } = useAuth();
  const toast = useToast();

  const [mode, setMode] = useState<IngestMode>("paste");

  // Paste state
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteContent, setPasteContent] = useState("");
  const [pasteCollectionId, setPasteCollectionId] = useState("");
  const [pastePerm, setPastePerm] = useState("ai.use");
  const [pasteSaving, setPasteSaving] = useState(false);
  const [pasteErr, setPasteErr] = useState<string | null>(null);

  // URL state
  const [urlValue, setUrlValue] = useState("");
  const [urlTitle, setUrlTitle] = useState("");
  const [urlCollectionId, setUrlCollectionId] = useState("");
  const [urlPerm, setUrlPerm] = useState("ai.use");
  const [urlSaving, setUrlSaving] = useState(false);
  const [urlErr, setUrlErr] = useState<string | null>(null);

  // Record sync state
  const [syncType, setSyncType] = useState<
    "project" | "crm_deal" | "crm_lead" | "erp_customer"
  >("project");
  const [syncEntityId, setSyncEntityId] = useState("");
  const [syncCollectionId, setSyncCollectionId] = useState("");
  const [syncOptions, setSyncOptions] = useState<{ id: string; label: string }[]>([]);
  const [loadingEntities, setLoadingEntities] = useState(false);
  const [syncSaving, setSyncSaving] = useState(false);
  const [syncErr, setSyncErr] = useState<string | null>(null);

  async function loadEntitiesForType(
    nextType: "project" | "crm_deal" | "crm_lead" | "erp_customer"
  ) {
    setSyncType(nextType);
    setSyncEntityId("");
    setSyncErr(null);
    setLoadingEntities(true);
    try {
      if (nextType === "project" && isModuleEnabled("projects") && hasPermission("projects.read")) {
        const res = await apiFetch<{ items?: { id: string; code?: string; name: string }[] } | { id: string; code?: string; name: string }[]>(
          `/api/v1/organizations/${orgId}/projects?limit=25`
        );
        const rows = Array.isArray(res) ? res : (res.items ?? []);
        setSyncOptions(
          rows.map((p) => ({
            id: p.id,
            label: `${p.code ? `${p.code}: ` : ""}${p.name}`,
          }))
        );
      } else if (nextType === "crm_deal" && isModuleEnabled("crm") && hasPermission("crm.read")) {
        const res = await apiFetch<{ items?: { id: string; title: string }[] } | { id: string; title: string }[]>(
          `/api/v1/organizations/${orgId}/crm/deals?limit=25`
        );
        const rows = Array.isArray(res) ? res : (res.items ?? []);
        setSyncOptions(rows.map((d) => ({ id: d.id, label: d.title })));
      } else if (nextType === "crm_lead" && isModuleEnabled("crm") && hasPermission("crm.read")) {
        const res = await apiFetch<
          { items?: { id: string; full_name: string }[] } | { id: string; full_name: string }[]
        >(`/api/v1/organizations/${orgId}/crm/leads?limit=25`);
        const rows = Array.isArray(res) ? res : (res.items ?? []);
        setSyncOptions(rows.map((l) => ({ id: l.id, label: l.full_name })));
      } else if (
        nextType === "erp_customer" &&
        isModuleEnabled("erp_core") &&
        hasPermission("erp_core.read")
      ) {
        const res = await apiFetch<{ items?: { id: string; name: string }[] } | { id: string; name: string }[]>(
          `/api/v1/organizations/${orgId}/erp/customers?limit=25`
        );
        const rows = Array.isArray(res) ? res : (res.items ?? []);
        setSyncOptions(rows.map((c) => ({ id: c.id, label: c.name })));
      } else {
        setSyncOptions([]);
        setSyncErr("Required module or read permission is not active for this record type.");
      }
    } catch (err) {
      setSyncOptions([]);
      setSyncErr(
        err instanceof ApiClientError ? err.message : "Could not list business records."
      );
    } finally {
      setLoadingEntities(false);
    }
  }

  async function handlePasteSubmit(e: FormEvent) {
    e.preventDefault();
    if (!pasteTitle.trim() || !pasteContent.trim()) {
      setPasteErr("Provide both document title and text content.");
      return;
    }
    setPasteSaving(true);
    setPasteErr(null);
    try {
      await apiFetch<AIKnowledgeSourceRead>(
        `/api/v1/organizations/${orgId}/ai/knowledge`,
        {
          method: "POST",
          body: JSON.stringify({
            title: pasteTitle.trim(),
            source_type: "text",
            content_text: pasteContent.trim(),
            collection_id: pasteCollectionId || null,
            required_permission: pastePerm,
          }),
        }
      );
      toast.success("Text knowledge source indexed.");
      setPasteTitle("");
      setPasteContent("");
      onIngested();
    } catch (err) {
      setPasteErr(
        err instanceof ApiClientError ? err.message : "Text ingestion failed."
      );
    } finally {
      setPasteSaving(false);
    }
  }

  async function handleUrlSubmit(e: FormEvent) {
    e.preventDefault();
    if (!urlValue.trim()) {
      setUrlErr("Provide a public https:// or http:// URL.");
      return;
    }
    setUrlSaving(true);
    setUrlErr(null);
    try {
      await apiFetch<AIKnowledgeSourceRead>(
        `/api/v1/organizations/${orgId}/ai/knowledge/url`,
        {
          method: "POST",
          body: JSON.stringify({
            url: urlValue.trim(),
            title: urlTitle.trim() || null,
            collection_id: urlCollectionId || null,
            required_permission: urlPerm,
          }),
        }
      );
      toast.success("Public webpage sanitized, chunked, and indexed.");
      setUrlValue("");
      setUrlTitle("");
      onIngested();
    } catch (err) {
      setUrlErr(err instanceof ApiClientError ? err.message : "URL fetch failed.");
    } finally {
      setUrlSaving(false);
    }
  }

  async function handleSyncSubmit(e: FormEvent) {
    e.preventDefault();
    if (!syncEntityId) {
      setSyncErr("Select or load an authorized business record first.");
      return;
    }
    setSyncSaving(true);
    setSyncErr(null);
    try {
      await apiFetch<AIKnowledgeSourceRead>(
        `/api/v1/organizations/${orgId}/ai/knowledge/sync-record`,
        {
          method: "POST",
          body: JSON.stringify({
            entity_type: syncType,
            entity_id: syncEntityId,
            collection_id: syncCollectionId || null,
          }),
        }
      );
      toast.success("NBOS record snapshot synced to Knowledge Base with source RBAC.");
      onIngested();
    } catch (err) {
      setSyncErr(err instanceof ApiClientError ? err.message : "Record sync failed.");
    } finally {
      setSyncSaving(false);
    }
  }

  const permOptions = ["ai.use", "projects.read", "crm.read", "erp_core.read", "finance.read"].filter(
    (p) => hasPermission(p)
  );

  return (
    <PagePanel
      title="Paste Text, Web URL & NBOS Record Sync"
      subtitle="Add structured policies directly, fetch SSRF-verified public pages, or index authorized CRM/ERP/Project records while preserving module RBAC."
    >
      <div className="space-y-4">
        <SectionTabs
          value={mode}
          onChange={(next) => {
            setMode(next);
            if (next === "sync" && syncOptions.length === 0 && !syncErr) {
              void loadEntitiesForType(syncType);
            }
          }}
          ariaLabel="Additional knowledge ingestion sources"
          tabs={[
            { code: "paste", label: "Paste Text / Notes" },
            { code: "url", label: "Public URL (SSRF-safe)" },
            { code: "sync", label: "Sync NBOS Record" },
          ]}
        />

        {mode === "paste" && (
          <form onSubmit={handlePasteSubmit} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <FormField label="Document Title" htmlFor="kb-paste-title" required>
                <Input
                  id="kb-paste-title"
                  value={pasteTitle}
                  onChange={(e) => setPasteTitle(e.target.value)}
                  placeholder="Refund & Warranty Playbook"
                />
              </FormField>
              <FormField label="Collection" htmlFor="kb-paste-coll">
                <Select
                  id="kb-paste-coll"
                  value={pasteCollectionId}
                  onChange={(e) => setPasteCollectionId(e.target.value)}
                >
                  <option value="">Uncollected</option>
                  {collections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label="Access Permission" htmlFor="kb-paste-perm">
                <Select
                  id="kb-paste-perm"
                  value={pastePerm}
                  onChange={(e) => setPastePerm(e.target.value)}
                >
                  {permOptions.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>
            <FormField label="Markdown or Plain Text" htmlFor="kb-paste-body" required>
              <Textarea
                id="kb-paste-body"
                rows={4}
                value={pasteContent}
                onChange={(e) => setPasteContent(e.target.value)}
                placeholder="Paste SOPs, vendor terms, or internal policies..."
              />
            </FormField>
            {pasteErr && <ValidationMessage message={pasteErr} tone="error" />}
            <div className="flex justify-end">
              <Button type="submit" loading={pasteSaving}>
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                Index pasted text
              </Button>
            </div>
          </form>
        )}

        {mode === "url" && (
          <form onSubmit={handleUrlSubmit} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField
                label="Public URL"
                htmlFor="kb-url-input"
                required
                hint="Private IPs, localhost, and cloud metadata endpoints are rejected server-side."
              >
                <Input
                  id="kb-url-input"
                  type="url"
                  value={urlValue}
                  onChange={(e) => setUrlValue(e.target.value)}
                  placeholder="https://docs.example.com/policy"
                />
              </FormField>
              <FormField label="Optional Title" htmlFor="kb-url-title">
                <Input
                  id="kb-url-title"
                  value={urlTitle}
                  onChange={(e) => setUrlTitle(e.target.value)}
                  placeholder="External Policy Docs"
                />
              </FormField>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Collection" htmlFor="kb-url-coll">
                <Select
                  id="kb-url-coll"
                  value={urlCollectionId}
                  onChange={(e) => setUrlCollectionId(e.target.value)}
                >
                  <option value="">Uncollected</option>
                  {collections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label="Access Permission" htmlFor="kb-url-perm">
                <Select
                  id="kb-url-perm"
                  value={urlPerm}
                  onChange={(e) => setUrlPerm(e.target.value)}
                >
                  {permOptions.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>
            {urlErr && <ValidationMessage message={urlErr} tone="error" />}
            <div className="flex justify-end">
              <Button type="submit" loading={urlSaving}>
                <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                Fetch &amp; index URL
              </Button>
            </div>
          </form>
        )}

        {mode === "sync" && (
          <form onSubmit={handleSyncSubmit} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <FormField label="Record Type" htmlFor="kb-sync-type">
                <Select
                  id="kb-sync-type"
                  value={syncType}
                  onChange={(e) =>
                    void loadEntitiesForType(
                      e.target.value as
                        | "project"
                        | "crm_deal"
                        | "crm_lead"
                        | "erp_customer"
                    )
                  }
                >
                  <option value="project">Project (projects.read)</option>
                  <option value="crm_deal">CRM Deal (crm.read)</option>
                  <option value="crm_lead">CRM Lead (crm.read)</option>
                  <option value="erp_customer">ERP Customer (erp_core.read)</option>
                </Select>
              </FormField>
              <FormField label="Authorized Record" htmlFor="kb-sync-entity" required>
                <Select
                  id="kb-sync-entity"
                  value={syncEntityId}
                  disabled={loadingEntities}
                  onChange={(e) => setSyncEntityId(e.target.value)}
                >
                  <option value="">
                    {loadingEntities ? "Loading records..." : "Select record..."}
                  </option>
                  {syncOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label="Target Collection" htmlFor="kb-sync-coll">
                <Select
                  id="kb-sync-coll"
                  value={syncCollectionId}
                  onChange={(e) => setSyncCollectionId(e.target.value)}
                >
                  <option value="">Uncollected</option>
                  {collections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </FormField>
            </div>
            {syncErr && <ValidationMessage message={syncErr} tone="error" />}
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                type="button"
                onClick={() => void loadEntitiesForType(syncType)}
              >
                Refresh records
              </Button>
              <Button type="submit" loading={syncSaving} disabled={!syncEntityId}>
                <Database className="h-3.5 w-3.5" aria-hidden="true" />
                Sync snapshot to Knowledge Base
              </Button>
            </div>
          </form>
        )}
      </div>
    </PagePanel>
  );
}
