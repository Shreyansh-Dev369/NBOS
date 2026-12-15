import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input } from "@/components/ui/form-field";

describe("NBOS Design System Primitives", () => {
  it("renders Button with loading state and prevents clicks while loading", () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Save configuration
      </Button>
    );
    const btn = screen.getByRole("button", { name: /save configuration/i });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("renders FormField error alert state cleanly", () => {
    render(
      <FormField label="Workspace Slug" htmlFor="slug" error="Slug already exists">
        <Input id="slug" defaultValue="acme" />
      </FormField>
    );
    expect(screen.getByLabelText(/workspace slug/i)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Slug already exists");
  });

  it("renders DataTable empty state when no rows exist", () => {
    render(
      <DataTable
        columns={[{ key: "name", header: "Name", render: () => "x" }]}
        rows={[]}
        rowKey={() => "1"}
        emptyTitle="No records yet"
        emptyDescription="Create a record to begin."
      />
    );
    expect(screen.getByText("No records yet")).toBeInTheDocument();
    expect(screen.getByText("Create a record to begin.")).toBeInTheDocument();
  });

  it("closes Dialog when Escape key is pressed", () => {
    const onClose = vi.fn();
    render(
      <Dialog open title="Disable module" onClose={onClose}>
        <p>Confirm disabling CRM</p>
      </Dialog>
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
