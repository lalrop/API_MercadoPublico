/**
 * Cloudflare Worker — Consulta MercadoPúblico
 *
 * Flujo:
 * 1. Una sola llamada a la API para obtener todas las licitaciones del estado
 * 2. Filtrar localmente los que contengan el término en el Nombre
 * 3. Devolver el listado filtrado al frontend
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

    if (request.method === "OPTIONS")
      return new Response(null, { status: 204, headers: CORS });

    if (pathname === "/api/buscar" && request.method === "POST")
      return buscar(request);

    if (env.ASSETS)
      return env.ASSETS.fetch(request);

    return new Response("Not found", { status: 404 });
  },
};

async function buscar(request) {
  let body;
  try { body = await request.json(); }
  catch { return json({ error: "JSON inválido" }, 400); }

  const { estados = [], terminos = [] } = body;

  if (!estados.length) return json({ error: "Selecciona al menos un estado" }, 400);
  if (!terminos.length) return json({ error: "Ingresa al menos un término" }, 400);

  const terminosLower = terminos.map(t => t.toLowerCase().trim()).filter(Boolean);
  const resultados = [];
  const vistos = new Set();

  for (const estado of estados) {
    // PASO 1: obtener todas las licitaciones del estado (1 sola llamada)
    const url  = `${API_URL}?${new URLSearchParams({ estado, ticket: TICKET })}`;
    const resp = await fetch(url, { headers: { "Accept": "application/json" } });

    if (!resp.ok) continue;

    const data    = await resp.json();
    const listado = data?.Listado ?? [];

    // PASO 2: filtrar localmente por término en Nombre
    for (const lic of listado) {
      const codigo = lic.CodigoExterno;
      if (!codigo || vistos.has(codigo)) continue;

      const nombre = lic.Nombre ?? "";
      const termino = terminosLower.find(t => nombre.toLowerCase().includes(t));
      if (!termino) continue;

      vistos.add(codigo);
      resultados.push({
        codigo,
        nombre,
        estado,
        cierre: lic.FechaCierre ?? null,
        termino,
      });
    }
  }

  // PASO 3: devolver como JSON (el frontend genera el CSV)
  return json({ ok: true, total: resultados.length, resultados });
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}
