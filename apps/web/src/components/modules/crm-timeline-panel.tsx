"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import type { CRMInteractionRead, TaskRead } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormField, Input, Select, Textarea } from "@/components/ui/form-field";
import { PagePanel } from "@/components/ui/page-panel";
import { Timeline, type TimelineEntry } from "@/components/ui/timeline";
import { useToast } from "@/components/ui/toast";
import {
  formatDisplayDate,
  formatDisplayDateTime,
  getStatusBadgeTone,
} from "@/components/modules/module-shared";

export function CRMInteractionAndTaskPanel({
  orgId,
  entityType,
  entityId,
  interactions,
  tasks,
  canWrite,
  canWriteTasks,
  onReload,
}: {
  orgId: string;
  entityType: "lead" | "deal" | "contact" | "company";
  entityId: string;
  interactions: readonly CRMInteractionRead[];
  tasks: readonly TaskRead[];
  canWrite: boolean;
  canWriteTasks: boolean;
  onReload: () => void;
}) {
  const toast = useToast();

  // Interaction composer state
  const [interactionType, setInteractionType] = useState("call");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [submittingNote, setSubmittingNote] = useState(false);

  // Follow-up task composer state (keeps #ft-title selector intact)
  const [taskTitle, setTaskTitle] = useState("");
  const [taskPriority, setTaskPriority] = useState("medium");
  const [taskDueDate, setTaskDueDate] = useState("");
  const [submittingTask, setSubmittingTask] = useState(false);

  const handleLogInteraction = async (e: FormEvent) => {
    e.preventDefault();
    if (!subject.trim()) return;
    setSubmittingNote(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/crm/${entityType}/${entityId}/interactions`,
        {
          method: "POST",
          body: JSON.stringify({
            interaction_type: interactionType,
            subject: subject.trim(),
            body: body.trim(),
          }),
        }
      );
      setSubject("");
      setBody("");
      toast.success("Activity logged", "Recorded in customer timeline.");
      onReload();
    } catch (err) {
      toast.error(
        "Failed to log activity",
        err instanceof ApiClientError ? err.message : "Request failed."
      );
    } finally {
      setSubmittingNote(false);
    }
  };

  const handleCreateTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    setSubmittingTask(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/crm/${entityType}/${entityId}/tasks`,
        {
          method: "POST",
          body: JSON.stringify({
            title: taskTitle.trim(),
            priority: taskPriority,
            due_at: taskDueDate ? `${taskDueDate}T17:00:00Z` : null,
          }),
        }
      );
      setTaskTitle("");
      setTaskDueDate("");
      toast.success("Follow-up scheduled", "Linked follow-up task created.");
      onReload();
    } catch (err) {
      toast.error(
        "Failed to schedule follow-up",
        err instanceof ApiClientError ? err.message : "Request failed."
      );
    } finally {
      setSubmittingTask(false);
    }
  };

  const timelineEntries: TimelineEntry[] = interactions.map((item) => ({
    id: item.id,
    title: item.subject,
    description: item.body || undefined,
    actor: item.actor_name,
    timestamp: formatDisplayDateTime(item.occurred_at),
    badge: item.interaction_type.replace("_", " "),
    tone:
      item.interaction_type === "call"
        ? "info"
        : item.interaction_type === "meeting"
          ? "accent"
          : item.interaction_type === "follow_up"
            ? "warning"
            : "neutral",
  }));

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <PagePanel
        title="Activity & Interaction Log"
        subtitle="Chronological calls, emails, meetings, and operational notes"
      >
        {canWrite && (
          <form
            onSubmit={handleLogInteraction}
            className="mb-5 space-y-3 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] p-3.5"
          >
            <div className="grid gap-3 sm:grid-cols-3">
              <FormField label="Type" htmlFor="crm-int-type">
                <Select
                  id="crm-int-type"
                  value={interactionType}
                  onChange={(e) => setInteractionType(e.target.value)}
                >
                  <option value="call">Call</option>
                  <option value="email">Email</option>
                  <option value="meeting">Meeting</option>
                  <option value="follow_up">Follow-up</option>
                  <option value="note">Note</option>
                </Select>
              </FormField>
              <div className="sm:col-span-2">
                <FormField label="Subject" htmlFor="crm-int-subject" required>
                  <Input
                    id="crm-int-subject"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Summary of call or email..."
                    required
                  />
                </FormField>
              </div>
            </div>
            <FormField label="Details" htmlFor="crm-int-body">
              <Textarea
                id="crm-int-body"
                rows={2}
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Key outcomes, objections, next steps..."
              />
            </FormField>
            <div className="flex justify-end">
              <Button size="sm" type="submit" loading={submittingNote}>
                Log activity
              </Button>
            </div>
          </form>
        )}

        <Timeline
          entries={timelineEntries}
          emptyLabel="No CRM activities recorded for this record yet."
        />
      </PagePanel>

      <PagePanel
        title="Follow-up Tasks"
        subtitle="Tracked reminders surfaced in CRM overview & Dashboard Attention Center"
      >
        {canWriteTasks && (
          <form
            onSubmit={handleCreateTask}
            className="mb-5 space-y-3 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] p-3.5"
          >
            <FormField label="Follow-up task title" htmlFor="ft-title" required>
              <Input
                id="ft-title"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Send revised commercial proposal..."
                required
              />
            </FormField>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Priority" htmlFor="ft-priority">
                <Select
                  id="ft-priority"
                  value={taskPriority}
                  onChange={(e) => setTaskPriority(e.target.value)}
                >
                  <option value="low">Low</option>
                  <option value="medium">Medium</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </Select>
              </FormField>
              <FormField label="Due date" htmlFor="ft-due">
                <Input
                  id="ft-due"
                  type="date"
                  value={taskDueDate}
                  onChange={(e) => setTaskDueDate(e.target.value)}
                />
              </FormField>
            </div>
            <div className="flex justify-end">
              <Button size="sm" type="submit" loading={submittingTask}>
                Create task
              </Button>
            </div>
          </form>
        )}

        {tasks.length === 0 ? (
          <p className="py-4 text-xs text-[var(--nbos-ink-muted)]">
            No follow-up tasks linked yet.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {tasks.map((task) => (
              <li
                key={task.id}
                className="flex items-center justify-between gap-3 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <Link
                    href={`/app/tasks/${task.id}`}
                    className="nbos-focusable text-xs font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
                  >
                    {task.title}
                  </Link>
                  <p className="mt-0.5 text-[11px] text-[var(--nbos-ink-muted)]">
                    Priority: {task.priority} · Due{" "}
                    {formatDisplayDate(task.due_at)}
                  </p>
                </div>
                <Badge tone={getStatusBadgeTone(task.status)}>
                  {task.status.replace("_", " ")}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </PagePanel>
    </div>
  );
}
