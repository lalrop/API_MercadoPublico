// ============================================
// CONSULTA MERCADOPÚBLICO - WEB APP
// ============================================

const CONFIG = {
    RESULTS_PER_PAGE: 20,
    STORAGE_KEY: 'mp_busquedas_guardadas',
    URL_LICITACION: 'https://www.mercadopublico.cl/Procurement/Modules/RFB/DetailsAcquisition.aspx?idlicitacion='
};

let appState = {
    resultados: [],
    busquedaActual: null,
    paginaActual: 1,
    busquedasGuardadas: {}
};

// ============================================
// INICIALIZACIÓN
// ============================================
document.addEventListener('DOMContentLoaded', () => {
    cargarBusquedasGuardadas();
    setupEventListeners();
    renderizarTags();
    appState.busquedaActual = { terminos: [] };
});

function setupEventListeners() {
    document.getElementById('searchForm').addEventListener('submit', handleBuscar);

    const textarea = document.getElementById('terminos');
    textarea.addEventListener('keydown', handleTerminosKeydown);
    textarea.addEventListener('paste', handleTerminosPaste);

    document.getElementById('filtroDiasToggle').addEventListener('change', toggleFiltroDias);
    document.getElementById('btnDescargarCSV').addEventListener('click', descargarCSV);
    document.getElementById('btnGuardarBusqueda').addEventListener('click', mostrarGuardarBusqueda);
}

// ============================================
// MANEJO DE TÉRMINOS (TAGS)
// ============================================
function handleTerminosKeydown(e) {
    if (e.key === 'Enter') {
        e.preventDefault();
        const value = e.target.value.trim();
        if (value) {
            value.split(',').map(t => t.trim()).filter(Boolean).forEach(agregarTag);
            e.target.value = '';
        }
    }
    if (e.key === 'Backspace' && !e.target.value) {
        const terminos = appState.busquedaActual?.terminos || [];
        if (terminos.length > 0) {
            terminos.pop();
            renderizarTags();
        }
    }
}

function handleTerminosPaste(e) {
    // Permitir pegar múltiples términos separados por comas o saltos de línea
    const texto = e.clipboardData?.getData('text') || '';
    if (texto.includes(',') || texto.includes('\n')) {
        e.preventDefault();
        texto.split(/[,\n]/).map(t => t.trim()).filter(Boolean).forEach(agregarTag);
    }
}

function agregarTag(termino) {
    const terminos = appState.busquedaActual?.terminos || [];
    const terminoLimpio = termino.trim().slice(0, 100);
    if (terminoLimpio && !terminos.map(t => t.toLowerCase()).includes(terminoLimpio.toLowerCase())) {
        terminos.push(terminoLimpio);
        if (!appState.busquedaActual) appState.busquedaActual = { terminos: [] };
        appState.busquedaActual.terminos = terminos;
        renderizarTags();
    }
}

function eliminarTag(index) {
    const terminos = appState.busquedaActual?.terminos || [];
    terminos.splice(index, 1);
    renderizarTags();
}

function renderizarTags() {
    const container = document.getElementById('tagsContainer');
    const terminos = appState.busquedaActual?.terminos || [];

    if (terminos.length === 0) {
        container.innerHTML = '';
        return;
    }

    container.innerHTML = terminos.map((tag, index) => `
        <span class="tag">
            ${escapeHtml(tag)}
            <button type="button" class="tag-remove" onclick="eliminarTag(${index})" title="Eliminar término">&times;</button>
        </span>
    `).join('');
}

