// Telegram alert for a new or re-enquiring inbound lead: every admin plus the assigned agent.
// Shared by receive-meta-lead and the portal lead intake. Logs carry no customer data.
// deno-lint-ignore-file no-explicit-any
import type { LeadAlert } from "./lead-alert.ts";
import { leadUrl } from "./leads-routing.ts";

export type { LeadAlert } from "./lead-alert.ts";

/** Escape special characters for Telegram MarkdownV2. */
export function escapeTelegramMarkdown(text: string): string {
  return text.replace(/([_*\[\]()~`>#+\-=|{}.!\\])/g, "\\$1");
}

export async function sendNewLeadTelegram(supabaseAdmin: any, lead: LeadAlert, logTag: string): Promise<void> {
  const telegramBotToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
  if (!telegramBotToken) return;

  try {
    const leadLink = leadUrl(lead.id);
    const heading = lead.heading ?? "New Lead Received";

    // Notify every admin, plus the agent the lead was assigned to
    const { data: adminRoles } = await supabaseAdmin.from("user_roles").select("user_id").eq("role", "admin");

    const chatIds = new Set<string>();
    const recipientIds: string[] = (adminRoles || []).map((r: any) => r.user_id);
    if (lead.assigned_to) recipientIds.push(lead.assigned_to);

    if (recipientIds.length > 0) {
      const { data: profiles } = await supabaseAdmin.from("profiles").select("telegram_chat_id").in("id", recipientIds);
      profiles?.forEach((profile: any) => {
        const cid = profile.telegram_chat_id?.trim();
        if (cid && /^-?\d+$/.test(cid)) chatIds.add(cid);
      });
    }

    if (chatIds.size === 0) {
      console.log(`[${logTag}] No Telegram chat IDs found for recipients`);
      return;
    }

    const phoneText = lead.phone || "(none, email only)";
    let message = `🆕 *${escapeTelegramMarkdown(heading)}*\n\n*Name:* ${escapeTelegramMarkdown(lead.full_name)}\n*Phone:* ${
      escapeTelegramMarkdown(phoneText)
    }\n*Source:* ${escapeTelegramMarkdown(lead.source)}`;
    if (lead.source_campaign) message += `\n*Campaign:* ${escapeTelegramMarkdown(lead.source_campaign)}`;
    message += `\n\n[👤 View Lead](${leadLink})`;

    for (const chatId of chatIds) {
      try {
        const response = await fetch(`https://api.telegram.org/bot${telegramBotToken}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chat_id: chatId, text: message, parse_mode: "MarkdownV2", disable_web_page_preview: true }),
        });
        const result = await response.json().catch(() => null);
        if (!response.ok || !result?.ok) {
          console.error(`[${logTag}] Telegram failed:`, { chatId, error: result?.description });
          // Fallback plain text
          const plainMsg = `🆕 ${heading}\n\nName: ${lead.full_name}\nPhone: ${phoneText}\nSource: ${lead.source}${
            lead.source_campaign ? `\nCampaign: ${lead.source_campaign}` : ""
          }\n\n👤 View Lead: ${leadLink}`;
          await fetch(`https://api.telegram.org/bot${telegramBotToken}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: chatId, text: plainMsg }),
          });
        } else {
          console.log(`[${logTag}] Telegram sent to ${chatId}`);
        }
      } catch (tgErr) {
        console.error(`[${logTag}] Telegram error:`, chatId, String(tgErr));
      }
    }
  } catch (err) {
    console.error(`[${logTag}] Telegram notification error:`, String(err));
  }
}
