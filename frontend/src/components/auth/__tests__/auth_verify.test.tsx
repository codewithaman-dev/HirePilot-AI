// @vitest-environment happy-dom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { PasswordInput } from "@/components/auth/password-input";
import VerifyEmailPage, { metadata } from "@/app/verify-email/page";

describe("Phase 6 auth primitives & verify-email page", () => {
  it("toggles password visibility with accessible label and aria-pressed", async () => {
    const user = userEvent.setup();
    render(<PasswordInput id="pw" aria-label="Password" defaultValue="secret123" />);

    const input = screen.getByLabelText("Password");
    const toggle = screen.getByRole("button", { name: "Show password" });
    expect(input).toHaveAttribute("type", "password");
    expect(toggle).toHaveAttribute("aria-pressed", "false");

    await user.click(toggle);
    expect(input).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
  });

  it("exports noindex metadata and renders single h1 with login/signup links on /verify-email", () => {
    expect(metadata.robots).toEqual({ index: false, follow: false });

    render(<VerifyEmailPage />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Continue to sign in" })).toHaveAttribute(
      "href",
      "/login"
    );
    expect(screen.getByRole("link", { name: "Back to create account" })).toHaveAttribute(
      "href",
      "/signup"
    );
  });
});
