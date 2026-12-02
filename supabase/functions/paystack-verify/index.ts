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

async function verifyAndActivate(reference: string, admin: ReturnType<typeof createClient>) {
  const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
  if (!secret || !secret.startsWith("sk_test_")) throw new Error("TEST_MODE_NOT_CONFIGURED");
  const { data: payment, error } = await admin.from("payment_transactions")
    .select("id,user_id,reference,amount_kobo,currency,status")
    .eq("reference", reference).maybeSingle();
  if (error || !payment) throw new Error("PAYMENT_NOT_FOUND");
  if (payment.status === "success") return { already_active: true };

  const response = await fetch("https://api.paystack.co/transaction/verify/" + encodeURIComponent(reference), {
    headers: { Authorization: `Bearer ${secret}` },
    signal: AbortSignal.timeout(15000),
  });
  const result = await response.json().catch(() => ({}));
  const data = result.data;
  if (!response.ok || result.status !== true || !data) throw new Error("PAYMENT_VERIFICATION_FAILED");
  if (data.reference !== reference || data.amount !== 300000 || data.currency !== "NGN" || data.status !== "success" || data.domain !== "test") {
    if (data.status === "failed" || data.status === "abandoned" || data.status === "reversed") {
      await admin.from("payment_transactions").update({ status: "failed" }).eq("id", payment.id);
    }
    throw new Error("PAYMENT_DETAILS_DO_NOT_MATCH");
  }
  const paidAt = typeof data.paid_at === "string" && !Number.isNaN(Date.parse(data.paid_at))
    ? new Date(data.paid_at).toISOString() : new Date().toISOString();
  const { data: activated, error: activationError } = await admin.rpc("activate_pro_from_payment", {
    p_reference: reference, p_paid_at: paidAt,
  });
  if (activationError || activated !== true) throw new Error("PRO_ACTIVATION_FAILED");
  return { already_active: false };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json(405, { error: "Method not allowed." });
  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return json(401, { error: "Sign in to verify your payment." });
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceKey) return json(500, { error: "Billing service is not configured." });

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await userClient.auth.getUser();
  if (authError || !user) return json(401, { error: "Your session is invalid or expired." });
  let body: { reference?: unknown };
  try { body = await req.json(); } catch { return json(400, { error: "Invalid request." }); }
  const reference = typeof body.reference === "string" ? body.reference : "";
  if (!/^VOC[A-Z0-9]{32}$/.test(reference)) return json(400, { error: "Invalid payment reference." });

  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: owned } = await admin.from("payment_transactions").select("id")
    .eq("reference", reference).eq("user_id", user.id).maybeSingle();
  if (!owned) return json(404, { error: "Payment reference was not found for this account." });
  try {
    const result = await verifyAndActivate(reference, admin);
    return json(200, { verified: true, already_active: result.already_active, plan: "pro" });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const status = message === "PAYMENT_NOT_FOUND" ? 404 : message === "TEST_MODE_NOT_CONFIGURED" ? 503 : 409;
    return json(status, { verified: false, error: message === "PAYMENT_DETAILS_DO_NOT_MATCH"
      ? "Payment is not confirmed yet. Your plan has not been changed."
      : "We could not confirm this payment yet. You can safely retry verification." });
  }
});
