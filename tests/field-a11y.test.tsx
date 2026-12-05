import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Field, Input } from "@/components/ui/field";

const html = (props: { error?: string; hint?: string }, inputProps: Record<string, unknown> = {}) =>
  renderToStaticMarkup(
    <Field label="Email" htmlFor="email" {...props}>
      <Input id="email" name="email" {...inputProps} />
    </Field>,
  );

describe("Field wires its message to the control", () => {
  it("marks the input invalid and points it at the error", () => {
    const out = html({ error: "Enter a valid email address" });
    expect(out).toContain('aria-invalid="true"');
    expect(out).toContain('aria-describedby="email-error"');
    expect(out).toContain('id="email-error"');
  });
  it("points the input at the hint when there is no error", () => {
    const out = html({ hint: "We never share it" });
    expect(out).toContain('aria-describedby="email-hint"');
    expect(out).toContain('id="email-hint"');
    expect(out).not.toContain("aria-invalid");
  });
  it("keeps a description the caller already set", () => {
    const out = html({ error: "Required" }, { "aria-describedby": "extra-help" });
    expect(out).toContain('aria-describedby="extra-help email-error"');
  });
  it("adds nothing when there is nothing to say", () => {
    const out = html({});
    expect(out).not.toContain("aria-describedby");
    expect(out).not.toContain("aria-invalid");
  });
  it("labels the control", () => {
    expect(html({})).toContain('<label for="email"');
  });
});
