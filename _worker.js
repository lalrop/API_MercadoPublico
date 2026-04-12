/**
 * Cloudflare Worker — Consulta MercadoPúblico
 *
 * Limitación real de la API:
 * El listado por estado solo devuelve 4 campos: CodigoExterno, Nombre,
 * CodigoEstado, FechaCierre. La Descripción solo viene al consultar
 * individualmente cada código.
 *
 * Flujo:
 * 1. GET listado completo del estado (1 sola llamada)
 * 2. Pre-filtrar por FechaCierre para reducir el universo
 * 3. Para cada candidato, GET detalle individual (en lotes paralelos)
 * 4. Filtrar los que contengan el término en Nombre o Descripción
 */

const TICKET   = "654A7B31-48B1-43AA-A190-911A7AC2E030";
const API_URL  = "https://api.mercadopublico.cl/servicios/v1/publico/licitaciones.json";
const BATCH    = 15; // peticiones paralelas por lote

const CORS = {
  "Access-Control-Allow-Origin":  "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);

    if (request.method === "OPTIONS")
      return new Response(null, { status: 204, headers: CORS });

    if (pathname === "/api/buscar" && request.method === "POST")
      return buscar(request);

    if (env.ASSETS)
      return env.ASSETS.fetch(request);

    return new Response("Not found", { status: 404 });
  },
};

/* ================================================================
   BÚSQUEDA PRINCIPAL
   ================================================================ */
async function buscar(request) {
  let body;
  try { body = await request.json(); }
  catch { return json({ error: "JSON inválido" }, 400); }

  const { estados = [], terminos = [], dias = 0 } = body;

  if (!estados.length) return json({ error: "Selecciona al menos un estado" }, 400);
  if (!terminos.length) return json({ error: "Ingresa al menos un término" }, 400);

  const terminosLower = terminos.map(t => t.toLowerCase().trim()).filter(Boolean);
  const resultados    = [];
  const vistos        = new Set();

  for (const estado of estados) {

    /* --- PASO 1: obtener listado completo del estado (1 sola llamada) --- */
    const data = await apiGet({ estado, ticket: TICKET });
    if (!data?.Listado?.length) continue;

    const listado = data.Listado;
    // listado tiene solo: CodigoExterno, Nombre, CodigoEstado, FechaCierre

    /* --- PASO 2: pre-filtrar por FechaCierre para acotar el universo ---
       Solo se consultan detalles de licitaciones cuyo cierre sea:
       - desde ayer hacia adelante (aún vigentes o recién cerradas)
       - si el usuario especificó días: también aplica ese límite
       Esto reduce de ~4000 a ~100-500 candidatos.
    -------------------------------------------------------------------- */
    const hoy    = Date.now();
    const ayer   = hoy - 1 * 86_400_000;
    const limite = dias > 0 ? hoy + dias * 86_400_000 : Infinity;

    const candidatos = listado.filter(item => {
      if (!item.CodigoExterno || vistos.has(item.CodigoExterno)) return false;
      const cierre = item.FechaCierre ? new Date(item.FechaCierre).getTime() : 0;
      return cierre >= ayer && cierre <= limite;
    });

    /* --- PASO 3: consultar detalle de cada candidato en lotes paralelos --- */
    for (const lote of enLotes(candidatos, BATCH)) {
      const detalles = await Promise.all(
        lote.map(item => apiGet({ codigo: item.CodigoExterno, ticket: TICKET }))
      );

      for (let i = 0; i < lote.length; i++) {
        const det = detalles[i]?.Listado?.[0];
        if (!det || vistos.has(det.CodigoExterno)) continue;

        /* --- PASO 4: filtrar por término en Nombre + Descripción --- */
        const textoCompleto = `${det.Nombre ?? ""} ${det.Descripcion ?? ""}`.toLowerCase();
        const terminoEncontrado = terminosLower.find(t => textoCompleto.includes(t));
        if (!terminoEncontrado) continue;

        vistos.add(det.CodigoExterno);
        resultados.push({
          codigo:      det.CodigoExterno,
          nombre:      det.Nombre        ?? "",
          descripcion: det.Descripcion   ?? "",
          estado,
          organismo:   det.Comprador?.NombreOrganismo ?? "",
          region:      det.Comprador?.RegionUnidad    ?? "",
          monto:       det.MontoEstimado  ?? null,
          moneda:      det.Moneda         ?? "CLP",
          cierre:      det.Fechas?.FechaCierre ?? lote[i].FechaCierre ?? null,
          tipo:        det.Tipo           ?? "",
          termino:     terminoEncontrado,
        });
      }

      await sleep(150); // pausa breve entre lotes para no saturar la API
    }
  }

  return json({
    ok: true,
    total: resultados.length,
    resultados,
  });
}

/* ================================================================
   UTILIDADES
   ================================================================ */
async function apiGet(params) {
  const url = `${API_URL}?${new URLSearchParams(params)}`;
  for (let intento = 1; intento <= 3; intento++) {
    try {
      const r = await fetch(url, {
        headers: { "Accept": "application/json", "User-Agent": "ConsultaMP/4.0" },
      });
      if (r.ok) return r.json();
      if (r.status === 500 && intento < 3) { await sleep(intento * 800); continue; }
      return null;
    } catch {
      if (intento < 3) await sleep(intento * 800); else return null;
    }
  }
  return null;
}

function enLotes(arr, tam) {
  const lotes = [];
  for (let i = 0; i < arr.length; i += tam) lotes.push(arr.slice(i, i + tam));
  return lotes;
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
