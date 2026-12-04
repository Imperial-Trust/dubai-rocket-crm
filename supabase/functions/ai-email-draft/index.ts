import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { checkLeadAccess } from "../_shared/auth.ts";
import { OPENAI_API, OPENAI_FAST_MODEL, FAST_MODEL_OPTIONS, openaiApiKey } from "../_shared/openai.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface DraftRequest {
  leadId: string;
  action: "draft" | "rewrite" | "subject_lines";
  context?: string; // additional user instructions
  existingContent?: string; // for rewrite
  tone?: "professional" | "friendly" | "casual" | "urgent";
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

    const body: DraftRequest = await req.json();
    const { leadId, action, context, existingContent, tone = "professional" } = body;

    const denied = await checkLeadAccess({ ok: true, userId: user.id, isService: false }, leadId, corsHeaders);
    if (denied) return denied;

    // Fetch lead with full context
    const { data: lead } = await supabaseAdmin
      .from("leads")
      .select("*")
      .eq("id", leadId)
      .maybeSingle();

    if (!lead) {
      return new Response(JSON.stringify({ error: "Lead not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    // Fetch recent activities
    const { data: activities } = await supabaseAdmin
      .from("activities")
      .select("type, title, body, created_at")
      .eq("lead_id", leadId)
      .order("created_at", { ascending: false })
      .limit(10);

    // Fetch recent emails
    const { data: emails } = await supabaseAdmin
      .from("emails")
      .select("subject, body_text, direction, created_at")
      .eq("lead_id", leadId)
      .order("created_at", { ascending: false })
      .limit(5);

    // Fetch matching properties
    let properties: any[] = [];
    const { data: allProperties } = await supabaseAdmin
      .from("properties" as any)
      .select("*")
      .eq("status", "active")
      .limit(20);
    
    if (allProperties) {
      // Filter properties matching lead preferences
      properties = (allProperties as any[]).filter((p: any) => {
        if (lead.preferred_area && p.location && p.location.toLowerCase().includes(lead.preferred_area.toLowerCase())) return true;
        if (lead.preferred_unit_type && p.unit_type && p.unit_type.toLowerCase().includes(lead.preferred_unit_type.toLowerCase())) return true;
        if (lead.budget_max && p.starting_price && p.starting_price <= lead.budget_max) return true;
        return false;
      }).slice(0, 5);

      // If no matches, take top 3
      if (properties.length === 0) properties = (allProperties as any[]).slice(0, 3);
    }

    // Build context for AI
    const leadContext = `
LEAD PROFILE:
- Name: ${lead.full_name}
- Status: ${lead.status}
- Temperature: ${lead.temperature || 'Unknown'}
- Budget: ${lead.budget_min ? `AED ${lead.budget_min.toLocaleString()}` : '?'} - ${lead.budget_max ? `AED ${lead.budget_max.toLocaleString()}` : '?'}
- Purpose: ${lead.purpose || 'Unknown'}
- Preferred Area: ${lead.preferred_area || 'Not specified'}
- Preferred Unit Type: ${lead.preferred_unit_type || 'Not specified'}
- Nationality: ${lead.nationality || 'Unknown'}
- Language: ${lead.language || 'English'}
- Source: ${lead.source}
- Notes: ${lead.lead_notes || 'None'}

RECENT ACTIVITIES:
${activities?.map(a => `- [${a.type}] ${a.title} (${a.created_at})`).join('\n') || 'None'}

RECENT EMAILS:
${emails?.map(e => `- [${e.direction}] ${e.subject}: ${e.body_text?.substring(0, 200) || 'No text'}`).join('\n') || 'None'}

MATCHING PROPERTIES:
${properties.map((p: any) => `- ${p.project_name} by ${p.developer || '?'} | ${p.location || '?'} | ${p.unit_type || '?'} | AED ${(p.starting_price || 0).toLocaleString()} | Handover: ${p.handover_date || '?'}`).join('\n') || 'No matching properties'}
`.trim();

    let systemPrompt = "";
    let userPrompt = "";

    if (action === "draft") {
      systemPrompt = `You are a senior real estate sales consultant at Imperial Trust, a luxury real estate firm in Dubai, UAE. Write personalized, ${tone} emails to leads based on their profile and history. Keep emails concise but compelling. Include relevant property suggestions when available. Always maintain a professional tone befitting luxury real estate. Write in the lead's preferred language if specified.`;
      userPrompt = `Based on this lead's context, draft a personalized email.\n\n${leadContext}\n\n${context ? `ADDITIONAL INSTRUCTIONS: ${context}` : ''}\n\nRespond with a JSON object: { "subject": "...", "html": "<div>...</div>" }`;
    } else if (action === "rewrite") {
      systemPrompt = `You are an expert email copywriter for luxury real estate. Rewrite the given email with a ${tone} tone while preserving the core message. Improve clarity, engagement, and call-to-action.`;
      userPrompt = `Rewrite this email with a ${tone} tone:\n\n${existingContent}\n\nLead context:\n${leadContext}\n\n${context ? `INSTRUCTIONS: ${context}` : ''}\n\nRespond with a JSON object: { "subject": "...", "html": "<div>...</div>" }`;
    } else if (action === "subject_lines") {
      systemPrompt = `You are an email marketing expert for luxury real estate. Generate compelling, personalized subject lines that maximize open rates. Keep them under 60 characters.`;
      userPrompt = `Generate 5 subject line options for an email to this lead:\n\n${leadContext}\n\n${context ? `EMAIL TOPIC: ${context}` : ''}\n\nRespond with a JSON object: { "subject_lines": ["...", "...", "...", "...", "..."] }`;
    }

    const aiResponse = await fetch(`${OPENAI_API}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${openaiApiKey()}`,
      },
      body: JSON.stringify({
        model: OPENAI_FAST_MODEL,
        ...FAST_MODEL_OPTIONS,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
    });

    if (!aiResponse.ok) {
      const errText = await aiResponse.text();
      console.error("AI API error:", errText);
      throw new Error("AI generation failed");
    }

    const aiData = await aiResponse.json();
    const content = aiData.choices?.[0]?.message?.content || "";

    // Parse JSON from response
    let result: any;
    try {
      // Try to extract JSON from markdown code blocks
      const jsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)```/);
      result = JSON.parse(jsonMatch ? jsonMatch[1].trim() : content.trim());
    } catch {
      // Fallback: try to find JSON object in text
      const objMatch = content.match(/\{[\s\S]*\}/);
      if (objMatch) {
        result = JSON.parse(objMatch[0]);
      } else {
        result = action === "subject_lines"
          ? { subject_lines: ["Follow up on your property inquiry"] }
          : { subject: "Property Update", html: `<div>${content}</div>` };
      }
    }

    return new Response(JSON.stringify({ success: true, data: result }), {
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (error: any) {
    console.error("AI draft error:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
});