// ============================================
// BÚSQUEDA — usa el Worker de Cloudflare
// ============================================
async function handleBuscar(e) {
    e.preventDefault();

    const estados = Array.from(document.querySelectorAll('input[name="estados"]:checked'))
        .map(cb => cb.value);

    // Agregar términos que estén en el textarea pero aún no como tags
    const terminosTexto = document.getElementById('terminos').value.trim();
    if (terminosTexto) {
        terminosTexto.split(',').map(t => t.trim()).filter(Boolean).forEach(agregarTag);
        document.getElementById('terminos').value = '';
    }

    const terminos = appState.busquedaActual?.terminos || [];

    if (estados.length === 0) {
        mostrarError('Selecciona al menos un estado de licitación');
        return;
    }
    if (terminos.length === 0) {
        mostrarError('Ingresa al menos un término de búsqueda (presiona Enter para agregarlo)');
        return;
    }

    const filtroDias = document.getElementById('filtroDiasToggle').checked ? {
        activo: true,
        dias_max: parseInt(document.getElementById('diasMax').value) || 30
    } : { activo: false };

    const busqueda = { estados, terminos, filtro_dias: filtroDias };
    appState.busquedaActual = busqueda;

    mostrarLoading(true, `Buscando en ${estados.length} estado(s)...`);

    try {
        const resultados = await consultarWorker(busqueda);
        appState.resultados = resultados;
        appState.paginaActual = 1;
        mostrarResultados();

        if (resultados.length === 0) {
            mostrarMensaje('No se encontraron licitaciones con esos criterios. Intenta otros términos o estados.', 'info');
        } else {
            mostrarMensaje(`Se encontraron ${resultados.length} licitación${resultados.length !== 1 ? 'es' : ''}`, 'success');
        }
    } catch (error) {
        console.error('Error en búsqueda:', error);
        if (error.message?.includes('Failed to fetch') || error.message?.includes('NetworkError')) {
            mostrarError('Error de conexión. Verifica tu internet e intenta nuevamente.');
        } else {
            mostrarError('Error al consultar: ' + error.message);
        }
    } finally {
        mostrarLoading(false);
    }
}

// Llama al Worker de Cloudflare en lugar de la API directamente
async function consultarWorker(busqueda) {
    const response = await fetch('/api/buscar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(busqueda)
    });

    if (!response.ok) {
        let mensaje = `Error del servidor (${response.status})`;
        try {
            const err = await response.json();
            if (err.error) mensaje = err.error;
        } catch { /* ignorar */ }
        throw new Error(mensaje);
    }

    const data = await response.json();

    if (!data.success) {
        throw new Error(data.error || 'Error desconocido en el servidor');
    }

    return data.resultados || [];
}

