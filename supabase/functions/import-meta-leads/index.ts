import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { checkRole, requireUser } from "../_shared/auth.ts";
import { normalizePhone } from "../_shared/leads-phone.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const auth = await requireUser(req, corsHeaders);
    if (!auth.ok) return auth.response;
    // Pulls every lead from the Meta page with the company token: admins only.
    const denied = await checkRole(auth, ['admin'], corsHeaders);
    if (denied) return denied;

    const META_ACCESS_TOKEN = Deno.env.get('META_ACCESS_TOKEN');
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL');
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!META_ACCESS_TOKEN) {
      throw new Error('META_ACCESS_TOKEN not configured');
    }

    const { pageId, formName, updateExisting } = await req.json();
    
    if (!pageId) {
      throw new Error('pageId is required');
    }

    console.log(`Fetching lead forms for Page ID: ${pageId}`);
    console.log(`Looking for form: ${formName ? 'by name filter' : 'all forms'}`);
    console.log(`Update existing leads: ${updateExisting ? 'YES' : 'NO'}`);

    // First, try to get a page access token from the user token
    const meAccountsUrl = `https://graph.facebook.com/v21.0/me/accounts?access_token=${META_ACCESS_TOKEN}`;
    const meAccountsResponse = await fetch(meAccountsUrl);
    const meAccountsData = await meAccountsResponse.json();
    
    let pageAccessToken = META_ACCESS_TOKEN;
    
    if (meAccountsData.data) {
      const page = meAccountsData.data.find((p: any) => p.id === pageId);
      if (page && page.access_token) {
        console.log(`Found page access token for page ${pageId}`);
        pageAccessToken = page.access_token;
      } else {
        console.log('Page not found among', meAccountsData.data.length, 'pages available to the token');
      }
    } else if (meAccountsData.error) {
      console.log('Could not get pages from user token, using token as-is:', meAccountsData.error.message);
    }

    // Step 1: Get all lead forms for the page
    const formsUrl = `https://graph.facebook.com/v21.0/${pageId}/leadgen_forms?access_token=${pageAccessToken}`;
    const formsResponse = await fetch(formsUrl);
    const formsData = await formsResponse.json();

    if (formsData.error) {
      console.error('Meta API error:', formsData.error);
      throw new Error(`Meta API error: ${formsData.error.message}`);
    }

    console.log(`Found ${formsData.data?.length || 0} lead forms`);
    
    // Log all form ids for debugging
    formsData.data?.forEach((form: any) => {
      console.log(`Form ID: ${form.id}`);
    });

    // Step 2: Find the specific form by name (if provided)
    let targetForms = formsData.data || [];
    if (formName) {
      targetForms = targetForms.filter((form: any) => 
        form.name.toLowerCase().includes(formName.toLowerCase())
      );
      console.log(`Matched ${targetForms.length} forms for the name filter`);
    }

    if (targetForms.length === 0) {
      return new Response(JSON.stringify({
        success: false,
        message: formName 
          ? `No forms found matching "${formName}". Available forms: ${formsData.data?.map((f: any) => f.name).join(', ')}`
          : 'No lead forms found for this page',
        availableForms: formsData.data?.map((f: any) => ({ id: f.id, name: f.name })) || []
      }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    // Step 3: Fetch leads from each matching form
    const supabase = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!);
    let totalImported = 0;
    let totalSkipped = 0;
    let totalUpdated = 0;
    const importedLeads: any[] = [];
    const updatedLeads: any[] = [];
    const errors: string[] = [];

    for (const form of targetForms) {
      console.log(`Fetching leads from form ${form.id}`);
      
      let nextUrl = `https://graph.facebook.com/v21.0/${form.id}/leads?access_token=${pageAccessToken}&limit=500`;
      
      while (nextUrl) {
        const leadsResponse = await fetch(nextUrl);
        const leadsData = await leadsResponse.json();

        if (leadsData.error) {
          console.error(`Error fetching leads from form ${form.id}:`, leadsData.error?.code, leadsData.error?.message);
          errors.push(`Form ${form.name}: ${leadsData.error.message}`);
          break;
        }

        console.log(`Retrieved ${leadsData.data?.length || 0} leads from this page`);

        for (const lead of leadsData.data || []) {
          try {
            // Helper function to convert snake_case/underscore to Title Case
            const formatFieldName = (name: string): string => {
              return name
                .replace(/_/g, ' ')
                .replace(/\b\w/g, (char) => char.toUpperCase())
                .replace(/\s+/g, ' ')
                .trim();
            };

            // Parse lead fields and build form answers for notes
            const fieldData: Record<string, string> = {};
            const formAnswers: { question: string; answer: string }[] = [];
            
            for (const field of lead.field_data || []) {
              const fieldName = field.name;
              const fieldValue = field.values?.[0] || '';
              fieldData[fieldName.toLowerCase()] = fieldValue;
              
              // Add all fields to form answers (readable format)
              if (fieldValue) {
                formAnswers.push({
                  question: formatFieldName(fieldName),
                  answer: fieldValue
                });
              }
            }

            const fullName = fieldData['full_name'] || fieldData['name'] || 
                           `${fieldData['first_name'] || ''} ${fieldData['last_name'] || ''}`.trim() ||
                           'Unknown';
            const phone = fieldData['phone_number'] || fieldData['phone'] || fieldData['mobile'] || '';
            const email = fieldData['email'] || '';

            // Skip if no phone number (required field)
            if (!phone) {
              console.log(`Skipping lead ${lead.id} - no phone number`);
              totalSkipped++;
              continue;
            }

            // Check for duplicate: same Meta lead id (e.g. already received by the
            // receive-meta-lead webhook), else same phone in normalized form.
            const leadgenId = String(lead.id);
            let { data: existing } = await supabase
              .from('leads')
              .select('id, lead_notes')
              .eq('meta_leadgen_id', leadgenId)
              .maybeSingle();
            const phoneNormalized = normalizePhone(phone);
            if (!existing && phoneNormalized) {
              ({ data: existing } = await supabase
                .from('leads')
                .select('id, lead_notes')
                .eq('phone_normalized', phoneNormalized)
                .order('created_at', { ascending: true })
                .limit(1)
                .maybeSingle());
            }

            // Build lead notes with professional Q&A formatting
            const formattedDate = new Date(lead.created_time).toLocaleDateString('en-GB', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit'
            });
            
            const formattedAnswers = formAnswers.map(qa => 
              `• ${qa.question}\n  → ${qa.answer}`
            ).join('\n\n');

            const leadNotes = [
              `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
              `📋  META LEAD FORM SUBMISSION`,
              `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`,
              ``,
              `Form: ${form.name}`,
              `Date: ${formattedDate}`,
              ``,
              `────────────────────────────────`,
              `📝  FORM RESPONSES`,
              `────────────────────────────────`,
              ``,
              formattedAnswers,
              ``,
              `━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━`
            ].join('\n');

            if (existing) {
              // If updateExisting flag is set, update the lead_notes
              if (updateExisting) {
                const { error: updateError } = await supabase
                  .from('leads')
                  .update({ lead_notes: leadNotes })
                  .eq('id', existing.id);

                if (updateError) {
                  console.error(`Error updating lead notes for ${existing.id}:`, updateError.code ?? updateError.message);
                  errors.push(`Update lead ${existing.id}: ${updateError.message}`);
                } else {
                  console.log(`Updated notes for lead ${existing.id}`);
                  totalUpdated++;
                  updatedLeads.push({
                    id: existing.id,
                    name: fullName,
                    phone: phone
                  });
                }
              } else {
                console.log(`Skipping Meta lead ${leadgenId}: duplicate of lead ${existing.id}`);
                totalSkipped++;
              }
              continue;
            }


            // Insert the lead
            const leadRecord = {
              meta_leadgen_id: leadgenId,
              full_name: fullName,
              phone: phone,
              email: email || null,
              source: 'Meta',
              source_campaign: form.name,
              status: 'New',
              temperature: 'Warm',
              created_at: lead.created_time || new Date().toISOString(),
              lead_notes: leadNotes,
            };

            const { data: inserted, error: insertError } = await supabase
              .from('leads')
              .insert(leadRecord)
              .select()
              .single();

            if (insertError) {
              console.error(`Error inserting Meta lead ${leadgenId}:`, insertError.code ?? insertError.message);
              errors.push(`Meta lead ${leadgenId}: ${insertError.message}`);
            } else {
              console.log(`Imported Meta lead ${leadgenId} as lead ${inserted.id}`);
              totalImported++;
              importedLeads.push({
                id: inserted.id,
                name: fullName,
                phone: phone,
                email: email
              });

              // Log activity
              await supabase.from('activities').insert({
                lead_id: inserted.id,
                type: 'system',
                title: 'Lead imported from Meta',
                body: `Lead imported from Meta Lead Form: ${form.name}`,
                created_by_type: 'System'
              });
            }
          } catch (leadError) {
            console.error(`Error processing lead ${lead.id}:`, leadError instanceof Error ? leadError.message : String(leadError));
            errors.push(`Lead ${lead.id}: ${String(leadError)}`);
          }
        }

        // Check for more pages
        nextUrl = leadsData.paging?.next || null;
      }
    }

    console.log(`Import complete: ${totalImported} imported, ${totalUpdated} updated, ${totalSkipped} skipped`);

    return new Response(JSON.stringify({
      success: true,
      message: updateExisting 
        ? `Updated ${totalUpdated} leads with form answers`
        : `Successfully imported ${totalImported} leads`,
      totalImported,
      totalUpdated,
      totalSkipped,
      formsProcessed: targetForms.map((f: any) => f.name),
      errors: errors.length > 0 ? errors : undefined
    }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (error) {
    console.error('Import error:', error);
    return new Response(JSON.stringify({
      success: false,
      error: String(error)
    }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});
