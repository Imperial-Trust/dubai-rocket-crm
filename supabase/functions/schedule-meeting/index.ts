import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { checkLeadAccess } from "../_shared/auth.ts";
import { Resend } from "https://esm.sh/resend@2.0.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface MeetingRequest {
  leadId: string;
  /** ISO timestamp of the meeting start, built in the browser. Preferred over meetingDate + meetingTime. */
  meetingAt?: string;
  agentName: string;
  meetingDate: string; // ISO string
  meetingTime: string;
  withReminder: boolean;
  message: string;
  zoomLink?: string;
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      {
        global: {
          headers: { Authorization: req.headers.get("Authorization")! },
        },
      }
    );

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    const {
      data: { user },
      error: authError,
    } = await supabaseClient.auth.getUser();

    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const body: MeetingRequest = await req.json();
    console.log("Schedule meeting request:", { leadId: body.leadId, meetingDate: body.meetingDate });

    const denied = await checkLeadAccess({ ok: true, userId: user.id, isService: false }, body.leadId, corsHeaders);
    if (denied) return denied;

    // Get lead details
    const { data: lead, error: leadError } = await supabaseAdmin
      .from("leads")
      .select("full_name, phone, email")
      .eq("id", body.leadId)
      .maybeSingle();

    if (leadError || !lead) {
      return new Response(JSON.stringify({ error: "Lead not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    // Work out the meeting instant. Preferred: meetingAt, an ISO timestamp built in the
    // browser. Fallback for older clients: take the calendar day of meetingDate in Dubai
    // and the HH:MM of meetingTime as Dubai time (UTC+4, no daylight saving). The old code
    // called setHours() on a server running in UTC, storing meetings ~20 hours early.
    let meetingDateTime: Date;
    if (body.meetingAt) {
      meetingDateTime = new Date(body.meetingAt);
    } else {
      const dubaiDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dubai" })
        .format(new Date(body.meetingDate));
      const [hours, minutes] = String(body.meetingTime ?? "").split(":").map(Number);
      const hh = String(hours).padStart(2, "0");
      const mm = String(minutes).padStart(2, "0");
      meetingDateTime = new Date(`${dubaiDay}T${hh}:${mm}:00+04:00`);
    }
    if (Number.isNaN(meetingDateTime.getTime())) {
      return new Response(JSON.stringify({ error: "Invalid meeting date or time" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    // Create meeting record
    const { data: meeting, error: meetingError } = await supabaseAdmin
      .from("meetings")
      .insert({
        lead_id: body.leadId,
        created_by: user.id,
        agent_name: body.agentName,
        meeting_date: meetingDateTime.toISOString(),
        zoom_link: body.zoomLink || null,
        message: body.message,
        with_reminder: body.withReminder,
        status: "scheduled",
      })
      .select()
      .single();

    if (meetingError) {
      console.error("Error creating meeting:", meetingError);
      return new Response(JSON.stringify({ error: meetingError.message }), {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    // If reminders enabled, create reminder records
    if (body.withReminder) {
      const reminderIntervals = [
        { label: "24h", minutes: 24 * 60 },
        { label: "60min", minutes: 60 },
      ];

      const reminders = [];
      for (const interval of reminderIntervals) {
        const remindAt = new Date(meetingDateTime.getTime() - interval.minutes * 60 * 1000);
        // Only schedule if remind time is in the future
        if (remindAt > new Date()) {
          reminders.push({
            meeting_id: meeting.id,
            reminder_type: "email",
            remind_at: remindAt.toISOString(),
            interval_label: interval.label,
            status: "pending",
          });
        }
      }

      if (reminders.length > 0) {
        const { error: reminderError } = await supabaseAdmin
          .from("meeting_reminders")
          .insert(reminders);

        if (reminderError) {
          console.error("Error creating reminders:", reminderError);
        }
      }
    }

    // Send initial confirmation email if lead has email
    if (lead.email) {
      try {
        const resend = new Resend(Deno.env.get("RESEND_API_KEY"));
        const zoomSection = body.zoomLink
          ? `<p><strong>Meeting Link:</strong> <a href="${body.zoomLink}">${body.zoomLink}</a></p>`
          : "";

        await resend.emails.send({
          from: `Imperial Trust <noreply@imperialtrust.ae>`,
          to: [lead.email],
          subject: `Meeting Scheduled - ${new Intl.DateTimeFormat("en-US", {
            dateStyle: "full",
            timeStyle: "short",
          }).format(meetingDateTime)}`,
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
              <h2 style="color: #1a1a2e;">📅 Meeting Confirmation</h2>
              <p>${body.message}</p>
              <div style="background: #f8f9fa; padding: 16px; border-radius: 8px; margin: 16px 0;">
                <p><strong>Date:</strong> ${new Intl.DateTimeFormat("en-US", {
                  dateStyle: "full",
                }).format(meetingDateTime)}</p>
                <p><strong>Time:</strong> ${body.meetingTime}</p>
                ${zoomSection}
              </div>
              <p style="color: #666;">If you need to reschedule, please reply to this email.</p>
            </div>
          `,
        } as any);

        // Store email record
        await supabaseAdmin.from("emails").insert({
          lead_id: body.leadId,
          from_address: "noreply@imperialtrust.ae",
          from_name: "Imperial Trust",
          to_address: lead.email,
          subject: `Meeting Scheduled`,
          body_html: body.message,
          direction: "outbound",
          status: "sent",
          sent_by: user.id,
        });
      } catch (emailError) {
        console.error("Error sending confirmation email:", emailError);
      }
    }

    // SMS disabled: meeting confirmations and reminders are email-only.

    // Log activity
    await supabaseAdmin.from("activities").insert({
      lead_id: body.leadId,
      type: "meeting",
      title: `Meeting Scheduled`,
      body: `Meeting scheduled for ${new Intl.DateTimeFormat("en-US", {
        dateStyle: "full",
        timeStyle: "short",
      }).format(meetingDateTime)}${body.zoomLink ? ` (Zoom: ${body.zoomLink})` : ""}`,
      completed: false,
      created_by: user.id,
      created_by_type: "Human",
      due_date: meetingDateTime.toISOString(),
      metadata: { meeting_id: meeting.id, zoom_link: body.zoomLink || null },
    });

    return new Response(
      JSON.stringify({ success: true, meetingId: meeting.id }),
      {
        status: 200,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      }
    );
  } catch (error: any) {
    console.error("Error scheduling meeting:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
});
