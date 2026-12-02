import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";

function constantTimeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}
function toHex(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}
async function hmac(secret: string, message: Uint8Array) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]);
  return toHex(await crypto.subtle.sign("HMAC", key, message));
}
async function validSignature(raw: string, req: Request) {
  const signingSecret = Deno.env.get("PAYSTACK_WEBHOOK_SECRET");
  const apiSecret = Deno.env.get("PAYSTACK_SECRET_KEY");
  const modern = req.headers.get("paystack-signature");
  if (modern && signingSecret?.startsWith("whsec_")) {
    let timestamp = "";
    const signatures: string[] = [];
    for (const part of modern.split(",")) {
      const [key, ...rest] = part.trim().split("=");
      if (key === "t") timestamp = rest.join("=");
      if (key === "v1") {
        const value = rest.join("=");
        const colon = value.indexOf(":");
        if (colon >= 0) signatures.push(value.slice(colon + 1));
      }
    }
    const seconds = Number(timestamp);
    if (!Number.isFinite(seconds) || Math.abs(Date.now() / 1000 - seconds) > 300) return false;
    const payload = new TextEncoder().encode(timestamp + "." + raw);
    const expected = await hmac(signingSecret, payload);
    return signatures.some(signature => constantTimeEqual(signature, expected));
  }
  const legacy = req.headers.get("x-paystack-signature");
  if (legacy && apiSecret?.startsWith("sk_test_")) {
    const expected = await hmac(apiSecret, new TextEncoder().encode(raw));
    return constantTimeEqual(legacy.toLowerCase(), expected);
  }
  return false;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const raw = await req.text();
  if (!(await validSignature(raw, req))) return new Response("Invalid signature", { status: 401 });
  let event: { event?: string; data?: { reference?: string } };
  try { event = JSON.parse(raw); } catch { return new Response("Invalid JSON", { status: 400 }); }
  if (event.event !== "charge.success" || typeof event.data?.reference !== "string") {
    return new Response("OK", { status: 200 });
  }
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return new Response("Billing service unavailable", { status: 503 });
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const reference = event.data.reference;
    if (!/^VOC[A-Z0-9]{32}$/.test(reference)) return new Response("OK", { status: 200 });
    const { data: payment } = await admin.from("payment_transactions").select("id")
      .eq("reference", reference).maybeSingle();
    if (!payment) return new Response("OK", { status: 200 });
    const secret = Deno.env.get("PAYSTACK_SECRET_KEY");
    if (!secret?.startsWith("sk_test_")) return new Response("Billing not configured", { status: 503 });
    const response = await fetch("https://api.paystack.co/transaction/verify/" + encodeURIComponent(reference), {
      headers: { Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(15000),
    });
    const result = await response.json().catch(() => ({}));
    const data = result.data;
    if (!response.ok || result.status !== true || data?.status !== "success" || data?.reference !== reference ||
        data?.amount !== 300000 || data?.currency !== "NGN" || data?.domain !== "test") {
      return new Response("Payment not verified", { status: 409 });
    }
    const paidAt = typeof data.paid_at === "string" && !Number.isNaN(Date.parse(data.paid_at))
      ? new Date(data.paid_at).toISOString() : new Date().toISOString();
    const { data: activated, error } = await admin.rpc("activate_pro_from_payment", {
      p_reference: reference, p_paid_at: paidAt,
    });
    if (error || activated !== true) return new Response("Activation failed", { status: 503 });
    return new Response("OK", { status: 200 });
  } catch {
    return new Response("Temporary billing error", { status: 503 });
  }
});
