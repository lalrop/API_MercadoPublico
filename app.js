/* ============================================================
   Buscador MercadoPúblico — frontend
   ============================================================ */

const POR_PAGINA = 25;
const URL_LIC = "https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?idlicitacion=";

let terminos   = [];
let resultados = [];
let pagina     = 1;

/* ── Init ── */
document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("searchForm").addEventListener("submit", onSubmit);
  document.getElementById("terminoInput").addEventListener("keydown", onTerminoKey);
  document.getElementById("btnCSV").addEventListener("click", descargarCSV);
});

/* ── Tags ── */
function onTerminoKey(e) {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const val = e.target.value.trim();
  if (!val) return;
  val.split(",").map(t => t.trim()).filter(Boolean).forEach(agregarTermino);
  e.target.value = "";
}

function agregarTermino(t) {
  if (!terminos.map(x => x.toLowerCase()).includes(t.toLowerCase())) {
    terminos.push(t);
    renderTags();
  }
}

function quitarTermino(i) {
  terminos.splice(i, 1);
  renderTags();
}

function renderTags() {
  document.getElementById("tags").innerHTML = terminos.map((t, i) => `
    <span class="tag">
      ${esc(t)}
      <button type="button" onclick="quitarTermino(${i})" title="Quitar">×</button>
    </span>
  `).join("");
}

/* ── Submit ── */
async function onSubmit(e) {
  e.preventDefault();

  const estados = [...document.querySelectorAll('input[name="estado"]:checked')].map(c => c.value);

  const txtSuelto = document.getElementById("terminoInput").value.trim();
  if (txtSuelto) {
    txtSuelto.split(",").map(t => t.trim()).filter(Boolean).forEach(agregarTermino);
    document.getElementById("terminoInput").value = "";
  }

  const errEl = document.getElementById("errorMsg");

  if (!estados.length) { mostrarError("Selecciona al menos un estado."); return; }
  if (!terminos.length) { mostrarError("Ingresa al menos un término de búsqueda."); return; }
  errEl.hidden = true;

  setLoading(true);

  try {
    const resp = await fetch("/api/buscar", {
      method:  "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify({ estados, terminos }),
    });

    const data = await resp.json();

    if (!resp.ok || !data.ok) {
      mostrarError(data.error ?? `Error ${resp.status}`);
      return;
    }

    resultados = data.resultados;
    pagina = 1;
    mostrarResultados();

    if (!resultados.length) {
      mostrarError("No se encontraron licitaciones con ese término en el nombre.");
    }

  } catch (err) {
    mostrarError("No se pudo conectar. Revisa tu conexión e intenta de nuevo.");
    console.error(err);
  } finally {
    setLoading(false);
  }
}

/* ── Resultados ── */
function mostrarResultados() {
  const card = document.getElementById("resultsCard");
  card.hidden = false;

  document.getElementById("totalBadge").textContent = resultados.length;

  // Stats por estado
  const porEstado = {};
  resultados.forEach(r => { porEstado[r.estado] = (porEstado[r.estado] ?? 0) + 1; });
  document.getElementById("statBar").innerHTML =
    Object.entries(porEstado).map(([est, n]) => `
      <div class="stat">
        <div class="stat-num">${n}</div>
        <div class="stat-lbl">${est}</div>
      </div>
    `).join("");

  renderTabla();
  card.scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderTabla() {
  const inicio = (pagina - 1) * POR_PAGINA;
  const slice  = resultados.slice(inicio, inicio + POR_PAGINA);

  document.getElementById("tbody").innerHTML = slice.map(r => {
    const url    = URL_LIC + encodeURIComponent(r.codigo);
    const cierre = formatFecha(r.cierre);
    const estCls = `est est-${r.estado}`;
    const nombreResaltado = resaltar(r.nombre, r.termino);

    return `<tr>
      <td><a class="cod-link" href="${url}" target="_blank" rel="noopener">${esc(r.codigo)}</a></td>
      <td><span class="nombre">${nombreResaltado}</span></td>
      <td><span class="${estCls}">${r.estado}</span></td>
      <td class="fecha-cell">${cierre}</td>
    </tr>`;
  }).join("");

  renderPaginacion();
}

function renderPaginacion() {
  const total = Math.ceil(resultados.length / POR_PAGINA);
  const el = document.getElementById("paginacion");
  if (total <= 1) { el.innerHTML = ""; return; }

  const p = pagina;
  let html = `<button onclick="irPagina(${p-1})" ${p===1?"disabled":""}>← Ant</button>`;
  for (let i = 1; i <= total; i++) {
    if (i===1 || i===total || (i>=p-2 && i<=p+2)) {
      html += `<button onclick="irPagina(${i})" class="${i===p?"pag-active":""}">${i}</button>`;
    } else if (i===p-3 || i===p+3) {
      html += `<span class="pag-dots">…</span>`;
    }
  }
  html += `<button onclick="irPagina(${p+1})" ${p===total?"disabled":""}>Sig →</button>`;
  el.innerHTML = html;
}

function irPagina(n) {
  const total = Math.ceil(resultados.length / POR_PAGINA);
  if (n < 1 || n > total) return;
  pagina = n;
  renderTabla();
  document.getElementById("resultsCard").scrollIntoView({ behavior: "smooth" });
}

/* ── CSV ── */
function descargarCSV() {
  if (!resultados.length) return;

  const cols = ["Código", "Nombre", "Estado", "Fecha Cierre"];
  const q = v => {
    const s = String(v ?? "");
    return s.includes(",") || s.includes('"') || s.includes("\n")
      ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const lineas = [cols.join(",")];
  resultados.forEach(r => lineas.push([
    q(r.codigo), q(r.nombre), q(r.estado), q(r.cierre)
  ].join(",")));

  const blob = new Blob(["\uFEFF" + lineas.join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `licitaciones_${hoy()}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ── Utilidades ── */
function mostrarError(msg) {
  const el = document.getElementById("errorMsg");
  el.textContent = msg;
  el.hidden = false;
}

function setLoading(show) {
  document.getElementById("overlay").hidden = !show;
  document.getElementById("btnBuscar").disabled = show;
}

function formatFecha(f) {
  if (!f) return "—";
  try {
    const d = new Date(f);
    if (isNaN(d)) return "—";
    return d.toLocaleDateString("es-CL", { day: "2-digit", month: "2-digit", year: "numeric" });
  } catch { return "—"; }
}

function resaltar(texto, termino) {
  if (!texto) return "";
  if (!termino) return esc(texto);
  return esc(texto).replace(
    new RegExp(termino.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"),
    m => `<mark>${m}</mark>`
  );
}

function esc(s) {
  const d = document.createElement("div");
  d.textContent = String(s ?? "");
  return d.innerHTML;
}

function hoy() {
  return new Date().toISOString().slice(0, 10);
}
