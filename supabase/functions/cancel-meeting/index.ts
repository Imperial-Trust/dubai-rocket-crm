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

    const { meetingId } = await req.json();

    if (!meetingId) {
      return new Response(JSON.stringify({ error: "meetingId required" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    // Cancel the meeting
    const { error: updateError } = await supabaseAdmin
      .from("meetings")
      .update({
        status: "cancelled",
        cancelled_at: new Date().toISOString(),
      })
      .eq("id", meetingId);

    if (updateError) {
      throw updateError;
    }

    // Cancel all pending reminders
    const { error: reminderError } = await supabaseAdmin
      .from("meeting_reminders")
      .update({ status: "cancelled" })
      .eq("meeting_id", meetingId)
      .eq("status", "pending");

    if (reminderError) {
      console.error("Error cancelling reminders:", reminderError);
    }

    // Get meeting details for activity log
    const { data: meeting } = await supabaseAdmin
      .from("meetings")
      .select("lead_id, meeting_date, agent_name")
      .eq("id", meetingId)
      .maybeSingle();

    if (meeting?.lead_id) {
      await supabaseAdmin.from("activities").insert({
        lead_id: meeting.lead_id,
        type: "meeting",
        title: "Meeting Cancelled",
        body: `Meeting with ${meeting.agent_name} on ${new Intl.DateTimeFormat("en-US", { dateStyle: "full" }).format(new Date(meeting.meeting_date))} has been cancelled.`,
        completed: true,
        created_by: user.id,
        created_by_type: "Human",
      });
    }

    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (error: any) {
    console.error("Error cancelling meeting:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
});
