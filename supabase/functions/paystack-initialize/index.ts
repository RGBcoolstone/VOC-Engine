import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";

const APP_ORIGIN = Deno.env.get("VOC_APP_ORIGIN") ?? "https://voc-engine.vercel.app";
const corsHeaders = {
  "Access-Control-Allow-Origin": APP_ORIGIN,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed." });

  const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!secret || !secret.startsWith("sk_test_")) {
    return json(503, { error: "Paystack test mode is not configured. No payment has been started." });
  }
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceKey) return json(500, { error: "Billing service is not configured." });

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json(401, { error: "Sign in before upgrading." });

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user?.email) return json(401, { error: "Your session is invalid or your account has no email address." });

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const reference = "VOC" + crypto.randomUUID().replaceAll("-", "").toUpperCase();
  const { error: insertError } = await admin.from("payment_transactions").insert({
    user_id: user.id, reference, amount_kobo: 300000, currency: "NGN", status: "pending",
  });
  if (insertError) return json(500, { error: "Could not create a secure checkout reference." });

  try {
    const response = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        email: user.email,
        amount: 300000,
        currency: "NGN",
        reference,
        callback_url: APP_ORIGIN + "/?payment=callback",
        metadata: { user_id: user.id, product: "voc-engine-pro", billing_period_days: 30 },
      }),
      signal: AbortSignal.timeout(15000),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result.status !== true || typeof result.data?.authorization_url !== "string" ||
        !result.data.authorization_url.startsWith("https://checkout.paystack.com/")) {
      await admin.from("payment_transactions").update({ status: "failed" }).eq("reference", reference);
      return json(502, { error: "Paystack could not initialize checkout. You have not been charged." });
    }
    const { error: updateError } = await admin.from("payment_transactions")
      .update({ authorization_url: result.data.authorization_url }).eq("reference", reference).eq("user_id", user.id);
    if (updateError) return json(500, { error: "Checkout was initialized but could not be saved. Contact support before retrying." });
    return json(200, { authorization_url: result.data.authorization_url, reference });
  } catch {
    await admin.from("payment_transactions").update({ status: "failed" }).eq("reference", reference);
    return json(502, { error: "Paystack could not be reached. You have not been charged." });
  }
});
