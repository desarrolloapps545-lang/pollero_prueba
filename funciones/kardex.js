// Kardex - Consulta de existencias, peso y valor de inventario
document.addEventListener('DOMContentLoaded', async () => {
    const usuario = await window.protegerPagina('kardex');
    if (!usuario) return;

    const userNameEl = document.getElementById('userName');
    if (userNameEl) userNameEl.textContent = usuario.nombre;
    const sidebarUserName = document.getElementById('sidebarUserName');
    if (sidebarUserName) sidebarUserName.textContent = usuario.nombre;
    const sidebarUserRol = document.getElementById('sidebarUserRol');
    if (sidebarUserRol) sidebarUserRol.textContent = usuario.rol;

    const esAdmin = usuario && String(usuario.rol).trim().toLowerCase() === 'administrador';
    if (!esAdmin) {
        document.querySelectorAll('[data-page="usuarios"], [data-page="facturacion"], [data-page="kardex"], [data-page="finanzas"], [data-page="dashboard"]').forEach(el => {
            el.style.display = 'none';
        });
    }

    const handleLogout = async () => {
        await window.supabaseClient.auth.signOut();
        window.location.href = 'index.html';
    };
    const logoutBtn = document.getElementById('logoutBtn');
    const sidebarLogoutBtn = document.getElementById('sidebarLogoutBtn');
    if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);
    if (sidebarLogoutBtn) sidebarLogoutBtn.addEventListener('click', handleLogout);

    // Elementos del DOM
    const filterProveedor = document.getElementById('filterProveedor');
    const filterFecha = document.getElementById('filterFecha');
    const btnFiltrar = document.getElementById('btnFiltrar');
    const btnLimpiar = document.getElementById('btnLimpiar');
    const kardexBody = document.getElementById('kardexBody');
    const kardexVacio = document.getElementById('kardexVacio');
    const totalPeso = document.getElementById('totalPeso');
    const totalBultos = document.getElementById('totalBultos');
    const totalValor = document.getElementById('totalValor');

    // Modal para precio de UN producto
    const modalPrecio = document.getElementById('modalPrecio');
    const modalPrecioTitle = document.getElementById('modalPrecioTitle');
    const formPrecio = document.getElementById('formPrecio');
    const inputPrecio = document.getElementById('inputPrecio');
    const inputProducto = document.getElementById('inputProducto');
    let currentInventarioId = null;
    let currentFechaInventario = '';
    let currentProducto = '';
    let scrollPosition = 0;

    // Cargar proveedores desde tabla proveedores
    async function cargarProveedores() {
        try {
            const { data, error } = await window.supabaseClient
                .from('proveedores')
                .select('proveedor')
                .order('proveedor');

            if (error) throw error;

            filterProveedor.innerHTML = '<option value="">Seleccione proveedor</option>';
            data?.forEach(p => {
                const opt = document.createElement('option');
                opt.value = p.proveedor;
                opt.textContent = p.proveedor;
                filterProveedor.appendChild(opt);
            });
        } catch (error) {
            console.error('Error cargando proveedores:', error);
        }
    }

    // Obtener precios de venta guardados en kardex para un inventario_id
    async function obtenerPreciosGuardados(inventarioId) {
        try {
            const { data, error } = await window.supabaseClient
                .from('kardex')
                .select('precio_venta')
                .eq('inventario_id', inventarioId)
                .order('created_at', { ascending: false })
                .limit(1);

            if (error) throw error;
            return data?.[0]?.precio_venta || {};
        } catch (error) {
            console.error('Error obteniendo precios guardados:', error);
            return {};
        }
    }

    // Cargar y mostrar kardex
    async function cargarKardex() {
        const proveedor = filterProveedor.value;
        const fecha = filterFecha.value;

        if (!proveedor || !fecha) {
            kardexBody.innerHTML = '';
            kardexVacio.style.display = 'block';
            kardexVacio.innerHTML = '<p>Seleccione un proveedor y una fecha</p>';
        actualizarResumen(0, 0, 0);
            return;
        }

        kardexBody.innerHTML = '<tr><td colspan="8" style="text-align: center; padding: 2rem;">Cargando...</td></tr>';
        kardexVacio.style.display = 'none';

        try {
            const { data, error } = await window.supabaseClient
                .from('inventario')
                .select('id, producto, peso, bultos, porcentajes, peso_total, fecha, proveedor')
                .eq('proveedor', proveedor)
                .eq('fecha', fecha)
                .order('created_at', { ascending: false });

            if (error) throw error;

            if (!data || data.length === 0) {
                kardexBody.innerHTML = '';
                kardexVacio.style.display = 'block';
                kardexVacio.innerHTML = '<p>No hay inventario para este proveedor en esta fecha</p>';
        actualizarResumen(0, 0, 0);
                return;
            }

            // Para cada registro de inventario, obtener precios guardados
            const datosConPrecios = await Promise.all(data.map(async item => {
                const preciosGuardados = await obtenerPreciosGuardados(item.id);
                return { ...item, preciosGuardados };
            }));

            renderKardex(datosConPrecios);

        } catch (error) {
            console.error('Error cargando kardex:', error);
            kardexBody.innerHTML = `<tr><td colspan="8" style="text-align: center; padding: 2rem; color: var(--danger);">Error: ${error.message}</td></tr>`;
            kardexVacio.style.display = 'none';
        }
    }

    function parseJSON(val) {
        if (Array.isArray(val)) return val;
        if (typeof val === 'string') {
            try { return JSON.parse(val); } catch { return []; }
        }
        if (val && typeof val === 'object') return val;
        return [];
    }
    function toNum(v) {
        if (v === null || v === undefined) return 0;
        if (typeof v === 'object') return parseFloat(v.valor ?? v.peso ?? v.bultos ?? v.porcentaje ?? v.cantidad ?? 0) || 0;
        const n = parseFloat(String(v).replace(',', '.'));
        return isNaN(n) ? 0 : n;
    }
    function normalizarFilasInventario(item) {
        const rawProd = parseJSON(item.producto);
        const rawPeso = parseJSON(item.peso);
        const rawBultos = parseJSON(item.bultos);
        const rawPorc = parseJSON(item.porcentajes);

        if (Array.isArray(rawProd)) {
            const pesos = Array.isArray(rawPeso) ? rawPeso : (rawPeso && typeof rawPeso === 'object' ? Object.values(rawPeso) : []);
            const bultos = Array.isArray(rawBultos) ? rawBultos : (rawBultos && typeof rawBultos === 'object' ? Object.values(rawBultos) : []);
            const porcs = Array.isArray(rawPorc) ? rawPorc : (rawPorc && typeof rawPorc === 'object' ? Object.values(rawPorc) : []);
            return rawProd.map((p, i) => ({
                producto: (p && typeof p === 'object') ? (p.nombre || p.producto || String(Object.values(p)[0] ?? '')) : String(p ?? ''),
                peso: toNum(pesos[i]),
                bultos: toNum(bultos[i]),
                porcentaje: toNum(porcs[i])
            })).filter(r => r.producto && r.producto !== 'undefined');
        }

        if (rawProd && typeof rawProd === 'object') {
            const keys = Object.keys(rawProd);
            const pesoMap = (rawPeso && typeof rawPeso === 'object' && !Array.isArray(rawPeso)) ? rawPeso : {};
            const bultosMap = (rawBultos && typeof rawBultos === 'object' && !Array.isArray(rawBultos)) ? rawBultos : {};
            const porcMap = (rawPorc && typeof rawPorc === 'object' && !Array.isArray(rawPorc)) ? rawPorc : {};
            const pesoArr = Array.isArray(rawPeso) ? rawPeso : Object.values(pesoMap);
            const bultosArr = Array.isArray(rawBultos) ? rawBultos : Object.values(bultosMap);
            const porcArr = Array.isArray(rawPorc) ? rawPorc : Object.values(porcMap);
            return keys.map((k, i) => {
                const nombre = (typeof rawProd[k] === 'string') ? rawProd[k] : k;
                return {
                    producto: String(nombre ?? k),
                    peso: toNum(pesoMap[k] ?? pesoArr[i]),
                    bultos: toNum(bultosMap[k] ?? bultosArr[i]),
                    porcentaje: toNum(porcMap[k] ?? porcArr[i])
                };
            }).filter(r => r.producto && r.producto !== 'undefined');
        }
        return [];
    }

    function renderKardex(datos) {
        kardexBody.innerHTML = '';

        let totalPesoAcum = 0;
        let totalBultosAcum = 0;
        let totalValorAcum = 0;

        datos.forEach(item => {
            const filas = normalizarFilasInventario(item);
            const preciosGuardados = item.preciosGuardados || {};

            filas.forEach((fila) => {
                const peso = parseFloat(fila.peso) || 0;
                const bulto = parseFloat(fila.bultos) || 0;
                const porcentaje = parseFloat(fila.porcentaje) || 0;
                if (peso <= 0 && bulto <= 0) return;
                const producto = fila.producto;
                const precio = parseFloat(preciosGuardados[producto]) || 0;
                const valor = peso * precio;

                totalPesoAcum += peso;
                totalBultosAcum += bulto;
                totalValorAcum += valor;

                const row = document.createElement('tr');
                const tienePrecio = precio > 0;
                const btnHtml = tienePrecio
                    ? `<span class="precio-existente">$${precio.toFixed(2)}/kg</span>`
                    : `<button type="button" class="btn btn-sm btn-primary btn-precio" data-inventario-id="${item.id}" data-fecha="${formatearFecha(item.fecha)}" data-producto="${escapeHtml(producto)}">Definir precio</button>`;

                row.innerHTML = `
                    <td>${formatearFecha(item.fecha)}</td>
                    <td>${escapeHtml(item.proveedor)}</td>
                    <td>${escapeHtml(producto)}</td>
                    <td>${peso.toFixed(2)}</td>
                    <td>${bulto}</td>
                    <td>${porcentaje.toFixed(1)}%</td>
                    <td>${btnHtml}</td>
                    <td>${valor > 0 ? '$' + valor.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2}) : '<span style="color: var(--text-secondary);">—</span>'}</td>
                `;
                kardexBody.appendChild(row);
            });
        });

        // Event delegation para botones de precio (evita problemas de scope)
        kardexBody.querySelectorAll('.btn-precio').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const inventarioId = e.currentTarget.dataset.inventarioId;
                const fecha = e.currentTarget.dataset.fecha;
                const producto = e.currentTarget.dataset.producto;
                abrirModalPrecio(inventarioId, fecha, producto);
            });
        });

        actualizarResumen(totalPesoAcum, totalBultosAcum, totalValorAcum);
        const sinFilas = !kardexBody.querySelector('tr');
        kardexVacio.style.display = sinFilas ? 'block' : 'none';
        if (sinFilas) kardexVacio.innerHTML = '<p>No hay inventario con cantidad disponible para este proveedor en esta fecha</p>';
    }

    function actualizarResumen(peso, bultos, valor) {
        totalPeso.textContent = peso.toFixed(2);
        totalBultos.textContent = bultos.toLocaleString();
        totalValor.textContent = '$' + valor.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2});
    }

    function formatearFecha(fechaStr) {
        if (!fechaStr) return '';
        const fecha = new Date(fechaStr + 'T00:00:00');
        return fecha.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
    }

    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    // Modal para definir precio de UN producto
    function abrirModalPrecio(inventarioId, fechaInventario, producto) {
        currentInventarioId = inventarioId;
        currentFechaInventario = fechaInventario;
        currentProducto = producto;

        // Guardar posición de scroll
        scrollPosition = window.scrollY || document.documentElement.scrollTop;

        modalPrecioTitle.textContent = `Precio de venta - ${producto}`;
        inputProducto.value = producto;
        inputPrecio.value = '';
        
        modalPrecio.style.display = 'flex';
        // Forzar reflow antes de agregar clase show para animación
        modalPrecio.offsetHeight;
        modalPrecio.classList.add('show');
        
        // Bloquear scroll del body PERO mantener posición
        document.body.style.overflow = 'hidden';
        document.body.style.position = 'fixed';
        document.body.style.top = `-${scrollPosition}px`;
        document.body.style.width = '100%';
        
        // Focus después de que el modal se muestre
        setTimeout(() => inputPrecio.focus(), 50);
    }

    function cerrarModalPrecio() {
        modalPrecio.classList.remove('show');
        // Esperar transición antes de ocultar
        setTimeout(() => {
            modalPrecio.style.display = 'none';
        }, 200);
        
        // Restaurar scroll
        document.body.style.overflow = '';
        document.body.style.position = '';
        document.body.style.top = '';
        document.body.style.width = '';
        window.scrollTo(0, scrollPosition);
        
        currentInventarioId = null;
        currentFechaInventario = '';
        currentProducto = '';
    }

    // Exponer globalmente para compatibilidad (aunque usamos event delegation)
    window.abrirModalPrecio = abrirModalPrecio;
    window.cerrarModalPrecio = cerrarModalPrecio;

    // Guardar precio - acumula en el jsonb precio_venta del registro kardex
    formPrecio.addEventListener('submit', async (e) => {
        e.preventDefault();

        if (!currentInventarioId || !currentProducto) return;

        const precio = parseFloat(inputPrecio.value);
        if (isNaN(precio) || precio <= 0) {
            mostrarError('Ingrese un precio válido mayor a 0');
            return;
        }

        try {
            // 1. Buscar si ya existe registro kardex para este inventario_id
            const { data: existing, error: findError } = await window.supabaseClient
                .from('kardex')
                .select('id, precio_venta')
                .eq('inventario_id', currentInventarioId)
                .order('created_at', { ascending: false })
                .limit(1);

            if (findError) throw findError;

            let precioVentaActual = {};

            if (existing && existing.length > 0) {
                // Ya existe registro: obtener precio_venta actual y agregar nuevo producto
                precioVentaActual = existing[0].precio_venta || {};
                const kardexId = existing[0].id;

                // Agregar/actualizar el precio del producto actual
                precioVentaActual[currentProducto] = precio;

                // Actualizar el registro existente
                const { error: updateError } = await window.supabaseClient
                    .from('kardex')
                    .update({ precio_venta: precioVentaActual })
                    .eq('id', kardexId);

                if (updateError) throw updateError;
            } else {
                // No existe: crear nuevo registro con el primer producto
                precioVentaActual[currentProducto] = precio;

                const { error: insertError } = await window.supabaseClient
                    .from('kardex')
                    .insert([{
                        inventario_id: currentInventarioId,
                        precio_venta: precioVentaActual,
                        fecha_inventario: currentFechaInventario
                    }]);

                if (insertError) throw insertError;
            }

            mostrarExito(`Precio guardado: ${currentProducto} = $${precio.toFixed(2)}/kg`);
            cerrarModalPrecio();
            await cargarKardex();

        } catch (error) {
            console.error('Error guardando precio:', error);
            mostrarError('Error al guardar precio: ' + error.message);
        }
    });

    // Event listeners
    btnFiltrar.addEventListener('click', cargarKardex);
    btnLimpiar.addEventListener('click', () => {
        filterProveedor.value = '';
        filterFecha.value = '';
        kardexBody.innerHTML = '';
        kardexVacio.style.display = 'block';
        kardexVacio.innerHTML = '<p>Seleccione un proveedor y una fecha</p>';
        actualizarResumen(0, 0, 0);
    });

    // Cerrar modal al click fuera
    modalPrecio.addEventListener('click', (e) => {
        if (e.target === modalPrecio) cerrarModalPrecio();
    });

    // Enter en input precio
    inputPrecio.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') formPrecio.dispatchEvent(new Event('submit'));
    });

    // ===== PRECIOS DEL DÍA =====
    const formPreciosDia = document.getElementById('formPreciosDia');
    const btnTogglePreciosDia = document.getElementById('btnTogglePreciosDia');
    const preciosDiaContenido = document.getElementById('preciosDiaContenido');
    let preciosDiaAbierto = false;
    let preciosDiaCache = {}; // producto -> {id, precio_dia}

    async function cargarPreciosDia() {
        try {
            const { data, error } = await window.supabaseClient
                .from('precios')
                .select('id, producto, precio_dia')
                .order('producto', { ascending: true });
            if (error) throw error;
            preciosDiaCache = {};
            (data || []).forEach(r => { preciosDiaCache[r.producto] = r; });
            renderFormPreciosDia();
        } catch (e) {
            console.error('Error cargando precios del día:', e);
            if (formPreciosDia) formPreciosDia.innerHTML = '<p style="color:var(--danger);">Error al cargar precios del día.</p>';
        }
    }

    function renderFormPreciosDia() {
        if (!formPreciosDia) return;
        // Mostrar los 5 productos existentes en tabla precios; si hay menos, mostrar los que existan
        const productos = Object.keys(preciosDiaCache);
        if (productos.length === 0) {
            formPreciosDia.innerHTML = '<p style="color:var(--text-secondary);">No hay productos en la tabla precios.</p>';
            return;
        }
        let html = '<div style="display:grid; gap:0.75rem;">';
        productos.forEach(prod => {
            const row = preciosDiaCache[prod] || {};
            const valor = row.precio_dia ?? '';
            html += `
            <div class="form-row" style="gap:0.75rem; align-items:end; flex-wrap:wrap; border:1px solid var(--border-color); border-radius:8px; padding:0.75rem;">
                <div class="form-group" style="flex:1; min-width:160px; margin:0;">
                    <label class="form-label">Producto</label>
                    <input type="text" class="form-input" value="${escapeHtml(prod)}" readonly style="background:var(--bg-tertiary);">
                </div>
                <div class="form-group" style="flex:1; min-width:160px; margin:0;">
                    <label class="form-label">Precio del día ($/kg)</label>
                    <input type="number" class="form-input" step="0.01" min="0" id="precioDia_${cssSafe(prod)}" value="${valor}" placeholder="0.00">
                </div>
                <button type="button" class="btn btn-primary btn-sm" data-save-precio="${escapeHtmlAttr(prod)}" style="height:fit-content;">Guardar</button>
            </div>`;
        });
        html += '</div>';
        formPreciosDia.innerHTML = html;

        formPreciosDia.querySelectorAll('[data-save-precio]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const producto = btn.getAttribute('data-save-precio');
                const input = document.getElementById('precioDia_' + cssSafe(producto));
                const precio = parseFloat(input?.value);
                if (!producto) return;
                if (isNaN(precio) || precio < 0) { mostrarError('Ingrese un precio válido'); return; }
                try {
                    const existente = preciosDiaCache[producto];
                    if (existente && existente.id) {
                        const { error } = await window.supabaseClient.from('precios').update({ precio_dia: precio }).eq('id', existente.id);
                        if (error) throw error;
                    } else {
                        const { error } = await window.supabaseClient.from('precios').insert([{ producto, precio_dia: precio }]);
                        if (error) throw error;
                    }
                    mostrarExito(`Precio guardado: ${producto}`);
                    await cargarPreciosDia();
                } catch (e) {
                    console.error('Error guardando precio del día:', e);
                    mostrarError('Error al guardar precio del día');
                }
            });
        });
    }

    function cssSafe(str) {
        return String(str).replace(/[^a-zA-Z0-9_-]/g, '_');
    }
    function escapeHtmlAttr(text) {
        return String(text ?? '').replace(/"/g, '&quot;');
    }

    if (btnTogglePreciosDia && preciosDiaContenido) {
        btnTogglePreciosDia.addEventListener('click', async () => {
            preciosDiaAbierto = !preciosDiaAbierto;
            preciosDiaContenido.style.display = preciosDiaAbierto ? '' : 'none';
            btnTogglePreciosDia.textContent = preciosDiaAbierto ? 'Ocultar' : 'Mostrar';
            if (preciosDiaAbierto) await cargarPreciosDia();
        });
    }

    // Inicializar
    await cargarProveedores();
    // filterFecha se deja vacio
});


function mostrarExito(mensaje) {
    mostrarNotificacion(mensaje, 'success');
}

function mostrarError(mensaje) {
    mostrarNotificacion(mensaje, 'error');
}

function mostrarNotificacion(mensaje, tipo) {
    const notif = document.createElement('div');
    notif.className = `notificacion notificacion-${tipo}`;
    notif.textContent = mensaje;
    document.body.appendChild(notif);
    requestAnimationFrame(() => notif.classList.add('show'));
    setTimeout(() => {
        notif.classList.remove('show');
        setTimeout(() => notif.remove(), 300);
    }, 3000);
}