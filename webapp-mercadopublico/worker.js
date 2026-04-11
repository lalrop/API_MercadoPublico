// ============================================
// CLOUDFLARE WORKER - CONSULTA MERCADOPÚBLICO API
// ============================================
// Este Worker actúa como proxy seguro entre el frontend y la API de MercadoPúblico.
// El TICKET nunca se expone al cliente.

const CONFIG = {
    TICKET: "654A7B31-48B1-43AA-A190-911A7AC2E030",
    MAX_PAGINAS: 50,
    MAX_TERMINOS: 10,
    MAX_REINTENTOS: 3,
    DELAY_ENTRE_PAGINAS: 250,  // ms entre páginas para no sobrecargar la API
};

const API_BASE = "https://api.mercadopublico.cl/servicios/v1/publico/licitaciones.json";

const ESTADOS_VALIDOS = ["activas", "desiertas", "adjudicadas", "cerradas",
                         "publicadas", "revocadas", "suspendidas"];

// ============================================
// HEADERS CORS
// ============================================
const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
};

// ============================================
// HANDLER PRINCIPAL
// ============================================
export default {
    async fetch(request, env, ctx) {
        // Manejar CORS preflight
        if (request.method === "OPTIONS") {
            return new Response(null, { headers: corsHeaders });
        }

        const url = new URL(request.url);
        const path = url.pathname;

        try {
            // Rutas de la API
            if (path === "/api/buscar") {
                if (request.method !== "POST") {
                    return jsonResponse({ error: "Método no permitido" }, 405);
                }
                return await handleBuscar(request);
            }

            if (path === "/api/health") {
                return jsonResponse({
                    status: "ok",
                    timestamp: new Date().toISOString(),
                    version: "2.0.0"
                });
            }

            if (path.startsWith("/api/detalle/")) {
                const codigo = path.replace("/api/detalle/", "").trim();
                if (!codigo) return jsonResponse({ error: "Código requerido" }, 400);
                return await handleDetalle(codigo);
            }

            // Servir assets estáticos (index.html, styles.css, app.js, etc.)
            // Si env.ASSETS está disponible (Cloudflare Pages + Worker)
            if (env.ASSETS) {
                return env.ASSETS.fetch(request);
            }

            // Fallback si no hay assets configurados
            return new Response(`
                <!DOCTYPE html><html lang="es-CL">
                <head><meta charset="UTF-8"><title>Consulta MercadoPúblico</title></head>
                <body style="font-family:sans-serif;max-width:800px;margin:50px auto;padding:20px">
                    <h1>🔍 API Consulta MercadoPúblico</h1>
                    <p>Worker de Cloudflare activo y funcionando.</p>
                    <h2>Endpoints disponibles:</h2>
                    <ul>
                        <li><code>POST /api/buscar</code> — Buscar licitaciones</li>
                        <li><code>GET /api/detalle/{codigo}</code> — Detalle de una licitación</li>
                        <li><code>GET /api/health</code> — Estado del servicio</li>
                    </ul>
                </body></html>
            `, { headers: { "Content-Type": "text/html;charset=UTF-8" } });

        } catch (error) {
            console.error("Error en handler principal:", error);
            return jsonResponse({
                error: "Error interno del servidor",
                details: error.message
            }, 500);
        }
    }
};

// ============================================
// HANDLER: BUSCAR LICITACIONES
// ============================================
async function handleBuscar(request) {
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
        return jsonResponse({ error: `Estados inválidos: ${estadosInvalidos.join(', ')}` }, 400);
    }

    // Sanitizar términos
    const terminosLimpios = terminos
        .map(t => String(t).trim().slice(0, 100))
        .filter(t => t.length > 0);

    console.log(`[Worker] Búsqueda: estados=[${estados.join(',')}], términos=${terminosLimpios.length}`);

    const resultados = await buscarLicitaciones(estados, terminosLimpios, filtro_dias);

    console.log(`[Worker] Completado: ${resultados.length} resultados`);

    return jsonResponse({
        success: true,
        count: resultados.length,
        estados,
        terminos: terminosLimpios,
        resultados
    });
}

