import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { checkRole } from "../_shared/auth.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const VALID_SOURCES = ["Meta", "Google", "TikTok", "Referral", "Website", "WhatsApp", "Other"];
const ALLOWED_FIELDS = new Set([
  "full_name", "phone", "email", "nationality", "language", "purpose",
  "preferred_area", "preferred_unit_type", "lead_notes",
]);

interface ImportRequest {
  rows: Record<string, string>[];
  columnMapping: Record<string, string>; // { fileColumn: leadField }
  importId: string;
  action: "save_as_leads" | "preview_only";
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseClient = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      { global: { headers: { Authorization: req.headers.get("Authorization")! } } }
    );

    const { data: { user }, error: authError } = await supabaseClient.auth.getUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    );

    // Bulk-creating leads is an admin or manager task.
    const denied = await checkRole({ ok: true, userId: user.id, isService: false }, ["admin", "manager"], corsHeaders);
    if (denied) return denied;

    const body: ImportRequest = await req.json();
    const { rows, columnMapping, importId, action } = body;

    if (action === "preview_only") {
      // Just return mapped data preview
      const mapped = rows.slice(0, 10).map(row => {
        const lead: Record<string, string> = {};
        for (const [fileCol, leadField] of Object.entries(columnMapping)) {
          if (leadField && row[fileCol]) {
            lead[leadField] = row[fileCol];
          }
        }
        return lead;
      });
      return new Response(JSON.stringify({ preview: mapped }), {
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    // Process and save as leads
    let newLeads = 0;
    let duplicates = 0;
    let errors = 0;
    const errorLog: any[] = [];

    for (let i = 0; i < rows.length; i++) {
      try {
        const row = rows[i];
        const lead: Record<string, any> = {
          source: "Other",
          status: "New",
          created_by: user.id,
          assigned_to: null,
          created_at: new Date().toISOString(),
        };
        const customNotes: string[] = [];

        for (const [fileCol, leadField] of Object.entries(columnMapping)) {
          if (!leadField || leadField === "skip") continue;
          const value = String(row[fileCol] ?? "").trim();
          if (!value) continue;

          if (leadField === "budget_min" || leadField === "budget_max" || leadField === "budget") {
            const n = parseFloat(value.replace(/[^0-9.]/g, ""));
            if (!isNaN(n)) lead[leadField === "budget" ? "budget_max" : leadField] = n;
          } else if (leadField === "tags") {
            lead.tags = value.split(",").map((t: string) => t.trim()).filter(Boolean);
          } else if (leadField === "source") {
            const match = VALID_SOURCES.find((s) => s.toLowerCase() === value.toLowerCase());
            lead.source = match ?? "Other";
            if (!match) lead.source_campaign = value;
          } else if (leadField === "custom_note") {
            customNotes.push(`${fileCol}: ${value}`);
          } else if (ALLOWED_FIELDS.has(leadField)) {
            lead[leadField] = value;
          }
        }
        if (customNotes.length) {
          lead.lead_notes = [lead.lead_notes, ...customNotes].filter(Boolean).join("\n");
        }

        // Validate required fields
        if (!lead.full_name) {
          errors++;
          errorLog.push({ row: i + 2, error: "Missing name" });
          continue;
        }
        if (!lead.phone) {
          errors++;
          errorLog.push({ row: i + 2, error: "Missing phone" });
          continue;
        }
        const digits = String(lead.phone).replace(/[^0-9]/g, "");
        if (digits.length < 7 || digits.length > 15) {
          errors++;
          errorLog.push({ row: i + 2, error: `Invalid phone "${lead.phone}"` });
          continue;
        }

        // Check for duplicate by phone
        const { data: existing } = await supabaseAdmin
          .from("leads")
          .select("id")
          .eq("phone", lead.phone)
          .limit(1)
          .maybeSingle();

        if (existing) {
          duplicates++;
          errorLog.push({ row: i + 2, error: `Duplicate phone ${lead.phone} (already in CRM)` });
          continue;
        }

        const { error: insertError } = await supabaseAdmin
          .from("leads")
          .insert(lead);

        if (insertError) {
          errors++;
          errorLog.push({ row: i + 2, error: insertError.message });
        } else {
          newLeads++;
        }
      } catch (err: any) {
        errors++;
        errorLog.push({ row: i + 2, error: err.message });
      }

      // Update progress every 10 rows
      if (i % 10 === 0) {
        await supabaseAdmin
          .from("contact_imports")
          .update({
            processed_rows: i + 1,
            new_leads_created: newLeads,
            duplicates_skipped: duplicates,
            errors,
          })
          .eq("id", importId);
      }
    }

    // Final update
    await supabaseAdmin
      .from("contact_imports")
      .update({
        status: "completed",
        processed_rows: rows.length,
        new_leads_created: newLeads,
        duplicates_skipped: duplicates,
        errors,
        error_log: errorLog,
      })
      .eq("id", importId);

    return new Response(
      JSON.stringify({ success: true, newLeads, duplicates, errors, errorLog: errorLog.slice(0, 500) }),
      { headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  } catch (error: any) {
    console.error("Import error:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
});
