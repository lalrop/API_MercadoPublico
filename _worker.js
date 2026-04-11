/**
 * Cloudflare Pages — _worker.js
 * Proxy seguro entre el frontend y api.mercadopublico.cl
 * El ticket nunca llega al navegador.
 */

const TICKET  = "654A7B31-48B1-43AA-A190-911A7AC2E030";
const API_URL = "https://api.mercadopublico.cl/servicios/v1/publico/licitaciones.json";

const CORS = {
  "Access-Control-Allow-Origin":  "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);

    /* ── CORS preflight ── */
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }

    /* ── API: buscar licitaciones ── */
    if (pathname === "/api/buscar" && request.method === "POST") {
      return buscar(request);
    }

    /* ── Archivos estáticos (index.html, app.js, styles.css …) ── */
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response("Not found", { status: 404 });
  },
};

/* ================================================================
   BÚSQUEDA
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
    let pagina = 1, vacias = 0;

    while (pagina <= 50 && vacias < 3) {
      const data = await apiGet({ estado, pagina, ticket: TICKET });
      if (!data) { vacias++; pagina++; continue; }

      const listado = data.Listado ?? [];
      if (!listado.length) break;

      let nuevos = 0;
      for (const lic of listado) {
        const cod = lic.CodigoExterno;
        if (!cod || vistos.has(cod)) continue;

        const texto = `${lic.Nombre ?? ""} ${lic.Descripcion ?? ""}`.toLowerCase();
        const termino = terminosLower.find(t => texto.includes(t));
        if (!termino) continue;

        /* Filtro por días desde publicación */
        if (dias > 0 && lic.Fechas?.FechaPublicacion) {
          const diff = (Date.now() - new Date(lic.Fechas.FechaPublicacion)) / 86_400_000;
          if (diff > dias) continue;
        }

        vistos.add(cod);
        resultados.push({
          codigo:    cod,
          nombre:    lic.Nombre    ?? "",
          estado:    estado,
          organismo: lic.Comprador?.NombreOrganismo ?? "",
          region:    lic.Comprador?.RegionUnidad    ?? "",
          monto:     lic.MontoEstimado ?? null,
          moneda:    lic.Moneda        ?? "CLP",
          cierre:    lic.Fechas?.FechaCierre ?? null,
          diasCierre:lic.DiasCierreLicitacion ?? null,
          tipo:      lic.Tipo ?? "",
          termino,
        });
        nuevos++;
      }

      vacias = nuevos ? 0 : vacias + 1;
      pagina++;
      await sleep(250);
    }
  }

  return json({ ok: true, total: resultados.length, resultados });
}

/* ================================================================
   UTILIDADES
   ================================================================ */
async function apiGet(params) {
  const url = `${API_URL}?${new URLSearchParams(params)}`;
  for (let i = 1; i <= 3; i++) {
    try {
      const r = await fetch(url, { headers: { "Accept": "application/json" } });
      if (r.ok) return r.json();
      if (r.status === 500 && i < 3) { await sleep(i * 1000); continue; }
      return null;
    } catch {
      if (i < 3) await sleep(i * 1000); else return null;
    }
  }
  return null;
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
