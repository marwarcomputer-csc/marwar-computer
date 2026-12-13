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

    const body = await req.json().catch(() => ({}));
    const amountPaise = Number(body.amount_paise);
    if (![10000, 20000, 50000, 100000].includes(amountPaise)) {
      return reply({ error: "Choose a valid top-up amount" }, 400);
    }

    const { data: wallet, error: walletError } = await admin
      .from("portal_wallet_accounts")
      .select("id,status")
      .eq("user_id", user.id)
      .maybeSingle();
    if (walletError) throw walletError;
    if (!wallet || wallet.status !== "active") {
      return reply({ error: "Wallet is not active. Please contact the administrator." }, 403);
    }

    const orderResponse = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        "Authorization": "Basic " + btoa(razorpayKeyId + ":" + razorpayKeySecret),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: "INR",
        receipt: "mwc_" + crypto.randomUUID().replaceAll("-", "").slice(0, 24),
        notes: { supabase_user_id: user.id, purpose: "Marwar CSC wallet top-up" },
      }),
    });
    const order = await orderResponse.json();
    if (!orderResponse.ok || !order.id) {
      console.error("Razorpay order creation failed", order);
      return reply({ error: "Could not create payment order" }, 502);
    }

    const { error: insertError } = await admin.from("portal_payment_orders").insert({
      user_id: user.id,
      wallet_account_id: wallet.id,
      amount_paise: amountPaise,
      currency: "INR",
      razorpay_order_id: order.id,
      status: "created",
    });
    if (insertError) {
      console.error("Payment order ledger insert failed", insertError);
      return reply({ error: "Could not save payment order" }, 500);
    }

    return reply({
      key_id: razorpayKeyId,
      order_id: order.id,
      amount: amountPaise,
      currency: "INR",
      name: "Marwar Computer CSC",
      description: "Wallet top-up",
    });
  } catch (error) {
    console.error("create-razorpay-order error", error);
    return reply({ error: "Server error while creating payment order" }, 500);
  }
});