// ============================================
// MOSTRAR RESULTADOS
// ============================================
function mostrarResultados() {
    const section = document.getElementById('resultsSection');
    const statsBar = document.getElementById('statsBar');

    section.style.display = 'block';

    const total = appState.resultados.length;
    const porEstado = {};
    appState.resultados.forEach(r => {
        porEstado[r.Estado] = (porEstado[r.Estado] || 0) + 1;
    });

    const statsHTML = [
        `<div class="stat-item">
            <div class="stat-value">${total}</div>
            <div class="stat-label">Total encontradas</div>
        </div>`,
        ...Object.entries(porEstado).map(([estado, count]) => `
            <div class="stat-item">
                <div class="stat-value">${count}</div>
                <div class="stat-label">${capitalizar(estado)}</div>
            </div>
        `)
    ].join('');

    statsBar.innerHTML = statsHTML;

    renderizarTabla();
    section.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderizarTabla() {
    const tbody = document.getElementById('resultsTableBody');
    const start = (appState.paginaActual - 1) * CONFIG.RESULTS_PER_PAGE;
    const pagina = appState.resultados.slice(start, start + CONFIG.RESULTS_PER_PAGE);

    if (pagina.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:2rem;color:#666">No hay resultados para mostrar</td></tr>';
        renderizarPaginacion();
        return;
    }

    tbody.innerHTML = pagina.map(lic => {
        const urlLic = CONFIG.URL_LICITACION + encodeURIComponent(lic.CodigoExterno);
        const descripcionEscapada = escapeHtml(lic.Descripcion || '');
        const tooltipDesc = descripcionEscapada ? ` title="${descripcionEscapada.slice(0, 200)}${descripcionEscapada.length > 200 ? '...' : ''}"` : '';

        return `<tr>
            <td>
                <a href="${urlLic}" target="_blank" rel="noopener" class="codigo-link"
                   title="Ver licitación en MercadoPúblico">
                    ${escapeHtml(lic.CodigoExterno || '-')}
                </a>
            </td>
            <td>
                <span class="nombre-lic"${tooltipDesc}>${escapeHtml(lic.Nombre || 'Sin nombre')}</span>
                ${lic.TerminoEncontrado ? `<span class="termino-tag">${escapeHtml(lic.TerminoEncontrado)}</span>` : ''}
            </td>
            <td><span class="badge badge-${lic.Estado}">${capitalizar(lic.Estado)}</span></td>
            <td>
                <div class="organismo-nombre">${escapeHtml(lic.NombreOrganismo || 'No especificado')}</div>
                ${lic.RegionUnidad ? `<div class="organismo-region">${escapeHtml(lic.RegionUnidad)}</div>` : ''}
            </td>
            <td class="monto-cell">${formatearMonto(lic.MontoEstimado)}</td>
            <td class="fecha-cell">${formatearFecha(lic.FechaCierre)}</td>
        </tr>`;
    }).join('');

    renderizarPaginacion();
}

function renderizarPaginacion() {
    const totalPages = Math.ceil(appState.resultados.length / CONFIG.RESULTS_PER_PAGE);
    const pagination = document.getElementById('pagination');

    if (totalPages <= 1) {
        pagination.innerHTML = '';
        return;
    }

    const curr = appState.paginaActual;
    let html = `<button onclick="cambiarPagina(${curr - 1})" ${curr === 1 ? 'disabled' : ''}>← Anterior</button>`;

    for (let i = 1; i <= totalPages; i++) {
        if (i === 1 || i === totalPages || (i >= curr - 2 && i <= curr + 2)) {
            html += `<button onclick="cambiarPagina(${i})" class="${i === curr ? 'active' : ''}">${i}</button>`;
        } else if (i === curr - 3 || i === curr + 3) {
            html += `<span class="pagination-dots">…</span>`;
        }
    }

    html += `<button onclick="cambiarPagina(${curr + 1})" ${curr === totalPages ? 'disabled' : ''}>Siguiente →</button>`;
    pagination.innerHTML = html;
}

function cambiarPagina(pagina) {
    const totalPages = Math.ceil(appState.resultados.length / CONFIG.RESULTS_PER_PAGE);
    if (pagina < 1 || pagina > totalPages) return;
    appState.paginaActual = pagina;
    renderizarTabla();
    document.querySelector('.results-card').scrollIntoView({ behavior: 'smooth' });
}

// ============================================
// DESCARGAR CSV
// ============================================
function descargarCSV() {
    if (appState.resultados.length === 0) {
        mostrarError('No hay resultados para descargar');
        return;
    }

    const headers = ['Código', 'Nombre', 'Estado', 'Organismo', 'Región', 'Monto Estimado', 'Fecha Cierre', 'Término Encontrado'];

    const escapeCSV = (val) => {
        const str = String(val ?? '');
        return (str.includes(',') || str.includes('"') || str.includes('\n'))
            ? `"${str.replace(/"/g, '""')}"`
            : str;
    };

    const lineas = [headers.join(',')];
    for (const lic of appState.resultados) {
        lineas.push([
            escapeCSV(lic.CodigoExterno),
            escapeCSV(lic.Nombre),
            escapeCSV(capitalizar(lic.Estado)),
            escapeCSV(lic.NombreOrganismo),
            escapeCSV(lic.RegionUnidad),
            escapeCSV(lic.MontoEstimado),
            escapeCSV(lic.FechaCierre),
            escapeCSV(lic.TerminoEncontrado)
        ].join(','));
    }

    const csv = '\ufeff' + lineas.join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `licitaciones_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);

    mostrarMensaje(`CSV con ${appState.resultados.length} licitaciones descargado`, 'success');
}

// ============================================
// BÚSQUEDAS GUARDADAS
// ============================================
function cargarBusquedasGuardadas() {
    try {
        const guardadas = localStorage.getItem(CONFIG.STORAGE_KEY);
        if (guardadas) {
            appState.busquedasGuardadas = JSON.parse(guardadas);
            renderizarBusquedasGuardadas();
        }
    } catch (e) {
        console.error('Error cargando búsquedas guardadas:', e);
    }
}

function guardarBusquedas() {
    try {
        localStorage.setItem(CONFIG.STORAGE_KEY, JSON.stringify(appState.busquedasGuardadas));
    } catch (e) {
        console.error('Error guardando búsquedas:', e);
        mostrarError('No se pudo guardar (almacenamiento local lleno)');
    }
}

function renderizarBusquedasGuardadas() {
    const card = document.getElementById('savedSearchesCard');
    const list = document.getElementById('savedSearchesList');
    const busquedas = Object.entries(appState.busquedasGuardadas);

    if (busquedas.length === 0) {
        card.style.display = 'none';
        return;
    }

    card.style.display = 'block';
    list.innerHTML = busquedas.map(([nombre, datos]) => `
        <div class="saved-search-item">
            <div class="saved-search-info" onclick="cargarBusquedaGuardada('${escapeHtml(nombre)}')">
                <div class="saved-search-name">${escapeHtml(nombre)}</div>
                <div class="saved-search-details">
                    ${datos.estados.map(capitalizar).join(', ')} ·
                    ${datos.terminos.slice(0, 3).map(escapeHtml).join(', ')}${datos.terminos.length > 3 ? '…' : ''}
                    ${datos.filtro_dias?.activo ? ` · últimos ${datos.filtro_dias.dias_max} días` : ''}
                </div>
            </div>
            <div class="saved-search-actions">
                <button class="btn-icon-only" onclick="ejecutarBusquedaGuardada('${escapeHtml(nombre)}')" title="Ejecutar búsqueda">▶</button>
                <button class="btn-icon-only btn-icon-danger" onclick="eliminarBusquedaGuardada('${escapeHtml(nombre)}')" title="Eliminar">✕</button>
            </div>
        </div>
    `).join('');
}

function mostrarGuardarBusqueda() {
    if (!appState.busquedaActual || !appState.busquedaActual.terminos?.length) {
        mostrarError('Primero realiza una búsqueda para guardarla');
        return;
    }

    const nombre = prompt('Nombre para esta búsqueda:');
    if (!nombre?.trim()) return;
    const nombreLimpio = nombre.trim();

    if (appState.busquedasGuardadas[nombreLimpio]) {
        if (!confirm(`Ya existe una búsqueda con el nombre "${nombreLimpio}". ¿Sobrescribir?`)) return;
    }

    appState.busquedasGuardadas[nombreLimpio] = { ...appState.busquedaActual };
    guardarBusquedas();
    renderizarBusquedasGuardadas();
    mostrarMensaje(`Búsqueda "${nombreLimpio}" guardada`, 'success');
}

function cargarBusquedaGuardada(nombre) {
    const datos = appState.busquedasGuardadas[nombre];
    if (!datos) return;

    document.querySelectorAll('input[name="estados"]').forEach(cb => {
        cb.checked = datos.estados.includes(cb.value);
    });

    appState.busquedaActual = { ...datos, terminos: [...datos.terminos] };
    renderizarTags();

    const toggleDias = document.getElementById('filtroDiasToggle');
    const inputDias = document.getElementById('filtroDiasInput');
    if (datos.filtro_dias?.activo) {
        toggleDias.checked = true;
        document.getElementById('diasMax').value = datos.filtro_dias.dias_max;
        inputDias.style.display = 'flex';
    } else {
        toggleDias.checked = false;
        inputDias.style.display = 'none';
    }

    mostrarMensaje(`Búsqueda "${nombre}" cargada — haz clic en Buscar para ejecutarla`, 'info');
}

function ejecutarBusquedaGuardada(nombre) {
    cargarBusquedaGuardada(nombre);
    document.getElementById('searchForm').dispatchEvent(new Event('submit'));
}

function eliminarBusquedaGuardada(nombre) {
    if (!confirm(`¿Eliminar la búsqueda "${nombre}"?`)) return;
    delete appState.busquedasGuardadas[nombre];
    guardarBusquedas();
    renderizarBusquedasGuardadas();
    mostrarMensaje('Búsqueda eliminada', 'info');
}

// ============================================
// UTILIDADES
// ============================================
function toggleFiltroDias(e) {
    document.getElementById('filtroDiasInput').style.display = e.target.checked ? 'flex' : 'none';
}

function capitalizar(str) {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1);
}

function formatearMonto(monto) {
    if (!monto || monto === '0' || monto === 0) return '—';
    try {
        const num = parseFloat(monto);
        if (isNaN(num) || num === 0) return '—';
        return '$\u00a0' + num.toLocaleString('es-CL');
    } catch {
        return String(monto);
    }
}

function formatearFecha(fecha) {
    if (!fecha) return '—';
    try {
        const d = new Date(fecha);
        if (isNaN(d.getTime())) return '—';
        return d.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' });
    } catch {
        return fecha;
    }
}

function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = String(text);
    return div.innerHTML;
}

function mostrarLoading(show, mensaje = 'Buscando licitaciones...') {
    const overlay = document.getElementById('loadingOverlay');
    const btn = document.getElementById('btnBuscar');
    const loadingText = overlay.querySelector('.loading-text');

    overlay.style.display = show ? 'flex' : 'none';
    btn.disabled = show;
    if (loadingText) loadingText.textContent = mensaje;
}

function mostrarError(mensaje) {
    mostrarMensaje(mensaje, 'error');
}

function mostrarMensaje(mensaje, tipo = 'info') {
    // Eliminar mensajes anteriores del mismo tipo
    document.querySelectorAll(`.message-${tipo}`).forEach(m => m.remove());

    const msg = document.createElement('div');
    msg.className = `message message-${tipo}`;
    msg.textContent = mensaje;

    const main = document.querySelector('.main-content');
    main.insertBefore(msg, main.firstChild);

    const timeout = tipo === 'error' ? 7000 : 4000;
    setTimeout(() => msg.remove(), timeout);
}
