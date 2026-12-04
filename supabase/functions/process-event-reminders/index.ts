import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { requireCronOrUser } from "../_shared/guards.ts";
import { withJobRun } from "../_shared/job-run.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  // Only the scheduler, an internal call or a signed-in user may run this job.
  const denied = await requireCronOrUser(req, corsHeaders, "event_reminder_cron");
  if (denied) return denied;

  return await withJobRun("process-event-reminders", async () => {
    try {
      const supabaseAdmin = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
      );

      // Fetch due reminders
      const { data: reminders, error } = await supabaseAdmin
        .from("calendar_event_reminders")
        .select(`
          id, event_id, remind_at, reminder_offset, channel, status,
          event:calendar_events(id, title, event_date, event_time, notes, url, created_by)
        `)
        .eq("status", "pending")
        .lte("remind_at", new Date().toISOString())
        .limit(50);

      if (error) throw error;
      if (!reminders || reminders.length === 0) {
        return new Response(JSON.stringify({ processed: 0 }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      let sent = 0;
      let failed = 0;

      for (const reminder of reminders) {
        try {
          const event = reminder.event as any;
          if (!event) {
            await supabaseAdmin
              .from("calendar_event_reminders")
              .update({ status: "cancelled" })
              .eq("id", reminder.id);
            continue;
          }

          // Get user profile for contact info
          const { data: profile } = await supabaseAdmin
            .from("profiles")
            .select("full_name, email, personal_email, phone")
            .eq("id", event.created_by)
            .single();

          if (!profile) {
            console.log(`No profile found for user ${event.created_by}`);
            failed++;
            continue;
          }

          const eventDateTime = `${event.event_date} at ${event.event_time?.slice(0, 5)}`;
          const message = `🔔 Reminder: ${event.title}\n📅 ${eventDateTime}${event.notes ? `\n📝 ${event.notes}` : ''}${event.url ? `\n🔗 ${event.url}` : ''}`;

          if (reminder.channel === "email") {
            const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
            if (RESEND_API_KEY) {
              const toEmail = profile.personal_email || profile.email;
              const res = await fetch("https://api.resend.com/emails", {
                method: "POST",
                headers: {
                  Authorization: `Bearer ${RESEND_API_KEY}`,
                  "Content-Type": "application/json",
                },
                body: JSON.stringify({
                  from: "CRM Calendar <notifications@imperialtrust.ae>",
                  to: [toEmail],
                  subject: `⏰ Reminder: ${event.title}`,
                  html: `
                    <div style="font-family:sans-serif;padding:20px;">
                      <h2>🔔 Event Reminder</h2>
                      <h3>${event.title}</h3>
                      <p><strong>📅 Date:</strong> ${event.event_date}</p>
                      <p><strong>🕐 Time:</strong> ${event.event_time?.slice(0, 5)}</p>
                      ${event.notes ? `<p><strong>📝 Notes:</strong> ${event.notes}</p>` : ''}
                      ${event.url ? `<p><a href="${event.url}">🔗 Open Link</a></p>` : ''}
                    </div>
                  `,
                }),
              });
              if (!res.ok) {
                console.error(`Resend failed for reminder ${reminder.id}:`, await res.text());
                failed++;
                continue;
              }
            }
          } else if (reminder.channel === "telegram") {
            const TELEGRAM_BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN");
            if (TELEGRAM_BOT_TOKEN) {
              // Get telegram_chat_id from profiles (we'll use the user's personal chat)
              const { data: profileWithTelegram } = await supabaseAdmin
                .from("profiles")
                .select("*")
                .eq("id", event.created_by)
                .single();

              // Try to find telegram_chat_id - it may be stored as a custom field
              // For now, send to admin group as fallback
              const chatId = (profileWithTelegram as any)?.telegram_chat_id;
              if (chatId) {
                const res = await fetch(
                  `https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`,
                  {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      chat_id: chatId,
                      text: message,
                      parse_mode: "HTML",
                    }),
                  }
                );
                if (!res.ok) {
                  console.error(`Telegram failed for reminder ${reminder.id}:`, await res.text());
                  failed++;
                  continue;
                }
              } else {
                console.log(`No telegram_chat_id for user ${event.created_by}, skipping telegram reminder`);
              }
            }
          }

          // Mark as sent
          await supabaseAdmin
            .from("calendar_event_reminders")
            .update({ status: "sent", sent_at: new Date().toISOString() })
            .eq("id", reminder.id);
          sent++;
        } catch (err) {
          console.error(`Error processing reminder ${reminder.id}:`, err);
          failed++;
        }
      }

      return new Response(
        JSON.stringify({ processed: reminders.length, sent, failed }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    } catch (err) {
      console.error("Error:", err);
      return new Response(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
  }, corsHeaders);
});
