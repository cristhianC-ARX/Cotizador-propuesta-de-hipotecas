// ============================================================
// SUPABASE INTEGRATION - Cotizador de Hipotecas
// Pega este bloque JUSTO ANTES de </body> en tu HTML principal
// ============================================================

const SUPABASE_URL = 'https://njlvzkdqurcncjgqtizi.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5qbHZ6a2RxdXJjbmNqZ3F0aXppIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ2NDQwNjIsImV4cCI6MjA5MDIyMDA2Mn0.FA2z2__GKIzw7cZ6HvnVz11eoTBzDL2M5-17uZuMpAs';

// ── Helpers ──────────────────────────────────────────────────
async function supabaseFetch(path, method = 'GET', body = null) {
  const opts = {
    method,
    headers: {
      'Content-Type': 'application/json',
      'apikey': SUPABASE_KEY,
      'Authorization': `Bearer ${SUPABASE_KEY}`,
      'Prefer': method === 'POST' ? 'return=representation' : ''
    }
  };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, opts);
  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.message || 'Error en Supabase');
  }
  return method === 'DELETE' ? null : res.json();
}

// ── Recolectar todos los datos del formulario ─────────────────
function recolectarDatos() {
  // Hipotecas previas
  const hipotecas = [];
  document.querySelectorAll('.hipoteca-previa').forEach(h => {
    hipotecas.push({
      monto: parseFloat(h.querySelector('[name="monto-hipoteca"]')?.value) || 0,
      acreedor: h.querySelector('[name="acreedor"]')?.value || '',
      monto_ctp: parseFloat(h.querySelector('[name="monto-ctp"]')?.value) || 0
    });
  });

  // Gastos legales desde gastosStore
  const gastosLegales = (typeof gastosStore !== 'undefined') ? gastosStore.items.map(g => ({
    tipo: g.tipo,
    cantidad: g.cantidad,
    honorario: g.honorario,
    reembolso: g.reembolso,
    retenido: g.retenido,
    reembolso_ctp: g.reemborsoCTP
  })) : [];

  // Otros gastos
  const otrosGastos = [];
  document.querySelectorAll('#lista-otros-gastos .eliminar-otro-gasto').forEach(btn => {
    const item = btn.closest('div.flex');
    if (item) {
      otrosGastos.push({
        nombre: item.querySelector('.font-medium')?.textContent || '',
        costo: parseFloat(item.querySelector('.otro-gasto-cost')?.value) || 0
      });
    }
  });

  // Desembolsos
  const desembolsos = [];
  document.querySelectorAll('#desembolsos-container tr').forEach(row => {
    const beneficiario = row.querySelector('input[placeholder="Beneficiario"]')?.value || '';
    const monto = parseFloat(row.querySelector('input[type="number"]')?.value) || 0;
    if (beneficiario && monto > 0) {
      desembolsos.push({
        tipo: row.querySelector('select:first-child')?.value || '',
        beneficiario,
        monto,
        concepto: row.querySelector('td:nth-child(4) select')?.value || ''
      });
    }
  });

  // Resumen financiero del DOM
  const resumen = {};
  ['desglose-monto', 'desglose-intereses-mes', 'desglose-intereses-adelantados',
    'desglose-corretaje', 'desglose-gastos-admin', 'desglose-subtotal',
    'desglose-honorarios', 'desglose-timbre', 'desglose-registro', 'desglose-timbres',
    'desglose-otros-gastos-legales', 'desglose-otros-gastos',
    'desglose-total-gastos', 'desglose-total-recibe'].forEach(id => {
      const el = document.getElementById(id);
      if (el) resumen[id] = el.textContent;
    });

  return {
    empresa: document.getElementById('empresa')?.value || '',
    fecha_desembolso: document.getElementById('fecha-formulario')?.value || null,
    tipo_solicitud: document.getElementById('tipo-solicitud')?.value || '',
    cliente: document.getElementById('cliente')?.value || '',
    dpi: document.getElementById('dpi')?.value || '',
    nit: document.getElementById('nit')?.value || '',
    asesor: document.getElementById('asesor')?.options[document.getElementById('asesor')?.selectedIndex]?.text || '',
    moneda: document.getElementById('moneda')?.value || 'GTQ',
    tipo_prestamo: document.getElementById('tipo-prestamo')?.value || '',
    capital: parseFloat(document.getElementById('capital')?.value) || 0,
    interes: parseFloat(document.getElementById('interes')?.value) || 0,
    corretaje: parseFloat(document.getElementById('corretaje')?.value) || 0,
    gastos_admin: parseFloat(document.getElementById('gastos-admin')?.value) || 0,
    legal: parseFloat(document.getElementById('legal')?.value) || 0,
    cantidad_fincas: parseInt(document.getElementById('cantidad-fincas')?.value) || 0,
    meses_adelantar: parseInt(document.getElementById('meses-adelantar')?.value) || 0,
    tipo_impuesto: document.getElementById('tipo-impuesto')?.value || '',
    valor_rgp: parseFloat(document.getElementById('valor-rgp')?.value) || 0,
    valor_catastro: parseFloat(document.getElementById('valor-catastro')?.value) || 0,
    cancela_hipoteca: document.getElementById('cancela-hipoteca')?.checked || false,
    hipotecas_previas: hipotecas,
    gastos_legales: gastosLegales,
    otros_gastos: otrosGastos,
    desembolsos: desembolsos,
    resumen_financiero: resumen
  };
}

