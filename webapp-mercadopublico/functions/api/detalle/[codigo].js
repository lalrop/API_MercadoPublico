// ============================================
// CLOUDFLARE PAGES FUNCTION — GET /api/detalle/:codigo
// ============================================

const TICKET = "654A7B31-48B1-43AA-A190-911A7AC2E030";
const API_BASE = "https://api.mercadopublico.cl/servicios/v1/publico/licitaciones.json";

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
};

export async function onRequestOptions() {
    return new Response(null, { status: 204, headers: corsHeaders });
}

export async function onRequestGet(context) {
    const codigo = context.params.codigo;

    if (!codigo) {
        return jsonResponse({ error: "Código requerido" }, 400);
    }

    try {
        const params = new URLSearchParams({ codigo, ticket: TICKET });
        const response = await fetch(`${API_BASE}?${params}`, {
            headers: { "User-Agent": "ConsultaMP/2.0", "Accept": "application/json" },
        });

        if (!response.ok) {
            return jsonResponse({ error: `Error de API: ${response.status}` }, 502);
        }

        const data = await response.json();
        const licitacion = data?.Listado?.[0];

        if (!licitacion) {
            return jsonResponse({ error: "Licitación no encontrada" }, 404);
        }

        return jsonResponse({ success: true, licitacion });

    } catch (error) {
        return jsonResponse({ error: "Error al obtener detalle", details: error.message }, 500);
    }
}

function jsonResponse(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
}
