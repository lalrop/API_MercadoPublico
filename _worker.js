/**
 * Cloudflare Worker — Consulta MercadoPúblico
 *
 * La API solo devuelve 4 campos en el listado por estado:
 *   CodigoExterno, Nombre, CodigoEstado, FechaCierre
 *
 * Para buscar en la Descripción hay que consultar cada licitación
 * individualmente por código. Lo hacemos en lotes paralelos.
 */

const TICKET  = "654A7B31-48B1-43AA-A190-911A7AC2E030";
const API_URL = "https://api.mercadopublico.cl/servicios/v1/publico/licitaciones.json";

// Lote de consultas de detalle en paralelo (no sobrecargar la API)
const LOTE_SIZE  = 10;
const DELAY_LOTE = 300; // ms entre lotes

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
    // 1. Traer el listado completo del estado (solo 4 campos)
    const data = await apiGet({ estado, ticket: TICKET });
    if (!data) continue;

    const listado = data.Listado ?? [];
    if (!listado.length) continue;

    // 2. Filtrar por fecha si corresponde
    const hoy = Date.now();
    const candidatos = listado.filter(lic => {
      if (vistos.has(lic.CodigoExterno)) return false;
      if (dias > 0 && lic.FechaCierre) {
        const cierre = new Date(lic.FechaCierre).getTime();
        // Excluir si ya cerró hace más de N días (usamos FechaCierre como proxy)
        const diffDias = (cierre - hoy) / 86_400_000;
        if (diffDias < -dias) return false;
      }
      return true;
    });

    // 3. Separar los que ya coinciden en Nombre (rápido)
    //    de los que hay que consultar el detalle
    const coincidentesNombre = [];
    const necesitanDetalle   = [];

    for (const lic of candidatos) {
      const enNombre = terminosLower.some(t => lic.Nombre.toLowerCase().includes(t));
      if (enNombre) {
        coincidentesNombre.push(lic);
      } else {
        necesitanDetalle.push(lic);
      }
    }

    // 4. Procesar coincidencias de nombre (obtener su detalle completo)
    for (const lote of chunk(coincidentesNombre, LOTE_SIZE)) {
      const detalles = await Promise.all(lote.map(l => apiGet({ codigo: l.CodigoExterno, ticket: TICKET })));
      detalles.forEach((det, i) => {
        const lic = lote[i];
        if (vistos.has(lic.CodigoExterno)) return;
        const full = det?.Listado?.[0];
        const termino = terminosLower.find(t => lic.Nombre.toLowerCase().includes(t));
        vistos.add(lic.CodigoExterno);
        resultados.push(construirResultado(full ?? lic, estado, termino));
      });
      await sleep(DELAY_LOTE);
    }

    // 5. Para los que no coinciden en nombre: consultar detalle en lotes
    //    y filtrar por descripción
    for (const lote of chunk(necesitanDetalle, LOTE_SIZE)) {
      const detalles = await Promise.all(lote.map(l => apiGet({ codigo: l.CodigoExterno, ticket: TICKET })));
      detalles.forEach((det, i) => {
        const lic = lote[i];
        if (!det?.Listado?.[0] || vistos.has(lic.CodigoExterno)) return;
        const full = det.Listado[0];
        const textoCompleto = `${full.Nombre ?? ""} ${full.Descripcion ?? ""}`.toLowerCase();
        const termino = terminosLower.find(t => textoCompleto.includes(t));
        if (!termino) return;
        vistos.add(lic.CodigoExterno);
        resultados.push(construirResultado(full, estado, termino));
      });
      await sleep(DELAY_LOTE);
    }
  }

  return json({ ok: true, total: resultados.length, resultados });
}

/* ================================================================
   CONSTRUCCIÓN DEL RESULTADO
   ================================================================ */
function construirResultado(lic, estado, termino) {
  return {
    codigo:      lic.CodigoExterno ?? "",
    nombre:      lic.Nombre        ?? "",
    descripcion: lic.Descripcion   ?? "",
    estado,
    organismo:   lic.Comprador?.NombreOrganismo ?? "",
    region:      lic.Comprador?.RegionUnidad    ?? "",
    monto:       lic.MontoEstimado  ?? null,
    moneda:      lic.Moneda         ?? "CLP",
    cierre:      lic.Fechas?.FechaCierre ?? lic.FechaCierre ?? null,
    tipo:        lic.Tipo           ?? "",
    termino,
  };
}

/* ================================================================
   UTILIDADES
   ================================================================ */
async function apiGet(params) {
  const url = `${API_URL}?${new URLSearchParams(params)}`;
  for (let i = 1; i <= 3; i++) {
    try {
      const r = await fetch(url, {
        headers: { "Accept": "application/json", "User-Agent": "ConsultaMP/3.0" }
      });
      if (r.ok) return r.json();
      if (r.status === 500 && i < 3) { await sleep(i * 1000); continue; }
      return null;
    } catch {
      if (i < 3) await sleep(i * 1000); else return null;
    }
  }
  return null;
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