// ── Estado de edición ─────────────────────────────────────────
let modoEdicion = false;      // true cuando se cargó una cotización por token
let tokenActivo = null;       // token del registro que se está editando
let datosOriginales = null;   // snapshot de los datos antes de editar

// ── Guardar cotización (nuevo o actualización) ────────────────
async function guardarCotizacion() {
  const btn = document.getElementById('btn-guardar-supabase');
  const datos = recolectarDatos();

  if (!datos.cliente || !datos.capital) {
    mostrarToast('⚠️ Primero calcula la cotización antes de guardar.', 'warning');
    return;
  }

  btn.disabled = true;

  // ── MODO EDICIÓN: actualizar registro existente ──
  if (modoEdicion && tokenActivo) {
    btn.innerHTML = '<span class="sb-spinner"></span> Actualizando...';
    try {
      // Etiquetas legibles para cada campo
      const etiquetas = {
        cliente: 'Cliente', dpi: 'DPI', nit: 'NIT', empresa: 'Empresa',
        asesor: 'Asesor', capital: 'Capital', interes: '% Interés',
        corretaje: '% Corretaje', gastos_admin: '% Gastos Admin', legal: '% Legal',
        tipo_prestamo: 'Tipo préstamo', moneda: 'Moneda',
        fecha_desembolso: 'Fecha desembolso', tipo_solicitud: 'Tipo solicitud',
        meses_adelantar: 'Meses adelantados', cantidad_fincas: 'Cant. fincas',
        tipo_impuesto: 'Tipo impuesto', valor_rgp: 'Valor RGP',
        valor_catastro: 'Valor catastro'
      };

      // Detectar cambios con valor anterior y nuevo
      const cambios = [];
      Object.keys(etiquetas).forEach(campo => {
        const antes = String(datosOriginales?.[campo] ?? '');
        const despues = String(datos[campo] ?? '');
        if (antes !== despues) {
          cambios.push({
            campo,
            etiqueta: etiquetas[campo],
            antes,
            despues
          });
        }
      });

      const payload = {
        ...datos,
        fue_editado: true,
        editado_at: new Date().toISOString(),
        campos_editados: cambios
      };

      const res = await fetch(
        `${SUPABASE_URL}/rest/v1/cotizaciones?edit_token=eq.${tokenActivo}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'apikey': SUPABASE_KEY,
            'Authorization': `Bearer ${SUPABASE_KEY}`,
            'Prefer': 'return=representation'
          },
          body: JSON.stringify(payload)
        }
      );

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.message || 'Error al actualizar');
      }

      mostrarToast('✅ Cotización actualizada correctamente', 'success');
      salirModoEdicion();
    } catch (err) {
      console.error(err);
      mostrarToast('❌ Error al actualizar: ' + err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.innerHTML = '<i class="fas fa-save mr-1"></i> Actualizar';
    }
    return;
  }

  // ── MODO NORMAL: crear nuevo registro ──
  btn.innerHTML = '<span class="sb-spinner"></span> Guardando...';
  try {
    const resultado = await supabaseFetch('cotizaciones', 'POST', datos);
    const registro = Array.isArray(resultado) ? resultado[0] : resultado;
    const token = registro.edit_token;
    localStorage.setItem('ultimo_token', token);
    mostrarModalToken(token, datos.cliente);
  } catch (err) {
    console.error(err);
    mostrarToast('❌ Error al guardar: ' + err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-cloud-upload-alt mr-1"></i> Guardar';
  }
}

// ── Cargar cotización por token ───────────────────────────────
async function cargarPorToken() {
  const input = document.getElementById('sb-token-input');
  const token = input?.value?.trim();
  if (!token) {
    mostrarToast('⚠️ Ingresa un token válido', 'warning');
    return;
  }

  const btn = document.getElementById('btn-cargar-token');
  btn.disabled = true;
  btn.innerHTML = '<span class="sb-spinner"></span>';

  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/cotizaciones?edit_token=eq.${token}&select=*`,
      {
        headers: {
          'apikey': SUPABASE_KEY,
          'Authorization': `Bearer ${SUPABASE_KEY}`
        }
      }
    );
    const data = await res.json();
    if (!data || data.length === 0) {
      mostrarToast('❌ Token no encontrado. Verifica e intenta de nuevo.', 'error');
      return;
    }

    const cotizacion = data[0];
    datosOriginales = { ...cotizacion };
    tokenActivo = token;
    llenarFormulario(cotizacion);
    activarModoEdicion(cotizacion.cliente);
    mostrarToast(`✅ Cotización de ${cotizacion.cliente} cargada`, 'success');
  } catch (err) {
    mostrarToast('❌ Error al cargar: ' + err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-download"></i>';
  }
}

// ── Llenar formulario completo con datos del registro ─────────
function llenarFormulario(c) {
  const set = (id, val) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (el.type === 'checkbox') el.checked = !!val;
    else el.value = val ?? '';
  };

  // ── Campos simples ──
  set('empresa', c.empresa);
  set('fecha-formulario', c.fecha_desembolso);
  set('tipo-solicitud', c.tipo_solicitud);
  set('cliente', c.cliente);
  set('dpi', c.dpi);
  set('nit', c.nit);
  set('moneda', c.moneda);
  set('tipo-prestamo', c.tipo_prestamo);
  set('capital', c.capital);
  set('interes', c.interes);
  set('corretaje', c.corretaje);
  set('gastos-admin', c.gastos_admin);
  set('legal', c.legal);
  set('cantidad-fincas', c.cantidad_fincas);
  set('meses-adelantar', c.meses_adelantar);
  set('tipo-impuesto', c.tipo_impuesto);
  set('valor-rgp', c.valor_rgp);
  set('valor-catastro', c.valor_catastro);
  set('cancela-hipoteca', c.cancela_hipoteca);

  // Símbolo de moneda
  const simbolo = c.moneda === 'USD' ? '$' : 'Q';
  document.querySelectorAll('#simbolo-moneda, .input-group-text').forEach(el => {
    el.textContent = simbolo;
  });

  // Empresa en header
  const headerEmpresa = document.getElementById('header-empresa');
  const printEmpresa = document.getElementById('print-empresa');
  if (headerEmpresa) headerEmpresa.textContent = c.empresa === 'Coopexpress' ? 'COOPEXPRESS' : '';
  if (printEmpresa) printEmpresa.textContent = c.empresa === 'Coopexpress' ? 'COOPEXPRESS' : '';

  // Asesor por texto
  const asesorSel = document.getElementById('asesor');
  if (asesorSel && c.asesor) {
    for (let opt of asesorSel.options) {
      if (opt.text === c.asesor) { asesorSel.value = opt.value; break; }
    }
  }

  // Hipotecas previas
  const hipContainer = document.getElementById('hipotecas-previas-container');
  const addHipBtn = document.getElementById('add-hipoteca');
  if (hipContainer && (c.hipotecas_previas || []).length > 0) {
    // Limpiar hipotecas existentes excepto la primera
    const existentes = hipContainer.querySelectorAll('.hipoteca-previa');
    existentes.forEach((h, i) => { if (i > 0) h.remove(); });

    c.hipotecas_previas.forEach((hip, idx) => {
      let hipEl;
      if (idx === 0) {
        hipEl = hipContainer.querySelector('.hipoteca-previa');
      } else {
        // Clonar la primera
        hipEl = hipContainer.querySelector('.hipoteca-previa').cloneNode(true);
        hipEl.querySelector('h3').textContent = `Hipoteca Previa ${idx + 1}`;
        hipEl.querySelector('.btn-eliminar-hipoteca').disabled = false;
        addHipBtn.before(hipEl);
      }
      if (!hipEl) return;
      hipEl.querySelector('[name="monto-hipoteca"]').value = hip.monto || '';
      hipEl.querySelector('[name="acreedor"]').value = hip.acreedor || '';
      hipEl.querySelector('[name="monto-ctp"]').value = hip.monto_ctp || '';
    });

    // Habilitar botones eliminar si hay más de una
    if (c.hipotecas_previas.length > 1) {
      hipContainer.querySelectorAll('.btn-eliminar-hipoteca').forEach(btn => btn.disabled = false);
    }
  }

  // Mostrar/ocultar contenedor de hipotecas según checkbox
  const hipotecasContainer = document.getElementById('hipotecas-previas-container');
  if (hipotecasContainer) {
    hipotecasContainer.style.display = c.cancela_hipoteca ? 'block' : 'none';
  }

  // ── Gastos legales ──
  if (typeof gastosStore !== 'undefined') {
    gastosStore.items = [];
    (c.gastos_legales || []).forEach(g => {
      gastosStore.items.push({
        id: Date.now() + Math.random(),
        tipo: g.tipo,
        cantidad: g.cantidad || 1,
        honorario: parseFloat(g.honorario) || 0,
        reembolso: parseFloat(g.reembolso) || 0,
        retenido: parseFloat(g.retenido) || 0,
        reemborsoCTP: parseFloat(g.reembolso_ctp) || 0,
        total: (parseFloat(g.honorario) || 0) + (parseFloat(g.reembolso) || 0) + (parseFloat(g.retenido) || 0) + (parseFloat(g.reembolso_ctp) || 0)
      });
    });
    gastosStore.renderAll();
  }

  // ── Otros gastos ──
  const listaOtros = document.getElementById('lista-otros-gastos');
  const noOtros = document.getElementById('no-otros-gastos');
  if (listaOtros) {
    // Limpiar items existentes (excepto el mensaje vacío)
    Array.from(listaOtros.querySelectorAll('div.flex')).forEach(el => el.remove());

    const otrosGastos = c.otros_gastos || [];
    if (otrosGastos.length > 0) {
      if (noOtros) noOtros.style.display = 'none';
      otrosGastos.forEach(g => {
        const item = document.createElement('div');
        item.className = 'flex justify-between items-center p-2 mb-2 bg-white border rounded';
        item.innerHTML = `
          <div>
            <p class="font-medium">${g.nombre}</p>
            <p class="text-sm text-gray-600">Costo: Q ${parseFloat(g.costo).toFixed(2)}</p>
            <input type="hidden" class="otro-gasto-value" value="${g.nombre}">
            <input type="hidden" class="otro-gasto-cost" value="${g.costo}">
          </div>
          <button class="eliminar-otro-gasto text-red-500 hover:text-red-700">
            <i class="fas fa-trash"></i>
          </button>
        `;
        listaOtros.appendChild(item);
      });
    } else {
      if (noOtros) noOtros.style.display = 'block';
    }
  }

  // ── Desembolsos ──
  const desembolsosContainer = document.getElementById('desembolsos-container');
  if (desembolsosContainer) {
    desembolsosContainer.innerHTML = '';
    const desembolsos = c.desembolsos || [];
    if (desembolsos.length === 0) {
      // Agregar al menos una fila vacía
      if (typeof addNewDesembolsoRow === 'function') addNewDesembolsoRow();
    } else {
      desembolsos.forEach(d => {
        if (typeof addNewDesembolsoRow === 'function') addNewDesembolsoRow();
        const rows = desembolsosContainer.querySelectorAll('tr');
        const row = rows[rows.length - 1];
        if (!row) return;

        // Tipo desembolso
        const sel1 = row.querySelector('select:first-child') || row.querySelector('td:first-child select');
        if (sel1) sel1.value = d.tipo || '';

        // Beneficiario
        const benInput = row.querySelector('input[placeholder="Beneficiario"]');
        if (benInput) benInput.value = d.beneficiario || '';

        // Monto
        const montoInput = row.querySelector('input[type="number"]');
        if (montoInput) montoInput.value = d.monto || 0;

        // Concepto
        const sel4 = row.querySelector('td:nth-child(4) select');
        if (sel4) sel4.value = d.concepto || '';
      });
    }
  }

  // Disparar eventos para que el cotizador recalcule visualmente
  ['empresa', 'capital', 'interes', 'corretaje', 'gastos-admin', 'legal',
    'meses-adelantar', 'cantidad-fincas', 'valor-rgp', 'valor-catastro', 'moneda'].forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
}

// ── Activar / salir modo edición ─────────────────────────────
function activarModoEdicion(nombreCliente) {
  modoEdicion = true;
  const banner = document.getElementById('sb-edicion-banner');
  if (banner) {
    banner.style.display = 'flex';
    document.getElementById('sb-edicion-nombre').textContent = nombreCliente || 'cliente';
  }
  const btnGuardar = document.getElementById('btn-guardar-supabase');
  if (btnGuardar) {
    btnGuardar.innerHTML = '<i class="fas fa-save mr-1"></i> Actualizar';
    btnGuardar.style.background = 'linear-gradient(135deg, #3B82F6, #1D4ED8)';
    btnGuardar.style.boxShadow = '0 2px 8px rgba(59,130,246,0.35)';
  }
  // Limpiar el input del token
  const input = document.getElementById('sb-token-input');
  if (input) input.value = '';
}

function salirModoEdicion() {
  modoEdicion = false;
  tokenActivo = null;
  datosOriginales = null;
  const banner = document.getElementById('sb-edicion-banner');
  if (banner) banner.style.display = 'none';
  const btnGuardar = document.getElementById('btn-guardar-supabase');
  if (btnGuardar) {
    btnGuardar.innerHTML = '<i class="fas fa-cloud-upload-alt mr-1"></i> Guardar';
    btnGuardar.style.background = 'linear-gradient(135deg, #00B884, #009970)';
    btnGuardar.style.boxShadow = '0 2px 8px rgba(0,184,132,0.3)';
  }
}

// ── Modal con el token ────────────────────────────────────────
function mostrarModalToken(token, cliente) {
  const enlace = `${window.location.origin}/ver-cotizacion.html?token=${token}`;

  const modal = document.createElement('div');
  modal.id = 'modal-token';
  modal.innerHTML = `
    <div class="sb-modal-overlay">
      <div class="sb-modal-box">
        <div class="sb-modal-header">
          <div class="sb-check-icon">✓</div>
          <h2>¡Cotización guardada!</h2>
          <p>Para <strong>${cliente}</strong></p>
        </div>
        <div class="sb-modal-body">
          <p class="sb-label">Token de acceso del cliente</p>
          <div class="sb-token-box">
            <span id="sb-token-text">${token}</span>
            <button onclick="copiarToken('${token}')" class="sb-copy-btn" title="Copiar">
              <i class="fas fa-copy"></i>
            </button>
          </div>
          <p class="sb-hint">⚠️ Comparte este token con el cliente. Con él podrá ver y editar su cotización.</p>

          <p class="sb-label" style="margin-top:16px">Enlace directo</p>
          <div class="sb-token-box">
            <span style="font-size:11px;word-break:break-all">${enlace}</span>
            <button onclick="copiarToken('${enlace}')" class="sb-copy-btn" title="Copiar enlace">
              <i class="fas fa-link"></i>
            </button>
          </div>
        </div>
        <div class="sb-modal-footer">
          <button onclick="document.getElementById('modal-token').remove()" class="sb-btn-cerrar">Cerrar</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
}

function copiarToken(texto) {
  navigator.clipboard.writeText(texto).then(() => {
    mostrarToast('✅ Copiado al portapapeles', 'success');
  });
}

// ── Toast notifications ───────────────────────────────────────
function mostrarToast(msg, tipo = 'success') {
  const t = document.createElement('div');
  t.className = `sb-toast sb-toast-${tipo}`;
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.classList.add('sb-toast-show'), 10);
  setTimeout(() => { t.classList.remove('sb-toast-show'); setTimeout(() => t.remove(), 400); }, 3500);
}

// ── Inyectar botón y estilos cuando el DOM esté listo ─────────
document.addEventListener('DOMContentLoaded', function () {

  // Agregar botón "Guardar" junto al botón PDF
  const btnPDF = document.getElementById('save-pdf-btn');
  if (btnPDF) {
    const btnGuardar = document.createElement('button');
    btnGuardar.id = 'btn-guardar-supabase';
    btnGuardar.innerHTML = '<i class="fas fa-cloud-upload-alt mr-1"></i> Guardar';
    btnGuardar.className = 'sb-guardar-btn';
    btnGuardar.addEventListener('click', guardarCotizacion);
    btnPDF.parentNode.insertBefore(btnGuardar, btnPDF);
  }

  // ── Campo de token para cargar cotización existente ──────────
  const tokenWrap = document.createElement('div');
  tokenWrap.id = 'sb-token-wrap';
  tokenWrap.innerHTML = `
    <div class="sb-token-load-header">
      <span class="sb-token-load-label"><i class="fas fa-key"></i> Cargar cotización existente</span>
      <button class="sb-token-close" onclick="document.getElementById('sb-token-wrap').style.display='none'" title="Cerrar">
        <i class="fas fa-times"></i>
      </button>
    </div>
    <div class="sb-token-load-row">
      <input type="text" id="sb-token-input" class="sb-token-load-input"
        placeholder="Pega el token para editar una cotización..."
        onkeydown="if(event.key==='Enter') cargarPorToken()">
      <button id="btn-cargar-token" class="sb-token-load-btn" onclick="cargarPorToken()" title="Cargar">
        <i class="fas fa-arrow-right"></i> Cargar
      </button>
    </div>
  `;
  document.body.appendChild(tokenWrap);

  // ── Banner de modo edición ────────────────────────────────────
  const banner = document.createElement('div');
  banner.id = 'sb-edicion-banner';
  banner.style.display = 'none';
  banner.innerHTML = `
    <i class="fas fa-pencil-alt"></i>
    Modo edición — Cotización de <strong id="sb-edicion-nombre"></strong>
    <button onclick="salirModoEdicion()" class="sb-banner-salir" title="Cancelar edición">
      <i class="fas fa-times"></i> Cancelar
    </button>
  `;
  document.body.appendChild(banner);

  // ── Botón discreto de acceso admin ──────────────────────────
  const btnAdmin = document.createElement('button');
  btnAdmin.id = 'btn-admin-discreto';
  btnAdmin.title = '';
  btnAdmin.innerHTML = '<i class="fas fa-lock"></i>';
  btnAdmin.addEventListener('click', () => {
    window.location.href = 'admin.html';
  });
  document.body.appendChild(btnAdmin);

  // Estilos del módulo
  const style = document.createElement('style');
  style.textContent = `
    .sb-guardar-btn {
      background: linear-gradient(135deg, #00B884, #009970);
      color: white;
      border: none;
      padding: 6px 14px;
      border-radius: 6px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin-right: 8px;
      box-shadow: 0 2px 8px rgba(0,184,132,0.3);
      transition: all 0.2s;
    }
    .sb-guardar-btn:hover { transform: translateY(-1px); box-shadow: 0 4px 12px rgba(0,184,132,0.4); }
    .sb-guardar-btn:disabled { opacity: 0.6; cursor: not-allowed; transform: none; }

    .sb-spinner {
      width: 14px; height: 14px;
      border: 2px solid rgba(255,255,255,0.4);
      border-top-color: white;
      border-radius: 50%;
      display: inline-block;
      animation: sb-spin 0.7s linear infinite;
    }
    @keyframes sb-spin { to { transform: rotate(360deg); } }

    .sb-modal-overlay {
      position: fixed; inset: 0;
      background: rgba(0,0,0,0.6);
      display: flex; align-items: center; justify-content: center;
      z-index: 99999;
      animation: sb-fade-in 0.2s ease;
    }
    @keyframes sb-fade-in { from { opacity: 0; } to { opacity: 1; } }

    .sb-modal-box {
      background: white;
      border-radius: 16px;
      width: 90%;
      max-width: 500px;
      box-shadow: 0 20px 60px rgba(0,0,0,0.3);
      overflow: hidden;
      animation: sb-slide-up 0.3s ease;
    }
    @keyframes sb-slide-up { from { transform: translateY(30px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }

    .sb-modal-header {
      background: linear-gradient(135deg, #00B884, #009970);
      color: white;
      padding: 28px 24px 20px;
      text-align: center;
    }
    .sb-check-icon {
      width: 52px; height: 52px;
      background: rgba(255,255,255,0.25);
      border-radius: 50%;
      display: flex; align-items: center; justify-content: center;
      font-size: 24px; font-weight: bold;
      margin: 0 auto 12px;
    }
    .sb-modal-header h2 { font-size: 20px; font-weight: 700; margin-bottom: 4px; }
    .sb-modal-header p { opacity: 0.85; font-size: 14px; }

    .sb-modal-body { padding: 24px; }
    .sb-label { font-size: 12px; font-weight: 600; color: #666; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px; }

    .sb-token-box {
      display: flex;
      align-items: center;
      background: #f4f4f6;
      border: 1px solid #e0e0e5;
      border-radius: 8px;
      padding: 10px 12px;
      gap: 10px;
      font-family: monospace;
      font-size: 13px;
      color: #333;
      word-break: break-all;
    }
    .sb-token-box span { flex: 1; }
    .sb-copy-btn {
      background: #FF6B00;
      color: white;
      border: none;
      border-radius: 6px;
      width: 32px; height: 32px;
      display: flex; align-items: center; justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      transition: all 0.2s;
    }
    .sb-copy-btn:hover { background: #E05600; }

    .sb-hint {
      margin-top: 12px;
      font-size: 12px;
      color: #888;
      background: #fffbea;
      border: 1px solid #ffe58f;
      border-radius: 6px;
      padding: 10px;
    }

    .sb-modal-footer {
      padding: 16px 24px;
      border-top: 1px solid #eee;
      display: flex;
      justify-content: flex-end;
    }
    .sb-btn-cerrar {
      background: #f0f0f2;
      border: none;
      border-radius: 8px;
      padding: 10px 24px;
      font-weight: 600;
      cursor: pointer;
      font-size: 14px;
      transition: all 0.2s;
    }
    .sb-btn-cerrar:hover { background: #e0e0e4; }

    .sb-toast {
      position: fixed;
      bottom: 24px; right: 24px;
      background: #222;
      color: white;
      padding: 12px 20px;
      border-radius: 8px;
      font-size: 14px;
      font-weight: 500;
      z-index: 999999;
      opacity: 0;
      transform: translateY(10px);
      transition: all 0.3s;
      box-shadow: 0 4px 16px rgba(0,0,0,0.2);
    }
    .sb-toast-show { opacity: 1; transform: translateY(0); }
    .sb-toast-success { background: #00B884; }
    .sb-toast-warning { background: #FFB800; color: #333; }
    .sb-toast-error { background: #FF5252; }

    /* ── Campo cargar por token (panel flotante) ── */
    #sb-token-wrap {
      position: fixed;
      top: 16px;
      right: 16px;
      z-index: 9999;
      background: white;
      border: 1.5px solid rgba(255,107,0,0.25);
      border-radius: 12px;
      padding: 12px 14px;
      box-shadow: 0 4px 20px rgba(255,107,0,0.12);
      min-width: 320px;
      max-width: 380px;
    }
    .sb-token-load-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 8px;
    }
    .sb-token-load-label {
      font-size: 11px;
      font-weight: 700;
      color: #FF6B00;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .sb-token-close {
      background: none;
      border: none;
      color: #bbb;
      font-size: 12px;
      cursor: pointer;
      padding: 2px 5px;
      border-radius: 4px;
      transition: all 0.2s;
      line-height: 1;
    }
    .sb-token-close:hover { color: #FF6B00; background: rgba(255,107,0,0.08); }
    .sb-token-load-row {
      display: flex;
      gap: 8px;
      align-items: center;
    }
    .sb-token-load-input {
      flex: 1;
      border: 1.5px solid #e8e0d8;
      border-radius: 7px;
      padding: 8px 12px;
      font-size: 12px;
      font-family: monospace;
      color: #333;
      outline: none;
      transition: border-color 0.2s;
      background: #fdf8f4;
      min-width: 0;
    }
    .sb-token-load-input:focus { border-color: #FF6B00; box-shadow: 0 0 0 3px rgba(255,107,0,0.10); background: white; }
    .sb-token-load-input::placeholder { color: #ccc; font-family: sans-serif; font-size: 11px; }
    .sb-token-load-btn {
      height: 36px;
      padding: 0 14px;
      background: linear-gradient(135deg, #FF6B00, #C94E00);
      color: white;
      border: none;
      border-radius: 7px;
      cursor: pointer;
      display: flex; align-items: center; justify-content: center;
      gap: 6px;
      font-size: 12px;
      font-weight: 600;
      white-space: nowrap;
      flex-shrink: 0;
      transition: all 0.2s;
      box-shadow: 0 2px 8px rgba(255,107,0,0.30);
    }
    .sb-token-load-btn:hover { transform: translateY(-1px); box-shadow: 0 4px 12px rgba(255,107,0,0.40); }
    .sb-token-load-btn:disabled { opacity: 0.6; cursor: not-allowed; transform: none; }

    /* ── Banner modo edición ── */
    #sb-edicion-banner {
      position: fixed;
      top: 0; left: 0; right: 0;
      background: linear-gradient(135deg, #3B82F6, #1D4ED8);
      color: white;
      padding: 10px 20px;
      font-size: 13px;
      font-weight: 600;
      display: flex;
      align-items: center;
      gap: 10px;
      z-index: 99998;
      box-shadow: 0 2px 12px rgba(59,130,246,0.4);
      animation: sb-slide-down 0.3s ease;
    }
    @keyframes sb-slide-down { from { transform: translateY(-100%); } to { transform: translateY(0); } }
    #sb-edicion-banner strong { color: #BAE6FD; }
    .sb-banner-salir {
      margin-left: auto;
      background: rgba(255,255,255,0.2);
      border: 1px solid rgba(255,255,255,0.3);
      color: white;
      border-radius: 6px;
      padding: 5px 12px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      display: flex; align-items: center; gap: 6px;
      transition: all 0.2s;
    }
    .sb-banner-salir:hover { background: rgba(255,255,255,0.35); }

    /* ── Botón admin discreto ── */
    #btn-admin-discreto {
      position: fixed;
      bottom: 16px;
      left: 16px;
      width: 28px;
      height: 28px;
      background: transparent;
      border: none;
      border-radius: 50%;
      color: rgba(150,150,150,0.25);
      font-size: 11px;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: center;
      transition: all 0.3s ease;
      z-index: 100;
      padding: 0;
    }
    #btn-admin-discreto:hover {
      color: rgba(255,107,0,0.7);
      background: rgba(255,107,0,0.08);
      transform: scale(1.15);
    }
  `;
  document.head.appendChild(style);
});