// ============================================
// HANDLER: DETALLE DE LICITACIÓN
// ============================================
async function handleDetalle(codigo) {
    const params = new URLSearchParams({ codigo, ticket: CONFIG.TICKET });
    const response = await fetchConReintentos(`${API_BASE}?${params}`);

    if (!response) {
        return jsonResponse({ error: "No se pudo obtener el detalle" }, 502);
    }

    const data = await response.json();
    const licitacion = data?.Listado?.[0];

    if (!licitacion) {
        return jsonResponse({ error: "Licitación no encontrada" }, 404);
    }

    return jsonResponse({ success: true, licitacion });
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
        let paginasVaciasConsecutivas = 0;
        const MAX_VACIAS = 3;

        while (pagina <= CONFIG.MAX_PAGINAS && paginasVaciasConsecutivas < MAX_VACIAS) {
            try {
                const params = new URLSearchParams({
                    estado,
                    pagina: pagina.toString(),
                    ticket: CONFIG.TICKET
                });

                const response = await fetchConReintentos(`${API_BASE}?${params}`);

                if (!response) {
                    console.warn(`[Worker] Sin respuesta: estado=${estado} página=${pagina}`);
                    paginasVaciasConsecutivas++;
                    pagina++;
                    continue;
                }

                const data = await response.json();
                const listado = data?.Listado || [];

                // Si la página viene vacía, terminar este estado
                if (listado.length === 0) break;

                let nuevosEnPagina = 0;

                for (const lic of listado) {
                    const codigo = lic?.CodigoExterno;
                    if (!codigo || codigosVistos.has(codigo)) continue;

                    const nombre = (lic?.Nombre || "").toLowerCase();
                    const descripcion = (lic?.Descripcion || "").toLowerCase();

                    const terminoEncontrado = terminosLower.find(t =>
                        nombre.includes(t) || descripcion.includes(t)
                    );

                    if (!terminoEncontrado) continue;

                    // Filtro por días desde publicación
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
                        TerminoEncontrado: terminoEncontrado
                    });
                    nuevosEnPagina++;
                }

                // Contar páginas sin nuevos resultados para corte temprano
                if (nuevosEnPagina === 0) {
                    paginasVaciasConsecutivas++;
                } else {
                    paginasVaciasConsecutivas = 0;
                }

                pagina++;
                await sleep(CONFIG.DELAY_ENTRE_PAGINAS);

            } catch (error) {
                console.error(`[Worker] Error estado=${estado} página=${pagina}:`, error);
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
    for (let intento = 1; intento <= CONFIG.MAX_REINTENTOS; intento++) {
        try {
            const response = await fetch(url, {
                headers: {
                    "User-Agent": "ConsultaMP-Worker/2.0",
                    "Accept": "application/json"
                }
            });

            if (response.ok) return response;

            // Reintentar en error 500 con backoff
            if (response.status === 500 && intento < CONFIG.MAX_REINTENTOS) {
                await sleep(Math.pow(2, intento) * 1000);
                continue;
            }

            console.warn(`[Worker] HTTP ${response.status} para: ${url}`);
            return null;

        } catch (error) {
            if (intento < CONFIG.MAX_REINTENTOS) {
                await sleep(1000 * intento);
            } else {
                console.error(`[Worker] Max reintentos para: ${url}`, error);
                return null;
            }
        }
    }
    return null;
}

function calcularDiasDesde(fechaStr) {
    try {
        const fecha = new Date(fechaStr);
        const hoy = new Date();
        return Math.floor((hoy - fecha) / (1000 * 60 * 60 * 24));
    } catch {
        return 0;
    }
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function jsonResponse(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
}
