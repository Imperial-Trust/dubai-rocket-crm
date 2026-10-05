import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    // Find pending reminders that are due
    const { data: dueReminders, error: fetchError } = await supabaseAdmin
      .from("meeting_reminders")
      .select(`
        *,
        meeting:meetings(
          id, lead_id, agent_name, meeting_date, zoom_link, message, status,
          lead:leads(full_name, phone, email)
        )
      `)
      .eq("status", "pending")
      .lte("remind_at", new Date().toISOString())
      .limit(50);

    if (fetchError) {
      console.error("Error fetching reminders:", fetchError);
      throw fetchError;
    }

    if (!dueReminders || dueReminders.length === 0) {
      return new Response(JSON.stringify({ processed: 0 }), {
        status: 200,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    let sent = 0;
    let failed = 0;

    for (const reminder of dueReminders) {
      const meeting = reminder.meeting as any;
      if (!meeting || meeting.status === "cancelled") {
        // Mark as cancelled if meeting was cancelled
        await supabaseAdmin
          .from("meeting_reminders")
          .update({ status: "cancelled" })
          .eq("id", reminder.id);
        continue;
      }

      const lead = meeting.lead as any;
      // Never retry: claim the reminder first so it can only ever be sent once.
      const { data: claimed } = await supabaseAdmin
        .from("meeting_reminders")
        .update({ status: "processing" })
        .eq("id", reminder.id)
        .eq("status", "pending")
        .select("id");
      if (!claimed?.length) continue;

      // Skip stale reminders (more than 1 hour overdue) or missing lead/meeting already passed
      const overdueMs = Date.now() - new Date(reminder.remind_at).getTime();
      if (!lead || overdueMs > 60 * 60 * 1000 || new Date(meeting.meeting_date).getTime() < Date.now()) {
        await supabaseAdmin.from("meeting_reminders").update({ status: "cancelled" }).eq("id", reminder.id);
        continue;
      }

      const meetingDate = new Date(meeting.meeting_date);
      const formattedDate = new Intl.DateTimeFormat("en-US", {
        dateStyle: "full",
        timeStyle: "short",
      }).format(meetingDate);

      const reminderText = `Reminder: Your meeting with ${meeting.agent_name} is ${reminder.interval_label === "24h" ? "tomorrow" : `in ${reminder.interval_label}`} (${formattedDate}).${meeting.zoom_link ? `\nJoin: ${meeting.zoom_link}` : ""}`;

      try {
        // Send SMS
        if (lead.phone && reminder.reminder_type === "sms") {
          const accountSid = Deno.env.get("TWILIO_ACCOUNT_SID");
          const authToken = Deno.env.get("TWILIO_AUTH_TOKEN");
          const fromNumber = Deno.env.get("TWILIO_PHONE_NUMBER");

          if (accountSid && authToken && fromNumber) {
            const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
            const smsResponse = await fetch(twilioUrl, {
              method: "POST",
              headers: {
                Authorization: `Basic ${btoa(`${accountSid}:${authToken}`)}`,
                "Content-Type": "application/x-www-form-urlencoded",
              },
              body: new URLSearchParams({
                To: lead.phone,
                From: fromNumber,
                Body: reminderText,
              }),
            });

            if (!smsResponse.ok) {
              console.error(`SMS failed for reminder ${reminder.id}:`, await smsResponse.text());
              await supabaseAdmin.from("meeting_reminders").update({ status: "failed" }).eq("id", reminder.id);
              failed++;
              continue;
            }
          }
        }

        // Mark as sent
        await supabaseAdmin
          .from("meeting_reminders")
          .update({ status: "sent", sent_at: new Date().toISOString() })
          .eq("id", reminder.id);

        sent++;
      } catch (sendError) {
        console.error(`Error processing reminder ${reminder.id}:`, sendError);
        await supabaseAdmin.from("meeting_reminders").update({ status: "failed" }).eq("id", reminder.id);
        failed++;
      }
    }

    return new Response(
      JSON.stringify({ processed: dueReminders.length, sent, failed }),
      {
        status: 200,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  } catch (error: any) {
    console.error("Error processing meeting reminders:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
});
