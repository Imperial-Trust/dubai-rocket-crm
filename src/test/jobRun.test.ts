import { describe, expect, it } from "vitest";
import { alertMessage, failureSeverity, runOutcome, validChatIds } from "../../supabase/functions/_shared/job-run-result";

describe("runOutcome", () => {
  it("records a 2xx response as ok with its JSON as the summary", () => {
    expect(runOutcome(200, { processed: 3, sent: 2 }, null, null)).toEqual({
      status: "ok",
      summary: { processed: 3, sent: 2 },
      error: null,
    });
  });

  it("treats 4xx as ok (not a job failure) and ignores non-object bodies", () => {
    expect(runOutcome(409, ["x"], null, null)).toEqual({ status: "ok", summary: null, error: null });
  });

  it("uses the thrown error first and drops the summary", () => {
    expect(runOutcome(500, { error: "from body" }, "boom", "reported")).toEqual({ status: "error", summary: null, error: "boom" });
  });

  it("falls back to the reported error, then the body's error, then the status", () => {
    expect(runOutcome(500, { success: false }, null, "Twilio down").error).toBe("Twilio down");
    expect(runOutcome(500, { error: "lock unavailable" }, null, null).error).toBe("lock unavailable");
    expect(runOutcome(503, null, null, null).error).toBe("HTTP 503");
  });

  it("caps long error messages", () => {
    expect(runOutcome(500, null, "x".repeat(5000), null).error).toHaveLength(2000);
  });
});

describe("failureSeverity", () => {
  it("is critical only after three failed runs in a row", () => {
    expect(failureSeverity(["error"])).toBe("warning");
    expect(failureSeverity(["error", "error", "ok"])).toBe("warning");
    expect(failureSeverity(["error", "error", "error"])).toBe("critical");
  });
});

describe("validChatIds", () => {
  it("keeps numeric ids (groups are negative) once each", () => {
    expect(validChatIds([" 123 ", "-100456", "@handle", null, "123", ""])).toEqual(["123", "-100456"]);
  });
});

describe("alertMessage", () => {
  it("names the job, the problem and links to System health", () => {
    const text = alertMessage(
      { source: "process-email-queue", severity: "critical", title: "Job run failed", detail: "timeout", occurrences: 4 },
      "https://crm.example/settings/system-health",
    );
    expect(text).toBe(
      "[CRITICAL] process-email-queue: Job run failed\ntimeout\nSeen 4 times.\nSystem health: https://crm.example/settings/system-health",
    );
  });
});
