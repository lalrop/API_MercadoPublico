// ============================================
// CLOUDFLARE PAGES FUNCTION — GET /api/health
// ============================================

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
};

export async function onRequestOptions() {
    return new Response(null, { status: 204, headers: corsHeaders });
}

export async function onRequestGet() {
    return new Response(
        JSON.stringify({ status: "ok", timestamp: new Date().toISOString(), version: "2.0.0" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
}
