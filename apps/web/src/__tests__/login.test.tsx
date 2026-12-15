import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import LoginPage from "@/app/login/page";

const mockPush = vi.fn();
const mockApplySession = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ applyAuthSession: mockApplySession }),
}));

vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>(
    "@/lib/api-client"
  );
  return {
    ...actual,
    apiFetch: vi.fn().mockRejectedValue(
      new actual.ApiClientError("Invalid email or password.", { status: 401 })
    ),
  };
});

describe("LoginPage", () => {
  it("surfaces server authentication errors cleanly", async () => {
    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText(/work email/i), {
      target: { value: "user@company.com" },
    });
    fireEvent.change(screen.getByLabelText(/password/i), {
      target: { value: "WrongPassword123" },
    });
    fireEvent.click(screen.getByRole("button", { name: /sign in to workspace/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Invalid email or password."
      );
    });
    expect(mockPush).not.toHaveBeenCalled();
  });
});
