// System alerts for admins: stored in public.system_alerts (shown in Settings > System health)
// and, for critical alerts, sent to admins on Telegram.
// deno-lint-ignore-file no-explicit-any
import { appUrl } from "./leads-routing.ts";
import { alertMessage, type AlertSeverity, validChatIds } from "./job-run-result.ts";

export type { AlertSeverity };

export interface AlertInput {
  source: string;
  severity: AlertSeverity;
  title: string;
  detail?: string | null;
}

const NOTIFY_EVERY_MS = 60 * 60 * 1000;

/**
 * Opens an alert, or refreshes the open one with the same source and title (occurrences + 1).
 * `admin` must be a service-role client. Telegram: only for critical alerts, only when
 * TELEGRAM_BOT_TOKEN is set, to admins with a numeric telegram_chat_id, at most once an hour
 * per alert. Never throws: alerting must not break the caller.
 */
export async function raiseAlert(admin: any, input: AlertInput): Promise<{ id: string } | null> {
  try {
    const { data, error } = await admin.rpc("raise_system_alert", {
      _source: input.source,
      _severity: input.severity,
      _title: input.title,
      _detail: input.detail ?? null,
    });
    if (error || !data) {
      console.error("raiseAlert: could not store alert", error?.message ?? "no row");
      return null;
    }
    const alert = (Array.isArray(data) ? data[0] : data) as {
      id: string; severity: AlertSeverity; occurrences: number; detail: string | null;
    };
    if (alert.severity === "critical") await notifyAdmins(admin, alert.id, { ...input, ...alert });
    return { id: alert.id };
  } catch (e) {
    console.error("raiseAlert failed", e instanceof Error ? e.message : "unknown error");
    return null;
  }
}

async function notifyAdmins(
  admin: any,
  alertId: string,
  alert: AlertInput & { severity: AlertSeverity; occurrences: number },
): Promise<void> {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!token) return;

  // Claim the hourly slot first, so concurrent runs send one message between them.
  const cutoff = new Date(Date.now() - NOTIFY_EVERY_MS).toISOString();
  const { data: claimed, error: claimErr } = await admin
    .from("system_alerts")
    .update({ last_notified_at: new Date().toISOString() })
    .eq("id", alertId)
    .or(`last_notified_at.is.null,last_notified_at.lt.${cutoff}`)
    .select("id");
  if (claimErr || !claimed?.length) return;

  const { data: roles } = await admin.from("user_roles").select("user_id").eq("role", "admin");
  const adminIds = (roles ?? []).map((r: { user_id: string }) => r.user_id);
  if (!adminIds.length) return;
  const { data: profiles } = await admin.from("profiles").select("telegram_chat_id").in("id", adminIds);
  const chatIds = validChatIds((profiles ?? []).map((p: { telegram_chat_id: string | null }) => p.telegram_chat_id));
  if (!chatIds.length) return;

  const text = alertMessage(alert, `${appUrl()}/settings/system-health`);
  await Promise.all(
    chatIds.map(async (chatId) => {
      try {
        const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
        });
        if (!res.ok) console.error("raiseAlert: Telegram send failed", res.status);
      } catch (e) {
        console.error("raiseAlert: Telegram send failed", e instanceof Error ? e.message : "unknown error");
      }
    }),
  );
}
