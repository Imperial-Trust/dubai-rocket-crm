import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const adminClient = createClient(supabaseUrl, serviceRoleKey);

  const keepIds = [
    "ed16e588-8ed2-4aa4-be18-78d73762490d", // g.porcelli@imperialtrust.ae
    "66e03b44-d995-4fb4-8696-1ab3eb065558",  // bjamez385@gmail.com
  ];

  const deleteIds = [
    "4b2c28e5-8d41-4108-92e3-9eb12e065833",
    "be25f3e6-b435-41b2-94a1-8810ecdf30e3",
    "32bc09ab-3dbd-4ba9-a4d0-c12348e422a7",
    "72478823-279f-4b39-9f39-b8f4ea3522a4",
    "8cfc3c24-2543-4c64-95c7-e53030b30ea0",
    "53c4d922-ecf5-43b0-8f89-5154875e3d12",
    "b5c5f27e-1b39-4d3b-88b6-dc994e3004d7",
    "e24209ee-424a-4fc9-bc2f-21d1f286347e",
  ];

  const results = [];
  for (const userId of deleteIds) {
    const { error } = await adminClient.auth.admin.deleteUser(userId);
    results.push({ userId, success: !error, error: error?.message });
    console.log(`Deleted ${userId}:`, error ? error.message : "OK");
  }

  return new Response(JSON.stringify({ results }), {
    status: 200,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
