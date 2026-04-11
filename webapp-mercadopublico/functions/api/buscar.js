// ============================================
// CLOUDFLARE PAGES FUNCTION — POST /api/buscar
// ============================================

const CONFIG = {
    TICKET: "654A7B31-48B1-43AA-A190-911A7AC2E030",
    MAX_PAGINAS: 50,
    MAX_TERMINOS: 10,
    MAX_REINTENTOS: 3,
    DELAY_MS: 250,
};

const API_BASE = "https://api.mercadopublico.cl/servicios/v1/publico/licitaciones.json";

const ESTADOS_VALIDOS = ["activas", "desiertas", "adjudicadas", "cerradas",
                         "publicadas", "revocadas", "suspendidas"];

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
};

// Manejar CORS preflight
export async function onRequestOptions() {
    return new Response(null, { status: 204, headers: corsHeaders });
}

// Manejar POST /api/buscar
export async function onRequestPost(context) {
    const { request } = context;

    let body;
    try {
        body = await request.json();
    } catch {
        return jsonResponse({ error: "Body JSON inválido" }, 400);
    }

    const { estados, terminos, filtro_dias } = body;

    // Validaciones
    if (!Array.isArray(estados) || estados.length === 0) {
        return jsonResponse({ error: "Debes proporcionar al menos un estado" }, 400);
    }
    if (!Array.isArray(terminos) || terminos.length === 0) {
        return jsonResponse({ error: "Debes proporcionar al menos un término de búsqueda" }, 400);
    }
    if (terminos.length > CONFIG.MAX_TERMINOS) {
        return jsonResponse({ error: `Máximo ${CONFIG.MAX_TERMINOS} términos permitidos` }, 400);
    }

    const estadosInvalidos = estados.filter(e => !ESTADOS_VALIDOS.includes(e));
    if (estadosInvalidos.length > 0) {
        return jsonResponse({ error: `Estados inválidos: ${estadosInvalidos.join(", ")}` }, 400);
    }

    const terminosLimpios = terminos
        .map(t => String(t).trim().slice(0, 100))
        .filter(t => t.length > 0);

    const resultados = await buscarLicitaciones(estados, terminosLimpios, filtro_dias);

    return jsonResponse({
        success: true,
        count: resultados.length,
        estados,
        terminos: terminosLimpios,
        resultados,
    });
}

// ============================================
// LÓGICA DE BÚSQUEDA
// ============================================
async function buscarLicitaciones(estados, terminos, filtroDias) {
    const resultados = [];
    const codigosVistos = new Set();
    const terminosLower = terminos.map(t => t.toLowerCase());

    for (const estado of estados) {
        let pagina = 1;
        let paginasVacias = 0;

        while (pagina <= CONFIG.MAX_PAGINAS && paginasVacias < 3) {
            try {
                const params = new URLSearchParams({
                    estado,
                    pagina: String(pagina),
                    ticket: CONFIG.TICKET,
                });

                const response = await fetchConReintentos(`${API_BASE}?${params}`);

                if (!response) {
                    paginasVacias++;
                    pagina++;
                    continue;
                }

                const data = await response.json();
                const listado = data?.Listado || [];

                if (listado.length === 0) break;

                let nuevos = 0;

                for (const lic of listado) {
                    const codigo = lic?.CodigoExterno;
                    if (!codigo || codigosVistos.has(codigo)) continue;

                    const nombre = (lic?.Nombre || "").toLowerCase();
                    const descripcion = (lic?.Descripcion || "").toLowerCase();

                    const terminoEncontrado = terminosLower.find(t =>
                        nombre.includes(t) || descripcion.includes(t)
                    );

                    if (!terminoEncontrado) continue;

                    if (filtroDias?.activo && lic?.Fechas?.FechaInicio) {
                        const dias = calcularDiasDesde(lic.Fechas.FechaInicio);
                        if (dias > filtroDias.dias_max) continue;
                    }

                    codigosVistos.add(codigo);
                    resultados.push({
                        CodigoExterno: lic.CodigoExterno,
                        Nombre: lic.Nombre || "",
                        Descripcion: lic.Descripcion || "",
                        Estado: estado,
                        MontoEstimado: lic.MontoEstimado || null,
                        FechaInicio: lic.Fechas?.FechaInicio || null,
                        FechaCierre: lic.Fechas?.FechaCierre || null,
                        FechaAdjudicacion: lic.Fechas?.FechaAdjudicacion || null,
                        NombreOrganismo: lic.Comprador?.NombreOrganismo || "No especificado",
                        RegionUnidad: lic.Comprador?.RegionUnidad || "No especificada",
                        CodigoOrganismo: lic.Comprador?.CodigoOrganismo || null,
                        TerminoEncontrado: terminoEncontrado,
                    });
                    nuevos++;
                }

                paginasVacias = nuevos === 0 ? paginasVacias + 1 : 0;
                pagina++;
                await sleep(CONFIG.DELAY_MS);

            } catch (error) {
                console.error(`Error estado=${estado} pág=${pagina}:`, error);
                pagina++;
            }
        }
    }

    return resultados;
}

// ============================================
// UTILIDADES
// ============================================
async function fetchConReintentos(url) {
    for (let i = 1; i <= CONFIG.MAX_REINTENTOS; i++) {
        try {
            const res = await fetch(url, {
                headers: { "User-Agent": "ConsultaMP/2.0", "Accept": "application/json" },
            });
            if (res.ok) return res;
            if (res.status === 500 && i < CONFIG.MAX_REINTENTOS) {
                await sleep(Math.pow(2, i) * 1000);
                continue;
            }
            return null;
        } catch (err) {
            if (i < CONFIG.MAX_REINTENTOS) await sleep(1000 * i);
            else return null;
        }
    }
    return null;
}

function calcularDiasDesde(fechaStr) {
    try {
        return Math.floor((Date.now() - new Date(fechaStr).getTime()) / 86400000);
    } catch { return 0; }
}

function sleep(ms) {
    return new Promise(r => setTimeout(r, ms));
}

function jsonResponse(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
}
