import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function toHex(bytes: ArrayBuffer) {
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmacSha256(secret: string, message: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return toHex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : "";
    if (!token) return reply({ error: "Login required" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const razorpayKeyId = Deno.env.get("RAZORPAY_KEY_ID")!;
    const razorpayKeySecret = Deno.env.get("RAZORPAY_KEY_SECRET")!;
    if (!supabaseUrl || !serviceKey || !razorpayKeyId || !razorpayKeySecret) {
      return reply({ error: "Payment service is not configured" }, 500);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: authData, error: authError } = await admin.auth.getUser(token);
    if (authError || !authData.user) return reply({ error: "Invalid login session" }, 401);
    const user = authData.user;

    const body = await req.json();
    const orderId = String(body.razorpay_order_id || "");
    const paymentId = String(body.razorpay_payment_id || "");
    const signature = String(body.razorpay_signature || "");
    if (!orderId || !paymentId || !signature) {
      return reply({ error: "Payment verification details are missing" }, 400);
    }

    const { data: paymentOrder, error: orderError } = await admin
      .from("portal_payment_orders")
      .select("id,user_id,amount_paise,currency,status,razorpay_order_id")
      .eq("razorpay_order_id", orderId)
      .eq("user_id", user.id)
      .maybeSingle();
    if (orderError) throw orderError;
    if (!paymentOrder) return reply({ error: "Payment order not found for this account" }, 404);

    const expectedSignature = await hmacSha256(
      razorpayKeySecret,
      orderId + "|" + paymentId,
    );
    if (!safeEqual(expectedSignature, signature.toLowerCase())) {
      return reply({ error: "Payment signature is invalid" }, 400);
    }

    // Confirm payment state and amount directly with Razorpay; never trust browser success alone.
    const paymentResponse = await fetch(
      "https://api.razorpay.com/v1/payments/" + encodeURIComponent(paymentId),
      {
        headers: {
          "Authorization": "Basic " + btoa(razorpayKeyId + ":" + razorpayKeySecret),
        },
      },
    );
    const payment = await paymentResponse.json();
    if (!paymentResponse.ok) {
      console.error("Razorpay payment lookup failed", payment);
      return reply({ error: "Could not confirm payment with Razorpay" }, 502);
    }
    if (
      payment.order_id !== orderId ||
      Number(payment.amount) !== paymentOrder.amount_paise ||
      payment.currency !== "INR" ||
      payment.status !== "captured"
    ) {
      return reply({ error: "Payment is not captured or does not match this order" }, 409);
    }

    const { data: transactionId, error: creditError } = await admin.rpc(
      "portal_credit_verified_razorpay_payment",
      {
        p_razorpay_order_id: orderId,
        p_razorpay_payment_id: paymentId,
      },
    );
    if (creditError) {
      console.error("Wallet credit RPC failed", creditError);
      return reply({ error: "Payment verified but wallet credit needs support review" }, 500);
    }

    return reply({ success: true, transaction_id: transactionId });
  } catch (error) {
    console.error("verify-razorpay-payment error", error);
    return reply({ error: "Server error while verifying payment" }, 500);
  }
});