// Facturación - Módulo de facturas y clientes para Pollero

document.addEventListener('DOMContentLoaded', async () => {
    // Verificar sesión y permisos
    const usuario = await window.protegerPagina('facturacion');
    if (!usuario) return;

    const userNameEl = document.getElementById('userName');
    if (userNameEl) userNameEl.textContent = usuario.nombre;
    const sidebarUserName = document.getElementById('sidebarUserName');
    const sidebarUserRol = document.getElementById('sidebarUserRol');
    if (sidebarUserName) sidebarUserName.textContent = usuario.nombre;
    if (sidebarUserRol) sidebarUserRol.textContent = usuario.rol;

    const esAdmin = usuario && String(usuario.rol).trim().toLowerCase() === 'administrador';
    if (!esAdmin) {
        // Ocultar módulos restringidos para rol Usuario (mantener navegación visible)
        document.querySelectorAll('[data-page="usuarios"], [data-page="facturacion"], [data-page="kardex"], [data-page="finanzas"], [data-page="dashboard"]').forEach(el => {
            el.style.display = 'none';
        });
    }

    const btnNuevaFactura = document.getElementById('btnNuevaFactura');
    const modalNuevaFactura = document.getElementById('modalNuevaFactura');
    const btnCerrarModal = document.getElementById('cerrarModalFactura');
    const btnCancelarFactura = document.getElementById('btnCancelarFactura');
    const formFactura = document.getElementById('formFactura');
    const btnAgregarItem = document.getElementById('btnAgregarItem');
    const tbodyItems = document.getElementById('tbodyItems');
    const inputCliente = document.getElementById('inputCliente');
    const btnGuardarCliente = document.getElementById('btnGuardarCliente');
    const selectMetodoPago = document.getElementById('facturaMetodoPago');
    const selectCliente = document.getElementById('facturaCliente');
    const spanTotal = document.getElementById('facturaTotal');
    const listaClientes = document.getElementById('listaClientes');
    const listaFacturas = document.getElementById('listaFacturas');
    const selectPedido = document.getElementById('facturaPedido');
    const btnToggleFacturas = document.getElementById('btnToggleFacturas');
    const facturasContenido = document.getElementById('facturasContenido');
    const iconoFacturas = document.getElementById('iconoFacturas');
    const contadorFacturas = document.getElementById('contadorFacturas');
    const btnDescargarFacturasExcel = document.getElementById('btnDescargarFacturasExcel');

    // Panel colapsable de clientes
    const btnToggleClientes = document.getElementById('btnToggleClientes');
    const clientesContenido = document.getElementById('clientesContenido');
    const iconoClientes = document.getElementById('iconoClientes');
    const contadorClientes = document.getElementById('contadorClientes');
    let clientesAbierto = false;

    // Selects de item
    const selectItemProducto = document.getElementById('itemProducto');
    const selectItemProveedor = document.getElementById('itemProveedor');
    const inputItemFecha = document.getElementById('itemFecha');
    const spanPesoDisp = document.getElementById('itemPesoDisponible');
    const spanBultosDisp = document.getElementById('itemBultosDisponibles');
    const spanItemSubtotal = document.getElementById('itemSubtotalEst');
    const inputPesoVender = document.getElementById('itemPesoVender');
    const inputBultosVender = document.getElementById('itemBultosVender');
    const inputPrecio = document.getElementById('itemPrecio');

    // Fecha por defecto: vacia (usuario debe seleccionar)
    const hoy = new Date().toISOString().split('T')[0];
    // inputFecha se deja vacio

    function parseNumero(s) {
        const str = String(s ?? '').replace(/[^0-9,]/g, '').replace(',', '.');
        return parseFloat(str) || 0;
    }

    let items = [];
    let inventarioDisponible = {}; // producto -> { peso, bultos, inventario_id }
    let inventarioKardexMap = {}; // producto -> { inventario_id, precio_venta }
    let pedidosCache = [];
    let facturasCache = [];
    let facturasAbierto = true;
    let pedidoSeleccionado = null; // { id, items: [{producto,peso,bultos}] }
    const PEDIDO_STORAGE_KEY = 'pedido_factura_en_progreso';

    function guardarPedidoEnNavegador() {
        if (pedidoSeleccionado) localStorage.setItem(PEDIDO_STORAGE_KEY, JSON.stringify(pedidoSeleccionado));
        else localStorage.removeItem(PEDIDO_STORAGE_KEY);
    }
    function cargarPedidoDesdeNavegador() {
        try {
            const raw = localStorage.getItem(PEDIDO_STORAGE_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch { return null; }
    }
    function limpiarPedidoNavegador() {
        pedidoSeleccionado = null;
        localStorage.removeItem(PEDIDO_STORAGE_KEY);
    }
    function actualizarEstadoPedido() {
        if (!pedidoSeleccionado) return;
        // marcar cumplido según items agregados a la factura
        pedidoSeleccionado.items = (pedidoSeleccionado.items || []).map(pi => {
            const agregadoPeso = items.filter(it => it.producto === pi.producto).reduce((s, it) => s + (parseFloat(it.peso) || 0), 0);
            const agregadoBultos = items.filter(it => it.producto === pi.producto).reduce((s, it) => s + (parseFloat(it.bultos) || 0), 0);
            return { ...pi, pesoAgregado: agregadoPeso, bultosAgregado: agregadoBultos, completo: agregadoPeso >= (parseFloat(pi.peso) || 0) && agregadoBultos >= (parseFloat(pi.bultos) || 0) };
        });
        guardarPedidoEnNavegador();
        // feedback visual simple
        const el = document.getElementById('pedidoEstadoFactura');
        if (el) {
            const nombreProd = (pi) => {
                const v = pi?.producto;
                if (v && typeof v === 'object') return String(v.nombre ?? v.producto ?? Object.values(v)[0] ?? '');
                return String(v ?? '');
            };
            const completos = pedidoSeleccionado.items.filter(i => i.completo).map(nombreProd).filter(Boolean);
            const pendientes = pedidoSeleccionado.items.filter(i => !i.completo).map(nombreProd).filter(Boolean);
            const partes = [];
            if (completos.length) partes.push(`Completos: ${completos.join(', ')}`);
            if (pendientes.length) partes.push(`Pendientes: ${pendientes.join(', ')}`);
            el.textContent = partes.length ? `Pedido · ${partes.join(' | ')}` : '';
            el.style.display = pedidoSeleccionado.items.length ? 'block' : 'none';
        }
    }

    // ===== CLIENTES =====

    async function cargarClientes() {
        try {
            const { data, error } = await window.supabaseClient
                .from('clientes')
                .select('id, cliente')
                .order('cliente', { ascending: true });

            if (error) throw error;

            if (!data || data.length === 0) {
                listaClientes.innerHTML = `<p class="text-center" style="color:var(--text-secondary); padding:1rem;">No hay clientes registrados</p>`;
            } else {
                let html = `<table class="table-wrap" style="min-width:auto;">
                    <thead><tr><th>Cliente</th><th style="text-align:center">Acciones</th></tr></thead>
                    <tbody>`;
                data.forEach(c => {
                    html += `<tr>
                        <td>${escapeHtml(c.cliente)}</td>
                        <td style="text-align:center">
                            <button class="btn btn-danger btn-sm" onclick="eliminarCliente('${c.id}', '${escapeJs(c.cliente)}')">Eliminar</button>
                        </td>
                    </tr>`;
                });
                html += `</tbody></table>`;
                listaClientes.innerHTML = html;
            }

            selectCliente.innerHTML = '<option value="">Seleccione un cliente</option>';
            (data || []).forEach(c => {
                const opt = document.createElement('option');
                opt.value = c.cliente;
                opt.textContent = c.cliente;
                selectCliente.appendChild(opt);
            });

            // Actualizar contador y estado colapsable
            if (contadorClientes) contadorClientes.textContent = (data || []).length + ' cliente' + ((data || []).length !== 1 ? 's' : '');
            // El formulario de registro siempre visible; solo el listado se colapsa
            if (clientesContenido) {
                clientesContenido.style.display = clientesAbierto ? '' : 'none';
                if (iconoClientes) iconoClientes.textContent = clientesAbierto ? '▾' : '▸';
            }
        } catch (error) {
            console.error('Error cargando clientes:', error);
            mostrarError('Error al cargar clientes');
        }
    }

    window.eliminarCliente = async function (id, nombre) {
        if (!confirm(`¿Eliminar al cliente "${nombre}"?`)) return;
        try {
            const { error } = await window.supabaseClient
                .from('clientes')
                .delete()
                .eq('id', id);
            if (error) throw error;
            mostrarExito('Cliente eliminado');
            await cargarClientes();
        } catch (error) {
            console.error('Error eliminando cliente:', error);
            mostrarError('Error al eliminar cliente');
        }
    };

    // ===== PEDIDOS =====
    // Extraer valores numericos de columnas JSONB que pueden venir como array
    // de numeros, array de objetos {valor: N}, o objeto {clave: N}
    function jsonbNumeros(val) {
        if (val == null) return [];
        if (typeof val === 'string') {
            try { val = JSON.parse(val); } catch { return []; }
        }
        if (Array.isArray(val)) return val;
        if (typeof val === 'object') return Object.values(val);
        if (typeof val === 'number') return [val];
        return [];
    }

    function jsonbNumero(val) {
        const arr = jsonbNumeros(val);
        if (arr.length > 0) {
            const first = arr[0];
            return (parseFloat(first.valor ?? first) || 0);
        }
        return 0;
    }

    function jsonbSuma(val) {
        return jsonbNumeros(val).reduce((s, v) => s + ((parseFloat(v.valor ?? v) || 0)), 0);
    }

    const btnTogglePedidos = document.getElementById('btnTogglePedidos');
    const pedidosContenido = document.getElementById('pedidosContenido');
    const iconoPedidos = document.getElementById('iconoPedidos');
    const contadorPedidos = document.getElementById('contadorPedidos');
    const listaPedidos = document.getElementById('listaPedidos');
    let pedidosAbierto = false;

    async function cargarPedidos() {
        try {
            const { data, error } = await window.supabaseClient
                .from('pedidos')
                .select('id, created_at, producto, peso, bultos, fecha_pedido, cliente, precio_producto, totales_pedido, estado')
                .or('estado.is.null,estado.neq.despachado')
                .order('created_at', { ascending: false });

            if (error) throw error;

            if (contadorPedidos) contadorPedidos.textContent = (data || []).length + ' pedido' + ((data || []).length !== 1 ? 's' : '');
            if (pedidosContenido) {
                pedidosContenido.style.display = pedidosAbierto ? '' : 'none';
                if (iconoPedidos) iconoPedidos.textContent = pedidosAbierto ? '▾' : '▸';
            }

            // Llenar selector de pedidos en el modal de factura (solo mostrar, sin influir en el form)
            pedidosCache = (data || []).filter(p => (p.estado || 'pendiente') !== 'despachado');
            if (selectPedido) {
                selectPedido.innerHTML = '<option value="">Seleccione un pedido</option>';
                pedidosCache.forEach(p => {
                    const cRaw = p.cliente;
                    let clienteNom = '-';
                    if (cRaw && typeof cRaw === 'object' && !Array.isArray(cRaw)) {
                        clienteNom = cRaw.nombre || cRaw.cliente || Object.values(cRaw).join(', ') || '-';
                    } else if (Array.isArray(cRaw) && cRaw.length > 0) {
                        clienteNom = cRaw.map(c => (c && typeof c === 'object' ? (c.nombre || c.cliente || Object.values(c).join(' ')) : c)).join(', ');
                    } else if (typeof cRaw === 'string' && cRaw.trim()) {
                        try {
                            const parsed = JSON.parse(cRaw);
                            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) clienteNom = parsed.nombre || parsed.cliente || Object.values(parsed).join(', ') || cRaw;
                            else if (Array.isArray(parsed)) clienteNom = parsed.join(', ');
                            else clienteNom = cRaw;
                        } catch { clienteNom = cRaw; }
                    }
                    const fecha = p.fecha_pedido || (p.created_at ? new Date(p.created_at).toLocaleDateString('es-CO') : '-');
                    const opt = document.createElement('option');
                    opt.value = p.id;
                    opt.textContent = `${fecha} - ${clienteNom}`;
                    selectPedido.appendChild(opt);
                });
            }

            if (!data || data.length === 0) {
                listaPedidos.innerHTML = `<p class="text-center" style="color:var(--text-secondary); padding:1rem;">No hay pedidos registrados</p>`;
                return;
            }

            let html = '';
            (data || []).forEach((p, idxPedido) => {
                const fechaPedido = p.fecha_pedido || (p.created_at ? new Date(p.created_at).toLocaleDateString('es-CO') : '-');

                // Cliente (puede ser objeto/array/string)
                let clienteNom = '-';
                const cRaw = p.cliente;
                if (cRaw && typeof cRaw === 'object' && !Array.isArray(cRaw)) {
                    clienteNom = cRaw.nombre || cRaw.cliente || Object.values(cRaw).join(', ') || '-';
                } else if (Array.isArray(cRaw) && cRaw.length > 0) {
                    clienteNom = cRaw.map(c => (c && typeof c === 'object' ? (c.nombre || c.cliente || Object.values(c).join(' ')) : c)).join(', ');
                } else if (typeof cRaw === 'string' && cRaw.trim()) {
                    try {
                        const parsed = JSON.parse(cRaw);
                        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) clienteNom = parsed.nombre || parsed.cliente || Object.values(parsed).join(', ') || cRaw;
                        else if (Array.isArray(parsed)) clienteNom = parsed.join(', ');
                        else clienteNom = cRaw;
                    } catch { clienteNom = cRaw; }
                }

                // Normalizar a mapa clave->valor para iterar por clave
                const toMap = (val) => {
                    if (val == null) return {};
                    if (typeof val === 'string') { try { val = JSON.parse(val); } catch { return {}; } }
                    if (Array.isArray(val)) {
                        const out = {};
                        val.forEach((v, i) => {
                            if (v && typeof v === 'object') {
                                const k = v.nombre || v.producto || Object.keys(v)[0] || String(i);
                                const num = parseFloat(v.valor ?? v.peso ?? v.bultos ?? v.precio ?? v.cantidad ?? Object.values(v).find(x => typeof x === 'number') ?? 0) || 0;
                                out[k] = num;
                            } else {
                                out[String(i)] = v;
                            }
                        });
                        return out;
                    }
                    if (typeof val === 'object') return val;
                    return {};
                };

                const productosMap = toMap(p.producto);
                const pesosMap = toMap(p.peso);
                const bultosMap = toMap(p.bultos);
                const preciosMap = toMap(p.precio_producto);

                const claves = Object.keys(productosMap);
                let filas = [];
                if (claves.length > 0) {
                    claves.forEach((k, idx) => {
                        const raw = productosMap[k];
                        const nombreProd = (typeof raw === 'string' && raw.trim() && isNaN(Number(raw)))
                            ? raw.trim()
                            : (typeof raw === 'object' && raw !== null
                                ? String(raw.nombre || raw.producto || k)
                                : (!isNaN(Number(k)) && String(k).trim() !== '' && typeof raw === 'string' ? raw : String(k)));
                        const peso = parseFloat(pesosMap[k] ?? Object.values(pesosMap)[idx] ?? 0) || 0;
                        const bultos = parseFloat(bultosMap[k] ?? Object.values(bultosMap)[idx] ?? 0) || 0;
                        const precio = parseFloat(preciosMap[k] ?? Object.values(preciosMap)[idx] ?? 0) || 0;
                        filas.push({ producto: nombreProd, peso, bultos, precio });
                    });
                } else {
                    const pesoVal = jsonbSuma(p.peso);
                    const bultosVal = jsonbSuma(p.bultos);
                    const precioVal = jsonbSuma(p.precio_producto);
                    filas.push({ producto: '-', peso: pesoVal, bultos: bultosVal, precio: precioVal });
                }

                const totalPedido = filas.reduce((s, f) => s + ((parseFloat(f.peso) || 0) * (parseFloat(f.precio) || 0)), 0);
                const numeroPedido = p.id ?? (idxPedido + 1);

                html += `
                <div style="border:1px solid #e9ecef;border-radius:10px;margin-bottom:1rem;overflow:hidden;background:#fff;">
                    <div style="display:flex;justify-content:space-between;align-items:center;padding:0.75rem 1rem;background:#f8fafc;border-bottom:1px solid #e9ecef;gap:1rem;flex-wrap:wrap;">
                        <div style="font-weight:700;color:#2c3e50;">Pedido N° ${escapeHtml(String(numeroPedido))}</div>
                        <div style="font-size:0.82rem;color:#6c757d;">${escapeHtml(fechaPedido)} · ${escapeHtml(clienteNom)}</div>
                        <div style="margin-left:auto;">
                            <button class="btn btn-danger btn-sm" onclick="eliminarPedido('${p.id}')">Eliminar</button>
                        </div>
                    </div>
                    <div class="table-wrap" style="margin:0;">
                        <table class="table-wrap" style="min-width:auto;width:100%;">
                            <thead><tr>
                                <th>Producto</th>
                                <th style="text-align:center">Peso (KG)</th>
                                <th style="text-align:center">Bultos</th>
                                <th style="text-align:center">Precio</th>
                                <th style="text-align:right">Subtotal</th>
                            </tr></thead>
                            <tbody>`;

                filas.forEach((fItem) => {
                    const subtotal = (parseFloat(fItem.peso) || 0) * (parseFloat(fItem.precio) || 0);
                    html += `<tr>
                        <td>${escapeHtml(fItem.producto)}</td>
                        <td class="text-center">${(parseFloat(fItem.peso) || 0).toFixed(2)}</td>
                        <td class="text-center">${(parseFloat(fItem.bultos) || 0).toFixed(0)}</td>
                        <td class="text-center">${formatearMonedaCOP(parseFloat(fItem.precio) || 0)}</td>
                        <td style="text-align:right" class="text-mono text-primary">${formatearMonedaCOP(subtotal)}</td>
                    </tr>`;
                });

                html += `
                            </tbody>
                        </table>
                    </div>
                    <div style="display:flex;justify-content:flex-end;padding:0.75rem 1rem;border-top:1px solid #e9ecef;background:#fafafa;">
                        <div style="font-weight:700;color:#2c3e50;">Total: <span class="text-mono text-primary">${formatearMonedaCOP(totalPedido)}</span></div>
                    </div>
                </div>`;
            });
            listaPedidos.innerHTML = html;
        } catch (error) {
            console.error('Error cargando pedidos:', error);
            mostrarError('Error al cargar pedidos');
        }
    }

    window.eliminarPedido = async function (id) {
        if (!confirm('¿Eliminar este pedido?')) return;
        try {
            const { error } = await window.supabaseClient
                .from('pedidos')
                .delete()
                .eq('id', id);
            if (error) throw error;
            mostrarExito('Pedido eliminado');
            await cargarPedidos();
        } catch (error) {
            console.error('Error eliminando pedido:', error);
            mostrarError('Error al eliminar pedido');
        }
    };

    if (btnTogglePedidos && pedidosContenido) {
        btnTogglePedidos.addEventListener('click', () => {
            pedidosAbierto = !pedidosAbierto;
            if (pedidosAbierto) {
                pedidosContenido.style.display = '';
                iconoPedidos.textContent = '▾';
            } else {
                pedidosContenido.style.display = 'none';
                iconoPedidos.textContent = '▸';
            }
        });
    }

    if (selectPedido) {
        selectPedido.addEventListener('change', () => {
            const id = selectPedido.value;
            if (!id) { pedidoSeleccionado = null; guardarPedidoEnNavegador(); const el = document.getElementById('pedidoEstadoFactura'); if (el) el.style.display = 'none'; return; }
            const p = pedidosCache.find(x => String(x.id) === String(id));
            if (!p) return;

            // Rellenar cliente
            const cRaw = p.cliente;
            let clienteNom = '';
            if (cRaw && typeof cRaw === 'object' && !Array.isArray(cRaw)) clienteNom = cRaw.nombre || cRaw.cliente || Object.values(cRaw).join(', ') || '';
            else if (Array.isArray(cRaw) && cRaw.length > 0) clienteNom = cRaw.map(c => (c && typeof c === 'object' ? (c.nombre || c.cliente || Object.values(c).join(' ')) : c)).join(', ');
            else if (typeof cRaw === 'string') {
                try { const parsed = JSON.parse(cRaw); clienteNom = (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? (parsed.nombre || parsed.cliente || Object.values(parsed).join(', ')) : cRaw; } catch { clienteNom = cRaw; }
            }
            if (clienteNom) {
                let opt = Array.from(selectCliente.options).find(o => o.value === clienteNom);
                if (!opt) { opt = document.createElement('option'); opt.value = clienteNom; opt.textContent = clienteNom; selectCliente.appendChild(opt); }
                selectCliente.value = clienteNom;
            }

            // Construir items del pedido (misma normalización que la tabla)
            const toMapPedido = (val) => {
                if (val == null) return {};
                if (typeof val === 'string') { try { val = JSON.parse(val); } catch { return {}; } }
                if (Array.isArray(val)) {
                    const out = {};
                    val.forEach((v, i) => {
                        if (v && typeof v === 'object') {
                            const k = v.nombre || v.producto || Object.keys(v)[0] || String(i);
                            const num = parseFloat(v.valor ?? v.peso ?? v.bultos ?? v.precio ?? v.cantidad ?? Object.values(v).find(x => typeof x === 'number') ?? 0) || 0;
                            out[k] = num;
                        } else { out[String(i)] = v; }
                    });
                    return out;
                }
                if (typeof val === 'object') return val;
                return {};
            };
            const productosMap = toMapPedido(p.producto);
            const pesosMap = toMapPedido(p.peso);
            const bultosMap = toMapPedido(p.bultos);
            const claves = Object.keys(productosMap);
            const itemsPedido = [];
            if (claves.length > 0) {
                claves.forEach((k, idx) => {
                    const raw = productosMap[k];
                    const nombre = (typeof raw === 'string' && raw.trim() && isNaN(Number(raw)))
                        ? raw.trim()
                        : (typeof raw === 'object' && raw !== null
                            ? String(raw.nombre || raw.producto || k)
                            : (!isNaN(Number(k)) && String(k).trim() !== '' && typeof raw === 'string' ? raw : String(k)));
                    const peso = parseFloat(pesosMap[k] ?? Object.values(pesosMap)[idx] ?? 0) || 0;
                    const bultos = parseFloat(bultosMap[k] ?? Object.values(bultosMap)[idx] ?? 0) || 0;
                    itemsPedido.push({ producto: nombre, peso, bultos });
                });
            }

            pedidoSeleccionado = { id: p.id, items: itemsPedido.filter(it => it.producto && it.producto !== 'undefined'), idx: 0 };
            guardarPedidoEnNavegador();
            // Rellenar primer producto en el form
            rellenarFormDesdePedido();
            actualizarEstadoPedido();
        });
    }

    function rellenarFormDesdePedido() {
        if (!pedidoSeleccionado || !pedidoSeleccionado.items || pedidoSeleccionado.items.length === 0) return;
        let idx = pedidoSeleccionado.idx || 0;
        // saltar items ya completos
        while (idx < pedidoSeleccionado.items.length) {
            const pi = pedidoSeleccionado.items[idx];
            const agregadoPeso = items.filter(it => it.producto === pi.producto).reduce((s, it) => s + (parseFloat(it.peso) || 0), 0);
            const agregadoBultos = items.filter(it => it.producto === pi.producto).reduce((s, it) => s + (parseFloat(it.bultos) || 0), 0);
            const faltaPeso = Math.max(0, (parseFloat(pi.peso) || 0) - agregadoPeso);
            const faltaBultos = Math.max(0, (parseFloat(pi.bultos) || 0) - agregadoBultos);
            if (faltaPeso > 0 || faltaBultos > 0) break;
            idx++;
        }
        pedidoSeleccionado.idx = idx;
        if (idx >= pedidoSeleccionado.items.length) {
            selectItemProducto.value = '';
            inputPesoVender.value = '';
            inputBultosVender.value = '';
            guardarPedidoEnNavegador();
            actualizarEstadoPedido();
            return;
        }
        const pi = pedidoSeleccionado.items[idx];
        const agregadoPeso = items.filter(it => it.producto === pi.producto).reduce((s, it) => s + (parseFloat(it.peso) || 0), 0);
        const agregadoBultos = items.filter(it => it.producto === pi.producto).reduce((s, it) => s + (parseFloat(it.bultos) || 0), 0);
        const faltaPeso = Math.max(0, (parseFloat(pi.peso) || 0) - agregadoPeso);
        const faltaBultos = Math.max(0, (parseFloat(pi.bultos) || 0) - agregadoBultos);

        // seleccionar producto si existe en el inventario cargado
        if (pi.producto) {
            let opt = Array.from(selectItemProducto.options).find(o => o.value === pi.producto);
            if (!opt) { opt = document.createElement('option'); opt.value = pi.producto; opt.textContent = pi.producto; selectItemProducto.appendChild(opt); }
            selectItemProducto.value = pi.producto;
            // actualizar disponibilidad/precio sin disparar change (el change limpia peso/bultos)
            const disp = inventarioDisponible[pi.producto];
            if (disp) {
                spanPesoDisp.textContent = disp.peso.toFixed(2);
                spanBultosDisp.textContent = disp.bultos.toFixed(2);
                inputPesoVender.max = disp.peso;
                inputBultosVender.max = disp.bultos;
                const kardex = inventarioKardexMap[pi.producto];
                if (kardex && kardex.precio_venta) inputPrecio.value = formatearMonedaCOP(kardex.precio_venta);
            } else {
                spanPesoDisp.textContent = '-';
                spanBultosDisp.textContent = '-';
                inputPesoVender.max = '';
                inputBultosVender.max = '';
            }
        }
        // Rellenar peso y bultos faltantes
        inputPesoVender.value = faltaPeso > 0 ? faltaPeso.toFixed(2) : '';
        inputBultosVender.value = faltaBultos > 0 ? faltaBultos.toFixed(2) : '';
        if (typeof validarLimites === 'function') validarLimites();
        guardarPedidoEnNavegador();
        actualizarEstadoPedido();
    }

    btnGuardarCliente.addEventListener('click', async () => {
        const nombre = inputCliente.value.trim();
        if (!nombre) { mostrarError('Ingrese el nombre del cliente'); return; }
        try {
            const { error } = await window.supabaseClient
                .from('clientes')
                .insert({ cliente: nombre });
            if (error) throw error;
            mostrarExito('Cliente guardado');
            inputCliente.value = '';
            await cargarClientes();
        } catch (error) {
            console.error('Error guardando cliente:', error);
            mostrarError(error.message || 'Error al guardar cliente');
        }
    });

    // ===== PROVEEDORES =====

    async function cargarProveedores() {
        try {
            if (!selectItemProveedor) {
                console.error('selectItemProveedor no encontrado en el DOM');
                return;
            }
            const { data, error } = await window.supabaseClient
                .from('proveedores')
                .select('proveedor')
                .order('proveedor', { ascending: true });

            if (error) throw error;

            selectItemProveedor.innerHTML = '<option value="">Seleccione un proveedor</option>';
            if (!data || data.length === 0) {
                const opt = document.createElement('option');
                opt.value = '';
                opt.textContent = 'No hay proveedores registrados';
                selectItemProveedor.appendChild(opt);
                return;
            }
            data.forEach(p => {
                const optItem = document.createElement('option');
                optItem.value = p.proveedor;
                optItem.textContent = p.proveedor;
                selectItemProveedor.appendChild(optItem);
            });
        } catch (error) {
            console.error('Error cargando proveedores:', error);
            mostrarError('Error al cargar proveedores');
        }
    }

    // ===== PRODUCTOS POR PROVEEDOR Y FECHA =====

    async function cargarInventarioParaFactura() {
        // Usar proveedor/fecha del item (ahora son los únicos)
        const proveedor = selectItemProveedor.value;
        const fecha = inputItemFecha.value;

        // Preservar selección/valores actuales para no resetear el form al cambiar proveedor/fecha
        const productoPrevio = selectItemProducto.value;
        const pesoPrevio = inputPesoVender.value;
        const bultosPrevio = inputBultosVender.value;
        const precioPrevio = inputPrecio.value;

        selectItemProducto.innerHTML = '<option value="">Seleccione un producto</option>';
        spanPesoDisp.textContent = '-';
        spanBultosDisp.textContent = '-';
        inventarioDisponible = {};
        inventarioKardexMap = {}; // producto -> { inventario_id, precio_venta }

        const restaurarPrevio = () => {
            if (productoPrevio) {
                const optExtra = document.createElement('option');
                optExtra.value = productoPrevio;
                optExtra.textContent = productoPrevio;
                selectItemProducto.appendChild(optExtra);
                selectItemProducto.value = productoPrevio;
            }
            if (pesoPrevio) inputPesoVender.value = pesoPrevio;
            if (bultosPrevio) inputBultosVender.value = bultosPrevio;
            if (precioPrevio) inputPrecio.value = precioPrevio;
            if (typeof validarLimites === 'function') validarLimites();
        };

        if (!proveedor || !fecha) {
            restaurarPrevio();
            return;
        }

        try {
            const { data, error } = await window.supabaseClient
                .from('inventario')
                .select('id, producto, peso, cantidad, bultos')
                .eq('proveedor', proveedor)
                .eq('fecha', fecha);

            if (error) throw error;

            if (!data || data.length === 0) {
                restaurarPrevio();
                return;
            }

            // Agrupar productos (pueden venir en arrays JSONB)
            const productosSet = new Set();
            data.forEach(row => {
                const prods = parseJSONB(row.producto);
                const pesos = parseJSONB(row.peso);
                const bultosArr = parseJSONB(row.bultos);
                prods.forEach((p, idx) => {
                    productosSet.add(p);
                    inventarioDisponible[p] = {
                        peso: pesos[idx] !== null && pesos[idx] !== undefined ? parseFloat(pesos[idx]) : 0,
                        bultos: bultosArr[idx] !== null && bultosArr[idx] !== undefined ? parseFloat(bultosArr[idx]) : 0,
                        inventario_id: row.id
                    };
                });
            });

            // Obtener precios de kardex para cada inventario_id
            const inventarioIds = data.map(r => r.id);
            if (inventarioIds.length > 0) {
                const { data: kardexData, error: kardexError } = await window.supabaseClient
                    .from('kardex')
                    .select('inventario_id, precio_venta')
                    .in('inventario_id', inventarioIds)
                    .order('created_at', { ascending: false });

                if (!kardexError && kardexData) {
                    // Para cada inventario_id, guardar el precio_venta más reciente
                    const kardexPorInventario = {};
                    kardexData.forEach(k => {
                        if (!kardexPorInventario[k.inventario_id]) {
                            kardexPorInventario[k.inventario_id] = k.precio_venta;
                        }
                    });

                    // Mapear producto -> precio de kardex
                    data.forEach(row => {
                        const prods = parseJSONB(row.producto);
                        const preciosKardex = kardexPorInventario[row.id] || {};
                        prods.forEach((p, idx) => {
                            const precio = preciosKardex[p];
                            if (precio !== undefined && precio !== null) {
                                inventarioKardexMap[p] = {
                                    inventario_id: row.id,
                                    precio_venta: parseFloat(precio)
                                };
                            }
                        });
                    });
                }
            }

            productosSet.forEach(p => {
                const opt = document.createElement('option');
                opt.value = p;
                opt.textContent = p;
                selectItemProducto.appendChild(opt);
            });

            // Restaurar selección y valores previos si aún existen
            let productoRestaurado = false;
            if (productoPrevio) {
                const opt = Array.from(selectItemProducto.options).find(o => o.value === productoPrevio);
                if (opt) {
                    selectItemProducto.value = productoPrevio;
                    productoRestaurado = true;
                    const disp = inventarioDisponible[productoPrevio];
                    if (disp) {
                        spanPesoDisp.textContent = disp.peso.toFixed(2);
                        spanBultosDisp.textContent = disp.bultos.toFixed(2);
                        inputPesoVender.max = disp.peso;
                        inputBultosVender.max = disp.bultos;
                        const kardex = inventarioKardexMap[productoPrevio];
                        if (kardex && kardex.precio_venta && !precioPrevio) inputPrecio.value = formatearMonedaCOP(kardex.precio_venta);
                    }
                } else {
                    // Mantener el producto aunque no esté en el inventario de este proveedor/fecha
                    const optExtra = document.createElement('option');
                    optExtra.value = productoPrevio;
                    optExtra.textContent = productoPrevio;
                    selectItemProducto.appendChild(optExtra);
                    selectItemProducto.value = productoPrevio;
                    productoRestaurado = true;
                }
            }
            if (pesoPrevio) inputPesoVender.value = pesoPrevio;
            if (bultosPrevio) inputBultosVender.value = bultosPrevio;
            if (precioPrevio) inputPrecio.value = precioPrevio;
            if (typeof validarLimites === 'function') validarLimites();

            // Si hay un pedido seleccionado, rellenar el siguiente item pendiente
            // (solo si no había un producto ya ingresado manualmente)
            if (pedidoSeleccionado && !productoRestaurado) rellenarFormDesdePedido();
        } catch (error) {
            console.error('Error cargando inventario:', error);
            mostrarError('Error al cargar inventario');
        }
    }

    selectItemProveedor.addEventListener('change', cargarInventarioParaFactura);
    inputItemFecha.addEventListener('change', async () => {
        await cargarInventarioParaFactura();
        const producto = selectItemProducto.value;
        if (producto) {
            const precioDia = await obtenerPrecioDia(producto);
            if (precioDia !== null && !isNaN(precioDia) && precioDia > 0) {
                inputPrecio.value = formatearMonedaCOP(precioDia);
                validarLimites();
            }
        }
    });

    // Toggle panel de clientes
    if (btnToggleClientes && clientesContenido) {
        btnToggleClientes.addEventListener('click', () => {
            clientesAbierto = !clientesAbierto;
            if (clientesAbierto) {
                clientesContenido.style.display = '';
                iconoClientes.textContent = '▾';
            } else {
                clientesContenido.style.display = 'none';
                iconoClientes.textContent = '▸';
            }
        });
    }

    async function obtenerPrecioDia(producto) {
        if (!producto) return null;
        try {
            const { data, error } = await window.supabaseClient
                .from('precios')
                .select('precio_dia')
                .eq('producto', producto)
                .limit(1);
            if (error) throw error;
            if (data && data.length > 0 && data[0].precio_dia != null) return parseFloat(data[0].precio_dia);
            return null;
        } catch (e) {
            console.error('Error obteniendo precio del día:', e);
            return null;
        }
    }

    selectItemProducto.addEventListener('change', async () => {
        const producto = selectItemProducto.value;
        const disp = inventarioDisponible[producto];
        if (disp) {
            spanPesoDisp.textContent = disp.peso.toFixed(2);
            spanBultosDisp.textContent = disp.bultos.toFixed(2);
            inputPesoVender.max = disp.peso;
            inputBultosVender.max = disp.bultos;

            // Mostrar precio de kardex si existe
            const kardex = inventarioKardexMap[producto];
            if (kardex && kardex.precio_venta) {
                inputPrecio.value = formatearMonedaCOP(kardex.precio_venta);
            } else {
                inputPrecio.value = '';
            }
            // Priorizar precio del día (tabla precios) por producto
            const precioDia = await obtenerPrecioDia(producto);
            if (precioDia !== null && !isNaN(precioDia) && precioDia > 0) {
                inputPrecio.value = formatearMonedaCOP(precioDia);
            }
        } else {
            spanPesoDisp.textContent = '-';
            spanBultosDisp.textContent = '-';
            inputPesoVender.max = '';
            inputBultosVender.max = '';
            inputPrecio.value = '';
        }
        inputPesoVender.value = '';
        inputBultosVender.value = '';
    });

    // Validar en tiempo real que no exceda disponible y mostrar stock restante
    function validarLimites() {
        const producto = selectItemProducto.value;
        const disp = inventarioDisponible[producto];
        if (!disp) return;
        const peso = parseFloat(inputPesoVender.value) || 0;
        const bultos = parseFloat(inputBultosVender.value) || 0;
        const precio = parseNumero(inputPrecio.value);

        // Mostrar stock restante en tiempo real
        const pesoRestante = disp.peso - peso;
        const bultosRestante = disp.bultos - bultos;
        spanPesoDisp.textContent = pesoRestante >= 0 ? pesoRestante.toFixed(2) : 0;
        spanBultosDisp.textContent = bultosRestante >= 0 ? bultosRestante.toFixed(2) : 0;

        // Calcular subtotal estimado en tiempo real (sin reformatear el input en cada tecla)
        const subtotalEst = peso * precio;
        if (spanItemSubtotal) spanItemSubtotal.textContent = formatearMonedaCOP(subtotalEst);

        let valido = true;
        if (peso > disp.peso) { inputPesoVender.style.borderColor = '#e63757'; valido = false; }
        else { inputPesoVender.style.borderColor = ''; }
        if (bultos > disp.bultos) { inputBultosVender.style.borderColor = '#e63757'; valido = false; }
        else { inputBultosVender.style.borderColor = ''; }
        btnAgregarItem.disabled = !valido || peso <= 0 || bultos <= 0;
    }

    inputPesoVender.addEventListener('input', validarLimites);
    inputBultosVender.addEventListener('input', validarLimites);
    inputPrecio.addEventListener('input', validarLimites);
    inputPrecio.addEventListener('blur', () => {
        const precio = parseNumero(inputPrecio.value);
        inputPrecio.value = precio ? formatearMonedaCOP(precio) : '';
        validarLimites();
    });

    btnAgregarItem.addEventListener('click', () => {
        const producto = selectItemProducto.value;
        const peso = parseFloat(inputPesoVender.value);
        const bultos = parseFloat(inputBultosVender.value);
        const precio = parseNumero(inputPrecio.value);
        const proveedorItem = selectItemProveedor.value;
        const fechaItem = inputItemFecha.value;

        if (!producto) { mostrarError('Seleccione un producto'); return; }
        if (!proveedorItem) { mostrarError('Seleccione un proveedor'); return; }
        if (!fechaItem) { mostrarError('Seleccione una fecha'); return; }
        if (!peso || peso <= 0) { mostrarError('Ingrese el peso a vender'); return; }
        if (!bultos || bultos <= 0) { mostrarError('Ingrese los bultos a vender'); return; }
        if (!precio || precio <= 0) { mostrarError('Ingrese el precio unitario'); return; }

        const disp = inventarioDisponible[producto];
        if (peso > disp.peso) { mostrarError('El peso excede lo disponible'); return; }
        if (bultos > disp.bultos) { mostrarError('Los bultos exceden lo disponible'); return; }

        const subtotal = precio * peso;

        items.push({
            producto,
            peso,
            bultos,
            precio,
            subtotal,
            proveedor: proveedorItem,
            fecha: fechaItem
        });

        // Descontar en tiempo real del disponible local
        disp.peso -= peso;
        disp.bultos -= bultos;
        spanPesoDisp.textContent = disp.peso.toFixed(2);
        spanBultosDisp.textContent = disp.bultos.toFixed(2);

        limpiarItem();
        renderItems();
        actualizarEstadoPedido();
        // si hay pedido seleccionado, rellenar el siguiente producto/pendiente
        if (pedidoSeleccionado) rellenarFormDesdePedido();
    });

    function limpiarItem() {
        selectItemProducto.selectedIndex = 0;
        selectItemProveedor.selectedIndex = 0;
        inputItemFecha.value = '';
        inputPesoVender.value = '';
        inputBultosVender.value = '';
        inputPrecio.value = '';
        if (spanItemSubtotal) spanItemSubtotal.textContent = '0.00';
        spanPesoDisp.textContent = '-';
        spanBultosDisp.textContent = '-';
        inputPesoVender.max = '';
        inputBultosVender.max = '';
        inputPesoVender.style.borderColor = '';
        inputBultosVender.style.borderColor = '';
        btnAgregarItem.disabled = true;
    }

    // ===== ITEMS DE FACTURA =====

    function renderItems() {
        tbodyItems.innerHTML = '';
        let total = 0;
        items.forEach((item, idx) => {
            total += item.subtotal;

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${escapeHtml(item.producto)}</td>
                <td class="text-mono text-primary">${item.peso.toFixed(2)} KG</td>
                <td class="text-center">${item.bultos.toFixed(2)}</td>
                <td class="text-mono text-primary">${formatearMonedaCOP(item.precio)}</td>
                <td class="text-mono text-primary">${formatearMonedaCOP(item.subtotal)}</td>
                <td style="font-size:0.78rem;color:var(--text-secondary);line-height:1.3;">${escapeHtml(item.proveedor || '-')}<br><span style="opacity:.85;">${escapeHtml(item.fecha || '-')}</span></td>
                <td style="text-align:center;vertical-align:middle;"><button class="btn btn-danger btn-sm" onclick="removerItem(${idx})">×</button></td>
            `;
            tbodyItems.appendChild(tr);
        });
        spanTotal.textContent = formatearMonedaCOP(total);
    }

    window.removerItem = function (idx) {
        const item = items[idx];
        // Devolver al inventario disponible local si el producto aún está seleccionado en el dropdown
        items.splice(idx, 1);
        renderItems();
        actualizarEstadoPedido();
        if (pedidoSeleccionado) rellenarFormDesdePedido();
    };

    // ===== FACTURAS =====

    async function cargarFacturas() {
        try {
            const { data, error } = await window.supabaseClient
                .from('facturas')
                .select('id, created_at, cliente, producto, precio, cantidad, bultos, fecha, proveedor, total, metodo_pago')
                .order('created_at', { ascending: false });

            if (error) throw error;

            facturasCache = data || [];
            if (contadorFacturas) contadorFacturas.textContent = `${facturasCache.length} factura${facturasCache.length !== 1 ? 's' : ''}`;
            if (facturasContenido) facturasContenido.style.display = facturasAbierto ? '' : 'none';
            if (iconoFacturas) iconoFacturas.textContent = facturasAbierto ? '▾' : '▸';

            if (!data || data.length === 0) {
                listaFacturas.innerHTML = `<p class="text-center" style="color:var(--text-secondary); padding:1rem;">No hay facturas registradas</p>`;
            } else {
                let html = `<table class="table-wrap">
                    <thead><tr><th>N° Factura</th><th>Fecha factura</th><th>Cliente</th><th>Método de pago</th><th style="text-align:right">Total</th><th style="text-align:center">Acciones</th></tr></thead>
                    <tbody>`;
                data.forEach(f => {
                    // created_at = fecha de creación de la factura
                    const fechaFactura = f.created_at ? new Date(f.created_at).toLocaleDateString('es-CO') : '-';
                    const metodoPago = (f.metodo_pago || '').toString().trim() || '-';
                    html += `<tr>
                        <td style="font-weight:700;">#${escapeHtml(String(f.id ?? '-'))}</td>
                        <td>${fechaFactura}</td>
                        <td>${escapeHtml(f.cliente || '-')}</td>
                        <td>${escapeHtml(metodoPago)}</td>
                        <td style="text-align:right" class="text-mono text-primary">${formatearMonedaCOP(parseFloat(f.total || 0))}</td>
                        <td style="text-align:center; white-space:nowrap;">
                            <button class="btn btn-secondary btn-sm" onclick="verLoteFactura('${f.id}')" title="Ver lote" style="margin-right:0.25rem;">Lote</button>
                            <button class="btn btn-secondary btn-sm" onclick="verFactura('${f.id}')" title="Ver detalles">Ver</button>
                            <button class="btn btn-primary btn-sm" onclick="descargarFacturaPDF('${f.id}')" title="Descargar PDF" style="margin-left:0.25rem;">⬇ PDF</button>
                            <button class="btn btn-secondary btn-sm" onclick="descargarFacturaExcel('${f.id}')" title="Descargar Excel" style="margin-left:0.25rem;">📥 Excel</button>
                            <button class="btn btn-danger btn-sm" onclick="eliminarFactura('${f.id}')" style="margin-left:0.25rem;">Eliminar</button>
                        </td>
                    </tr>`;
                });
                html += `</tbody></table>`;
                listaFacturas.innerHTML = html;
            }
        } catch (error) {
            console.error('Error cargando facturas:', error);
            mostrarError('Error al cargar facturas');
        }
    }

    if (btnDescargarFacturasExcel) {
        btnDescargarFacturasExcel.addEventListener('click', descargarTodasFacturasExcel);
    }

    if (btnToggleFacturas && facturasContenido) {
        btnToggleFacturas.addEventListener('click', () => {
            facturasAbierto = !facturasAbierto;
            facturasContenido.style.display = facturasAbierto ? '' : 'none';
            if (iconoFacturas) iconoFacturas.textContent = facturasAbierto ? '▾' : '▸';
        });
    }

    window.eliminarFactura = async function (id) {
        if (!confirm('¿Eliminar esta factura?')) return;
        try {
            // Obtener datos de la factura antes de eliminar para devolver el stock
            const { data: factura, error: getError } = await window.supabaseClient
                .from('facturas')
                .select('proveedor, fecha, producto, cantidad, bultos, id_pedido')
                .eq('id', id)
                .single();

            if (getError) throw getError;

            const { error } = await window.supabaseClient
                .from('facturas')
                .delete()
                .eq('id', id);

            if (error) throw error;

            // Devolver stock al inventario
            if (factura) {
                const proveedores = Array.isArray(factura.proveedor) ? factura.proveedor : [factura.proveedor];
                const fechas = Array.isArray(factura.fecha) ? factura.fecha : [factura.fecha];
                const productos = Array.isArray(factura.producto) ? factura.producto : [factura.producto];
                const cantidades = Array.isArray(factura.cantidad) ? factura.cantidad : [factura.cantidad];
                const bultosArr = Array.isArray(factura.bultos) ? factura.bultos : [factura.bultos];
                for (let i = 0; i < productos.length; i++) {
                    await devolverInventario(proveedores[i], fechas[i], productos[i], cantidades[i], bultosArr[i]);
                }

                // Si la factura estaba ligada a un pedido, marcarlo como pendiente
                if (factura.id_pedido) {
                    const { error: pedidoError } = await window.supabaseClient
                        .from('pedidos')
                        .update({ estado: 'pendiente', id_factura: null })
                        .eq('id', factura.id_pedido);
                    if (pedidoError) throw pedidoError;
                }
            }

            mostrarExito('Factura eliminada y stock devuelto al inventario');
            await cargarFacturas();
            await cargarPedidos();
        } catch (error) {
            console.error('Error eliminando factura:', error);
            mostrarError('Error al eliminar factura');
        }
    };

    // Abrir modal nueva factura
    btnNuevaFactura.addEventListener('click', async () => {
        items = [];
        renderItems();
        formFactura.reset();
        // se deja vacio tras reset
        selectCliente.value = '';
        if (selectPedido) selectPedido.value = '';
        const est = document.getElementById('pedidoEstadoFactura'); if (est) { est.style.display = 'none'; est.textContent = ''; }
        // El selector de pedido siempre inicia vacío (sin preselección)
        pedidoSeleccionado = null;
        selectItemProducto.innerHTML = '<option value="">Seleccione un producto</option>';
        selectItemProveedor.innerHTML = '<option value="">Seleccione un proveedor</option>';
        inputItemFecha.value = '';
        spanPesoDisp.textContent = '-';
        spanBultosDisp.textContent = '-';
        inputPesoVender.value = '';
        inputBultosVender.value = '';
        inputPrecio.value = '';
        btnAgregarItem.disabled = true;
        await cargarProveedores();
        modalNuevaFactura.classList.add('show');
        document.body.style.overflow = 'hidden';
    });

    function cerrarModal() {
        modalNuevaFactura.classList.remove('show');
        document.body.style.overflow = '';
    }

    btnCerrarModal.addEventListener('click', cerrarModal);
    btnCancelarFactura.addEventListener('click', cerrarModal);
    modalNuevaFactura.addEventListener('click', (e) => { if (e.target === modalNuevaFactura) cerrarModal(); });

    // Emitir factura
    formFactura.addEventListener('submit', async (e) => {
        e.preventDefault();
        const cliente = selectCliente.value;
        const metodoPago = selectMetodoPago ? selectMetodoPago.value : '';

        if (!cliente) { mostrarError('Seleccione un cliente'); return; }
        if (!metodoPago) { mostrarError('Seleccione un método de pago'); return; }
        if (items.length === 0) { mostrarError('Agregue al menos un item'); return; }

        // Construir arrays JSONB para guardar (uno por item, con su propio proveedor y fecha)
        const productoArr = items.map(it => it.producto);
        const pesoArr = items.map(it => it.peso);
        const bultosArr = items.map(it => it.bultos);
        const precioArr = items.map(it => it.precio);
        const cantidadArr = items.map(it => it.peso); // cantidad = peso vendido
        const proveedorArr = items.map(it => it.proveedor);
        const fechaArr = items.map(it => it.fecha);
        const total = items.reduce((acc, it) => acc + it.subtotal, 0);

        try {
            // Restar del inventario real por cada par proveedor/fecha de cada item
            await descontarInventario(items);

            const { data: facturaInsertada, error } = await window.registrarFactura({
                cliente, fecha: fechaArr, proveedor: proveedorArr,
                producto: productoArr,
                precio: precioArr,
                cantidad: cantidadArr,
                bultos: bultosArr,
                total,
                metodo_pago: metodoPago,
                id_pedido: (pedidoSeleccionado && pedidoSeleccionado.id) ? pedidoSeleccionado.id : null
            });
            if (error) throw error;

            // Marcar pedido como despachado y guardar id_factura si la factura se emitió desde un pedido
            if (pedidoSeleccionado && pedidoSeleccionado.id) {
                const facturaId = facturaInsertada && facturaInsertada[0] ? facturaInsertada[0].id : null;
                const updatePedido = { estado: 'despachado' };
                if (facturaId) updatePedido.id_factura = facturaId;
                const { error: pedidoError } = await window.supabaseClient
                    .from('pedidos')
                    .update(updatePedido)
                    .eq('id', pedidoSeleccionado.id);
                if (pedidoError) throw pedidoError;
            }

            // Actualizar precios de venta en kardex por cada producto
            for (const item of items) {
                const kardex = inventarioKardexMap[item.producto];
                if (kardex && kardex.inventario_id) {
                    // Obtener el registro completo de kardex para conservar los otros precios
                    const { data: kardexRow, error: kardexRowError } = await window.supabaseClient
                        .from('kardex')
                        .select('precio_venta')
                        .eq('inventario_id', kardex.inventario_id)
                        .order('created_at', { ascending: false })
                        .limit(1);

                    const preciosExistentes = kardexRow && kardexRow[0] && kardexRow[0].precio_venta
                        ? { ...kardexRow[0].precio_venta }
                        : {};

                    const nuevosPrecios = {
                        ...preciosExistentes,
                        [item.producto]: item.precio
                    };

                    const { error: kardexError } = await window.supabaseClient
                        .from('kardex')
                        .update({ precio_venta: nuevosPrecios })
                        .eq('inventario_id', kardex.inventario_id);

                    if (kardexError) throw kardexError;
                }
            }

            // Marcar pedido como despachado si la factura se emitió desde un pedido
            if (pedidoSeleccionado && pedidoSeleccionado.id) {
                const { error: pedidoError } = await window.supabaseClient
                    .from('pedidos')
                    .update({ estado: 'despachado' })
                    .eq('id', pedidoSeleccionado.id);
                if (pedidoError) throw pedidoError;
            }

            mostrarExito('Factura emitida correctamente');
            cerrarModal();
            items = [];
            limpiarPedidoNavegador();
            const est = document.getElementById('pedidoEstadoFactura'); if (est) { est.style.display = 'none'; est.textContent = ''; }
            if (selectPedido) selectPedido.value = '';
            await cargarFacturas();
            await cargarPedidos();
        } catch (error) {
            console.error('Error emitiendo factura:', error);
            mostrarError(error.message || 'Error al emitir factura');
        }
    });

    // Restar peso, cantidad y bultos del inventario de Supabase por producto, proveedor y fecha de cada item
    async function descontarInventario(itemsFactura) {
        // Agrupar items por proveedor+fecha para consultar inventario una vez por par
        const grupos = {};
        for (const item of itemsFactura) {
            const clave = item.proveedor + '|' + item.fecha;
            if (!grupos[clave]) grupos[clave] = { proveedor: item.proveedor, fecha: item.fecha, items: [] };
            grupos[clave].items.push(item);
        }

        for (const clave of Object.keys(grupos)) {
            const grupo = grupos[clave];
            const { data, error } = await window.supabaseClient
                .from('inventario')
                .select('id, producto, peso, cantidad, bultos')
                .eq('proveedor', grupo.proveedor)
                .eq('fecha', grupo.fecha);

            if (error) throw error;
            if (!data || data.length === 0) {
                throw new Error(`No hay inventario para ${grupo.proveedor} del ${grupo.fecha}`);
            }

            for (const item of grupo.items) {
                let pesoRestante = parseFloat(item.peso) || 0;
                let bultosRestante = parseFloat(item.bultos) || 0;

                for (const fila of data) {
                    if (pesoRestante <= 0 && bultosRestante <= 0) break;

                    const prods = parseJSONB(fila.producto);
                    const idxProd = prods.indexOf(item.producto);
                    if (idxProd === -1) continue;

                    const pesos = parseJSONB(fila.peso);
                    const cantidades = parseJSONB(fila.cantidad);
                    const bultosArr = parseJSONB(fila.bultos);

                    const pesoDisponible = parseFloat(pesos[idxProd]) || 0;
                    const bultosDisponibles = parseFloat(bultosArr[idxProd]) || 0;

                    const pesoADescontar = parseFloat(pesoRestante) || 0;
                    const bultosADescontar = parseFloat(bultosRestante) || 0;

                    const nuevosPesos = [...pesos];
                    const nuevosCantidades = [...cantidades];
                    const nuevosBultos = [...bultosArr];

                    nuevosPesos[idxProd] = parseFloat((pesoDisponible - pesoADescontar).toFixed(2));
                    nuevosBultos[idxProd] = parseFloat((bultosDisponibles - bultosADescontar).toFixed(2));

                    const { error: updError } = await window.supabaseClient
                        .from('inventario')
                        .update({
                            peso: nuevosPesos,
                            bultos: nuevosBultos
                        })
                        .eq('id', fila.id);

                    if (updError) throw updError;

                    fila.peso = nuevosPesos;
                    fila.bultos = nuevosBultos;

                    pesoRestante = parseFloat((pesoRestante - pesoADescontar).toFixed(2));
                    bultosRestante = parseFloat((bultosRestante - bultosADescontar).toFixed(2));
                }
            }
        }
    }

    // Devolver stock al inventario al eliminar una factura (un producto por llamada)
    async function devolverInventario(proveedor, fecha, producto, cantidad, bultosItem) {
        try {
            if (!producto) return;
            const cant = parseFloat(cantidad || 0);
            const bultos = parseFloat(bultosItem || 0);
            if (cant <= 0 && bultos <= 0) return;

            const { data, error } = await window.supabaseClient
                .from('inventario')
                .select('id, producto, peso, bultos')
                .eq('proveedor', proveedor)
                .eq('fecha', fecha);

            if (error) throw error;
            if (!data || data.length === 0) return;

            for (const fila of data) {
                const filaProds = parseJSONB(fila.producto);
                const idxProd = filaProds.indexOf(producto);
                if (idxProd === -1) continue;

                const pesos = parseJSONB(fila.peso);
                const bultosArrFila = parseJSONB(fila.bultos);

                const nuevosPesos = [...pesos];
                const nuevosBultos = [...bultosArrFila];

                nuevosPesos[idxProd] = parseFloat((parseFloat(pesos[idxProd] || 0) + cant).toFixed(2));
                nuevosBultos[idxProd] = parseFloat((parseFloat(bultosArrFila[idxProd] || 0) + bultos).toFixed(2));

                const { error: updError } = await window.supabaseClient
                    .from('inventario')
                    .update({
                        peso: nuevosPesos,
                        bultos: nuevosBultos
                    })
                    .eq('id', fila.id);

                if (updError) throw updError;
                break;
            }
        } catch (error) {
            console.error('Error devolviendo inventario:', error);
            throw error;
        }
    }

    // Logout
    const logoutBtn = document.getElementById('logoutBtn');
    const sidebarLogoutBtn = document.getElementById('sidebarLogoutBtn');
    const handleLogout = async () => {
        await window.supabaseClient.auth.signOut();
        window.location.href = 'index.html';
    };
    if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);
    if (sidebarLogoutBtn) sidebarLogoutBtn.addEventListener('click', handleLogout);

    // Cargar datos iniciales
    await cargarClientes();
    await cargarProveedores();
    await cargarFacturas();
    await cargarPedidos();

    // ===== MODAL LOTE =====
    const modalLote = document.getElementById('modalLote');
    const btnCerrarLote = document.getElementById('btnCerrarLote');
    const btnCerrarModalLote = document.getElementById('cerrarModalLote');
    const detalleLoteContenido = document.getElementById('detalleLoteContenido');

    window.verLoteFactura = async function(id) {
        try {
            const { data: factura, error } = await window.supabaseClient
                .from('facturas')
                .select('id, producto, fecha, proveedor, cantidad, bultos, precio')
                .eq('id', id)
                .single();

            if (error) throw error;
            if (!factura) { mostrarError('Factura no encontrada'); return; }

            const productos = parseJSONB(factura.producto);
            const fechas = parseJSONB(factura.fecha);
            const proveedores = parseJSONB(factura.proveedor);
            const cantidades = parseJSONB(factura.cantidad);
            const bultosArr = parseJSONB(factura.bultos);
            const preciosArr = parseJSONB(factura.precio);

            // Agrupar por lote (proveedor + fecha)
            const grupos = {};
            productos.forEach((p, i) => {
                const prov = proveedores[i] ?? '-';
                const fec = fechas[i] ?? '-';
                const key = `${prov}__${fec}`;
                if (!grupos[key]) grupos[key] = { proveedor: prov, fecha: fec, items: [], totalKg: 0, totalBultos: 0, totalValor: 0 };
                const kg = parseFloat(cantidades[i]?.valor ?? cantidades[i] ?? 0) || 0;
                const bult = parseFloat(bultosArr[i]?.valor ?? bultosArr[i] ?? 0) || 0;
                const precio = parseFloat(preciosArr[i]?.valor ?? preciosArr[i] ?? 0) || 0;
                grupos[key].items.push({ producto: p, kg, bultos: bult, precio, total: kg * precio });
                grupos[key].totalKg += kg;
                grupos[key].totalBultos += bult;
                grupos[key].totalValor += kg * precio;
            });

            let html = '';
            Object.values(grupos).forEach(g => {
                html += `
                <div style="border:1px solid #e9ecef;border-radius:10px;overflow:hidden;margin-bottom:0.9rem;">
                    <div style="padding:0.7rem 1rem;background:#f8fafc;border-bottom:1px solid #e9ecef;display:flex;justify-content:space-between;gap:1rem;flex-wrap:wrap;">
                        <div style="font-weight:700;color:#2c3e50;">Lote: ${escapeHtml(String(g.proveedor))}</div>
                        <div style="color:#6c757d;font-size:0.85rem;">Fecha: ${escapeHtml(String(g.fecha))}</div>
                    </div>
                    <table style="width:100%;border-collapse:collapse;font-size:0.88rem;">
                        <thead>
                            <tr style="background:#fff;">
                                <th style="padding:0.7rem 1rem;text-align:left;border-bottom:1px solid #e9ecef;color:#6c757d;font-size:0.72rem;text-transform:uppercase;">Producto</th>
                                <th style="padding:0.7rem 1rem;text-align:center;border-bottom:1px solid #e9ecef;color:#6c757d;font-size:0.72rem;text-transform:uppercase;">Kg vendidos</th>
                                <th style="padding:0.7rem 1rem;text-align:center;border-bottom:1px solid #e9ecef;color:#6c757d;font-size:0.72rem;text-transform:uppercase;">Bultos</th>
                                <th style="padding:0.7rem 1rem;text-align:right;border-bottom:1px solid #e9ecef;color:#6c757d;font-size:0.72rem;text-transform:uppercase;">Precio/kg</th>
                                <th style="padding:0.7rem 1rem;text-align:right;border-bottom:1px solid #e9ecef;color:#6c757d;font-size:0.72rem;text-transform:uppercase;">Total</th>
                            </tr>
                        </thead>
                        <tbody>`;
                g.items.forEach(it => {
                    html += `
                            <tr>
                                <td style="padding:0.7rem 1rem;border-bottom:1px solid #f1f3f5;color:#2c3e50;font-weight:500;">${escapeHtml(it.producto ?? '-')}</td>
                                <td style="padding:0.7rem 1rem;border-bottom:1px solid #f1f3f5;text-align:center;color:#495057;">${Number(it.kg).toFixed(2)}</td>
                                <td style="padding:0.7rem 1rem;border-bottom:1px solid #f1f3f5;text-align:center;color:#495057;">${Number(it.bultos).toFixed(2)}</td>
                                <td style="padding:0.7rem 1rem;border-bottom:1px solid #f1f3f5;text-align:right;color:#495057;">${formatearMonedaCOP(it.precio)}</td>
                                <td style="padding:0.7rem 1rem;border-bottom:1px solid #f1f3f5;text-align:right;color:#2c3e50;font-weight:600;">${formatearMonedaCOP(it.total)}</td>
                            </tr>`;
                });
                html += `
                        </tbody>
                        <tfoot>
                            <tr style="background:#fafafa;">
                                <td style="padding:0.7rem 1rem;font-weight:700;color:#2c3e50;">Total lote</td>
                                <td style="padding:0.7rem 1rem;text-align:center;font-weight:700;">${g.totalKg.toFixed(2)}</td>
                                <td style="padding:0.7rem 1rem;text-align:center;font-weight:700;">${g.totalBultos.toFixed(2)}</td>
                                <td></td>
                                <td style="padding:0.7rem 1rem;text-align:right;font-weight:700;color:#2c3e50;">${formatearMonedaCOP(g.totalValor)}</td>
                            </tr>
                        </tfoot>
                    </table>
                </div>`;
            });

            detalleLoteContenido.innerHTML = html || '<p style="color:#6c757d;">Sin datos de lote.</p>';
            modalLote.classList.add('show');
            document.body.style.overflow = 'hidden';
        } catch (error) {
            console.error('Error cargando lote:', error);
            mostrarError('Error al cargar lote de la factura');
        }
    };

    function cerrarModalLote() {
        modalLote.classList.remove('show');
        document.body.style.overflow = '';
    }

    if (btnCerrarLote) btnCerrarLote.addEventListener('click', cerrarModalLote);
    if (btnCerrarModalLote) btnCerrarModalLote.addEventListener('click', cerrarModalLote);
    if (modalLote) modalLote.addEventListener('click', (e) => { if (e.target === modalLote) cerrarModalLote(); });

    // ===== MODAL VER FACTURA =====
    const modalVerFactura = document.getElementById('modalVerFactura');
    const btnCerrarVerFactura = document.getElementById('btnCerrarVerFactura');
    const btnCerrarModalVerFactura = document.getElementById('cerrarModalVerFactura');
    const detalleFacturaContenido = document.getElementById('detalleFacturaContenido');

    window.verFactura = async function(id) {
        try {
            // Obtener factura completa con todos los datos
            const { data: factura, error } = await window.supabaseClient
                .from('facturas')
                .select('id, created_at, cliente, producto, precio, cantidad, bultos, fecha, proveedor, total, metodo_pago')
                .eq('id', id)
                .single();

            if (error) throw error;
            if (!factura) {
                mostrarError('Factura no encontrada');
                return;
            }

            // Parsear arrays JSONB
            const productos = parseJSONB(factura.producto);
            const precios = parseJSONB(factura.precio);
            const cantidades = parseJSONB(factura.cantidad);
            const bultos = parseJSONB(factura.bultos);

            // Formatear fecha de factura (created_at = fecha de emisión)
            const fechaFactura = factura.created_at 
                ? new Date(factura.created_at).toLocaleString('es-CO', { 
                    year: 'numeric', month: 'long', day: 'numeric', 
                    hour: '2-digit', minute: '2-digit' 
                }) 
                : 'N/A';

            const metodoPago = (factura.metodo_pago || '').toString().trim();
            const metodoPagoHtml = `
                    <div style="background:#f8fafc;border:1px solid #e9ecef;border-radius:10px;padding:0.85rem;">
                        <div style="font-size:0.72rem;text-transform:uppercase;letter-spacing:.04em;color:#6c757d;margin-bottom:0.35rem;">Método de pago</div>
                        <div style="font-weight:600;color:#2c3e50;">${escapeHtml(metodoPago || '-')}</div>
                    </div>`;

            // Generar HTML del detalle
            let html = `
                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:0.75rem;margin-bottom:1rem;">
                    <div style="background:#f8fafc;border:1px solid #e9ecef;border-radius:10px;padding:0.85rem;">
                        <div style="font-size:0.72rem;text-transform:uppercase;letter-spacing:.04em;color:#6c757d;margin-bottom:0.35rem;">Fecha</div>
                        <div style="font-weight:600;color:#2c3e50;">${fechaFactura}</div>
                    </div>
                    <div style="background:#f8fafc;border:1px solid #e9ecef;border-radius:10px;padding:0.85rem;">
                        <div style="font-size:0.72rem;text-transform:uppercase;letter-spacing:.04em;color:#6c757d;margin-bottom:0.35rem;">Cliente</div>
                        <div style="font-weight:600;color:#2c3e50;">${escapeHtml(factura.cliente || '-')}</div>
                    </div>${metodoPagoHtml}
                </div>

                <div style="border:1px solid #e9ecef;border-radius:12px;overflow:hidden;">
                    <div style="padding:0.85rem 1rem;background:#f8fafc;border-bottom:1px solid #e9ecef;font-weight:700;color:#2c3e50;font-size:0.92rem;">Productos</div>
                    <div style="overflow-x:auto;">
                        <table style="width:100%;border-collapse:collapse;font-size:0.88rem;">
                            <thead>
                                <tr style="background:#fff;">
                                    <th style="padding:0.8rem 1rem;text-align:left;border-bottom:1px solid #e9ecef;color:#6c757d;font-size:0.75rem;text-transform:uppercase;letter-spacing:.04em;">Producto</th>
                                    <th style="padding:0.8rem 1rem;text-align:center;border-bottom:1px solid #e9ecef;color:#6c757d;font-size:0.75rem;text-transform:uppercase;letter-spacing:.04em;">Peso (KG)</th>
                                    <th style="padding:0.8rem 1rem;text-align:center;border-bottom:1px solid #e9ecef;color:#6c757d;font-size:0.75rem;text-transform:uppercase;letter-spacing:.04em;">Bultos</th>
                                    <th style="padding:0.8rem 1rem;text-align:right;border-bottom:1px solid #e9ecef;color:#6c757d;font-size:0.75rem;text-transform:uppercase;letter-spacing:.04em;">Precio/KG</th>
                                    <th style="padding:0.8rem 1rem;text-align:right;border-bottom:1px solid #e9ecef;color:#6c757d;font-size:0.75rem;text-transform:uppercase;letter-spacing:.04em;">Subtotal</th>
                                </tr>
                            </thead>
                            <tbody>`;

            productos.forEach((p, i) => {
                const peso = parseFloat(cantidades[i] || 0);
                const bulto = parseFloat(bultos[i] || 0);
                const precio = parseFloat(precios[i] || 0);
                const subtotal = peso * precio;
                html += `
                    <tr>
                        <td style="padding:0.8rem 1rem;border-bottom:1px solid #f1f3f5;color:#2c3e50;font-weight:500;">${escapeHtml(p)}</td>
                        <td style="padding:0.8rem 1rem;border-bottom:1px solid #f1f3f5;text-align:center;color:#495057;">${peso.toFixed(2)}</td>
                        <td style="padding:0.8rem 1rem;border-bottom:1px solid #f1f3f5;text-align:center;color:#495057;">${bulto.toFixed(2)}</td>
                        <td style="padding:0.8rem 1rem;border-bottom:1px solid #f1f3f5;text-align:right;color:#495057;">${formatearMonedaCOP(precio)}</td>
                        <td style="padding:0.8rem 1rem;border-bottom:1px solid #f1f3f5;text-align:right;font-weight:700;color:#2c3e50;">${formatearMonedaCOP(subtotal)}</td>
                    </tr>`;
            });

            html += `
                        </tbody>
                    </table>
                    </div>
                </div>
                <div style="display:flex;justify-content:flex-end;margin-top:1rem;">
                    <div style="min-width:220px;background:#f8fafc;border:1px solid #e9ecef;border-radius:10px;padding:0.9rem 1rem;">
                        <div style="font-size:0.75rem;text-transform:uppercase;letter-spacing:.04em;color:#6c757d;margin-bottom:0.25rem;">Total factura</div>
                        <div style="font-size:1.35rem;font-weight:800;color:#2c3e50;">${formatearMonedaCOP(parseFloat(factura.total || 0))}</div>
                    </div>
                </div>
            `;

            detalleFacturaContenido.innerHTML = html;
            detalleFacturaContenido.dataset.facturaId = factura.id;
            modalVerFactura.classList.add('show');
            document.body.style.overflow = 'hidden';

        } catch (error) {
            console.error('Error cargando factura:', error);
            mostrarError('Error al cargar detalle de factura');
        }
    };

    function cerrarModalVerFactura() {
        modalVerFactura.classList.remove('show');
        document.body.style.overflow = '';
    }

    if (btnCerrarVerFactura) btnCerrarVerFactura.addEventListener('click', cerrarModalVerFactura);
    if (btnCerrarModalVerFactura) btnCerrarModalVerFactura.addEventListener('click', cerrarModalVerFactura);
    if (modalVerFactura) modalVerFactura.addEventListener('click', (e) => { if (e.target === modalVerFactura) cerrarModalVerFactura(); });

    // Descargar PDF de la factura desde el modal ver factura
    const btnDescargarPDF = document.getElementById('btnDescargarPDF');
    if (btnDescargarPDF) {
        btnDescargarPDF.addEventListener('click', async () => {
            const facturaId = detalleFacturaContenido.dataset.facturaId;
            if (!facturaId) { mostrarError('No se pudo identificar la factura'); return; }
            await descargarFacturaPDF(facturaId);
        });
    }

    function obtenerItemsFactura(factura) {
        const productos = parseJSONB(factura.producto);
        const precios = parseJSONB(factura.precio);
        const cantidades = parseJSONB(factura.cantidad);
        const bultosArr = parseJSONB(factura.bultos);
        const proveedores = parseJSONB(factura.proveedor);
        const fechasLote = parseJSONB(factura.fecha);
        const max = Math.max(productos.length, precios.length, cantidades.length, bultosArr.length, proveedores.length, fechasLote.length, 1);
        const items = [];
        for (let i = 0; i < max; i++) {
            const peso = parseFloat(cantidades[i]?.valor ?? cantidades[i] ?? 0) || 0;
            const bultos = parseFloat(bultosArr[i]?.valor ?? bultosArr[i] ?? 0) || 0;
            const precio = parseFloat(precios[i]?.valor ?? precios[i] ?? 0) || 0;
            const provRaw = proveedores[i];
            const proveedor = (provRaw && typeof provRaw === 'object') ? (provRaw.nombre || provRaw.proveedor || Object.values(provRaw).join(' ')) : (provRaw ?? '-');
            const fechaRaw = fechasLote[i];
            const fechaLote = (fechaRaw && typeof fechaRaw === 'object') ? (fechaRaw.fecha || Object.values(fechaRaw).join(' ')) : (fechaRaw ?? '-');
            items.push({
                producto: productos[i] ?? '-',
                lote: proveedor || '-',
                fechaLote: fechaLote || '-',
                peso,
                bultos,
                precio,
                subtotal: peso * precio
            });
        }
        return items;
    }

    function construirSeccionFacturaExcel(factura) {
        const fechaFactura = factura.created_at ? new Date(factura.created_at).toLocaleDateString('es-CO') : '-';
        const metodoPago = (factura.metodo_pago || '').toString().trim();
        const total = parseFloat(factura.total || 0);
        const items = obtenerItemsFactura(factura);
        const filas = items.map(it => `<tr>
            <td style="border:1px solid #999;padding:6px;">${escapeHtml(String(it.producto ?? '-'))}</td>
            <td style="border:1px solid #999;padding:6px;">${escapeHtml(String(it.lote ?? '-'))}</td>
            <td style="border:1px solid #999;padding:6px;text-align:center;">${escapeHtml(String(it.fechaLote ?? '-'))}</td>
            <td style="border:1px solid #999;padding:6px;text-align:right;mso-number-format:'0.00';">${it.peso.toFixed(2)}</td>
            <td style="border:1px solid #999;padding:6px;text-align:right;mso-number-format:'0.00';">${it.bultos.toFixed(2)}</td>
            <td style="border:1px solid #999;padding:6px;text-align:right;mso-number-format:'0.00';">${it.precio.toFixed(2)}</td>
            <td style="border:1px solid #999;padding:6px;text-align:right;mso-number-format:'0.00';">${it.subtotal.toFixed(2)}</td>
        </tr>`).join('');

        const totalKg = items.reduce((s, it) => s + it.peso, 0);
        const totalBultos = items.reduce((s, it) => s + it.bultos, 0);

        return `
        <div style="margin-bottom:18px;">
            <table border="0" cellspacing="0" cellpadding="4" style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:12px;margin-bottom:6px;">
                <tr><td colspan="4" style="font-size:14px;font-weight:bold;color:#1f5f2a;padding:4px 0;">Factura #${escapeHtml(String(factura.id ?? '-'))}</td></tr>
                <tr>
                    <td style="font-weight:bold;padding:2px 8px 2px 0;">Fecha factura:</td><td style="padding:2px 16px 2px 0;">${escapeHtml(fechaFactura)}</td>
                    <td style="font-weight:bold;padding:2px 8px 2px 0;">Cliente:</td><td style="padding:2px 0;">${escapeHtml(factura.cliente || '-')}</td>
                </tr>
                <tr>
                    <td style="font-weight:bold;padding:2px 8px 2px 0;">Método de pago:</td><td style="padding:2px 16px 2px 0;">${metodoPago ? escapeHtml(metodoPago) : '-'}</td>
                    <td style="font-weight:bold;padding:2px 8px 2px 0;">Total factura:</td><td style="padding:2px 0;font-weight:bold;">${total.toFixed(2)}</td>
                </tr>
            </table>
            <table border="1" cellspacing="0" cellpadding="6" style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:12px;width:100%;">
                <thead>
                    <tr>
                        <th style="background:#D9E2F3;font-weight:bold;border:1px solid #999;padding:6px;text-align:left;">Producto</th>
                        <th style="background:#D9E2F3;font-weight:bold;border:1px solid #999;padding:6px;text-align:left;">Lote (Proveedor)</th>
                        <th style="background:#D9E2F3;font-weight:bold;border:1px solid #999;padding:6px;text-align:center;">Fecha lote</th>
                        <th style="background:#D9E2F3;font-weight:bold;border:1px solid #999;padding:6px;text-align:right;">Kg vendidos</th>
                        <th style="background:#D9E2F3;font-weight:bold;border:1px solid #999;padding:6px;text-align:right;">Bultos</th>
                        <th style="background:#D9E2F3;font-weight:bold;border:1px solid #999;padding:6px;text-align:right;">Precio por kg</th>
                        <th style="background:#D9E2F3;font-weight:bold;border:1px solid #999;padding:6px;text-align:right;">Subtotal</th>
                    </tr>
                </thead>
                <tbody>${filas}</tbody>
                <tfoot>
                    <tr>
                        <td colspan="3" style="border:1px solid #999;padding:6px;font-weight:bold;background:#F2F2F2;">Totales</td>
                        <td style="border:1px solid #999;padding:6px;text-align:right;font-weight:bold;background:#F2F2F2;mso-number-format:'0.00';">${totalKg.toFixed(2)}</td>
                        <td style="border:1px solid #999;padding:6px;text-align:right;font-weight:bold;background:#F2F2F2;mso-number-format:'0.00';">${totalBultos.toFixed(2)}</td>
                        <td style="border:1px solid #999;padding:6px;background:#F2F2F2;"></td>
                        <td style="border:1px solid #999;padding:6px;text-align:right;font-weight:bold;background:#F2F2F2;mso-number-format:'0.00';">${total.toFixed(2)}</td>
                    </tr>
                </tfoot>
            </table>
        </div>`;
    }

    function descargarExcelFacturas(nombreArchivo, titulo, facturas) {
        const secciones = facturas.map(f => construirSeccionFacturaExcel(f)).join('<hr style="border:0;border-top:2px solid #999;margin:18px 0;">');
        const contenido = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="UTF-8">
<!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>${escapeHtml(titulo).slice(0, 31)}</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
</head>
<body style="font-family:Arial,sans-serif;">
<h2 style="font-family:Arial,sans-serif;color:#2c3e50;">${escapeHtml(titulo)}</h2>
${secciones}
</body>
</html>`;
        const blob = new Blob(['\uFEFF' + contenido], { type: 'application/vnd.ms-excel;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = nombreArchivo;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    window.descargarFacturaExcel = async function(id) {
        try {
            let factura = facturasCache.find(f => String(f.id) === String(id));
            if (!factura) {
                const { data, error } = await window.supabaseClient
                    .from('facturas')
                    .select('id, created_at, cliente, producto, precio, cantidad, bultos, fecha, proveedor, total, metodo_pago')
                    .eq('id', id)
                    .single();
                if (error) throw error;
                factura = data;
            }
            if (!factura) { mostrarError('Factura no encontrada'); return; }

            const nombre = `factura_${factura.id}_${(factura.cliente || 'cliente').replace(/[^a-zA-Z0-9_-]/g, '_')}.xls`;
            descargarExcelFacturas(nombre, `Factura #${factura.id}`, [factura]);
            mostrarExito('Factura descargada en Excel');
        } catch (error) {
            console.error('Error descargando Excel de factura:', error);
            mostrarError('Error al descargar Excel de la factura');
        }
    };

    function descargarTodasFacturasExcel() {
        if (!facturasCache || facturasCache.length === 0) {
            mostrarError('No hay facturas para descargar');
            return;
        }
        const hoy = new Date().toISOString().split('T')[0];
        descargarExcelFacturas(`historial_facturas_${hoy}.xls`, 'Historial de facturas', facturasCache);
        mostrarExito('Historial de facturas descargado en Excel');
    }

    // Descargar factura en PDF
    window.descargarFacturaPDF = async function(id) {
        try {
            const { data: factura, error } = await window.supabaseClient
                .from('facturas')
                .select('id, created_at, cliente, producto, precio, cantidad, bultos, fecha, proveedor, total, metodo_pago')
                .eq('id', id)
                .single();

            if (error) throw error;
            if (!factura) { mostrarError('Factura no encontrada'); return; }

            const productos = parseJSONB(factura.producto);
            const precios = parseJSONB(factura.precio);
            const cantidades = parseJSONB(factura.cantidad);
            const bultosArr = parseJSONB(factura.bultos);

            const fechaFactura = factura.created_at
                ? new Date(factura.created_at).toLocaleDateString('es-CO', {
                    year: 'numeric', month: '2-digit', day: '2-digit'
                })
                : 'N/A';

            const logoUrl = new URL('imagenes/logo_provincia.png', window.location.href).href;
            const totalFactura = parseFloat(factura.total || 0);

            const metodoPago = (factura.metodo_pago || '').toString().trim();
            const metodoPagoHtml = metodoPago ? `
                    <div style="border:1px solid #d8c38a;padding:3px 6px;background:#fffaf0;min-width:0;">
                        <div style="font-size:12.5px;color:#6b7280;text-transform:uppercase;letter-spacing:.04em;">Método de pago</div>
                        <div style="font-size:15px;font-weight:700;color:#1f2d3d;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(metodoPago)}</div>
                    </div>` : '';

            // Generar HTML del ticket/factura (140 x 179 mm, ajustado)
            const printContainer = document.createElement('div');
            printContainer.style.fontFamily = "Arial, Helvetica, sans-serif";
            printContainer.style.fontSize = '14.5px';
            printContainer.style.color = '#1f2d3d';
            printContainer.style.padding = '3mm 4mm';
            printContainer.style.width = '140mm';    // ancho solicitado
            printContainer.style.height = '179mm';   // altura reducida
            printContainer.style.background = '#fff3d7';
            printContainer.style.boxSizing = 'border-box';
            printContainer.style.position = 'relative';
            printContainer.style.display = 'flex';
            printContainer.style.flexDirection = 'column';
            printContainer.style.overflow = 'hidden';

            printContainer.innerHTML = `
                <div style="display:flex;align-items:center;gap:6px;border-bottom:2px solid #b8892e;padding-bottom:2px;margin-bottom:4px;">
                    <img src="${logoUrl}" alt="Logo" style="width:135px;height:135px;object-fit:contain;flex:0 0 auto;" crossorigin="anonymous">
                    <div style="flex:1;min-width:0;">
                        <div style="font-size:21px;font-weight:800;color:#1f5f2a;letter-spacing:0.2px;line-height:1.1;">Pollos La Provincia</div>
                    </div>
                    <div style="text-align:right;flex:0 0 auto;">
                        <div style="background:#1f5f2a;color:#fff;padding:2px 6px;border-radius:3px;">
                            <div style="font-size:12.5px;letter-spacing:.06em;text-transform:uppercase;opacity:.9;">Factura de venta</div>
                            <div style="font-size:19px;font-weight:800;line-height:1.1;">N° ${factura.id}</div>
                        </div>
                    </div>
                </div>

                <div style="display:grid;grid-template-columns:1.4fr 1fr${metodoPagoHtml ? ' 1fr' : ''};gap:5px;margin-bottom:5px;">
                    <div style="border:1px solid #d8c38a;border-left:4px solid #b8892e;padding:3px 6px;background:#fffaf0;min-width:0;">
                        <div style="font-size:12.5px;color:#6b7280;text-transform:uppercase;letter-spacing:.04em;">Cliente</div>
                        <div style="font-size:15px;font-weight:700;color:#1f2d3d;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(factura.cliente || '-')}</div>
                    </div>
                    <div style="border:1px solid #d8c38a;padding:3px 6px;background:#fffaf0;min-width:0;">
                        <div style="font-size:12.5px;color:#6b7280;text-transform:uppercase;letter-spacing:.04em;">Fecha</div>
                        <div style="font-size:15px;font-weight:700;color:#1f2d3d;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${fechaFactura}</div>
                    </div>${metodoPagoHtml}
                </div>

                <div style="flex:1 1 auto;min-height:0;overflow:hidden;">
                    <table style="width:100%;border-collapse:collapse;font-size:14px;table-layout:fixed;">
                        <thead>
                            <tr style="background:#1f5f2a;color:#fff;">
                                <th style="padding:3px 4px;text-align:left;border:1px solid #1f5f2a;font-size:13px;text-transform:uppercase;">Producto</th>
                                <th style="padding:3px 4px;text-align:center;border:1px solid #1f5f2a;font-size:13px;text-transform:uppercase;width:14%;">Kg</th>
                                <th style="padding:3px 4px;text-align:center;border:1px solid #1f5f2a;font-size:13px;text-transform:uppercase;width:12%;">Bultos</th>
                                <th style="padding:3px 4px;text-align:right;border:1px solid #1f5f2a;font-size:13px;text-transform:uppercase;width:20%;">Precio/kg</th>
                                <th style="padding:3px 4px;text-align:right;border:1px solid #1f5f2a;font-size:13px;text-transform:uppercase;width:20%;">Subtotal</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${productos.map((p, i) => {
                                const peso = parseFloat(cantidades[i] || 0);
                                const bulto = parseFloat(bultosArr[i] || 0);
                                const precio = parseFloat(precios[i] || 0);
                                const subtotal = peso * precio;
                                const bg = i % 2 === 0 ? '#ffffff' : '#fbf7ea';
                                return `<tr style="background:${bg};">
                                    <td style="padding:3px 4px;border:1px solid #d8c38a;color:#1f2d3d;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(p)}</td>
                                    <td style="padding:2px 4px;text-align:center;border:1px solid #d8c38a;">${peso.toFixed(2)}</td>
                                    <td style="padding:2px 4px;text-align:center;border:1px solid #d8c38a;">${Number.isFinite(bulto) ? bulto.toFixed(2) : '0.00'}</td>
                                    <td style="padding:2px 4px;text-align:right;border:1px solid #d8c38a;white-space:nowrap;">${formatearMonedaCOP(precio)}</td>
                                    <td style="padding:2px 4px;text-align:right;border:1px solid #d8c38a;font-weight:700;white-space:nowrap;">${formatearMonedaCOP(subtotal)}</td>
                                </tr>`;
                            }).join('')}
                        </tbody>
                    </table>
                </div>

                <div style="margin-top:auto;padding-top:3px;border-top:1px solid #d8c38a;">
                    <div style="display:flex;justify-content:space-between;align-items:flex-end;gap:8px;">
                        <div style="font-size:13px;color:#5b6670;line-height:1.2;">
                            <span style="font-weight:700;color:#1f5f2a;">Gracias por su compra</span><br>Pollos La Provincia
                        </div>
                        <div style="min-width:170px;max-width:55%;border:1px solid #d8c38a;background:#fffaf0;">
                            <div style="display:flex;justify-content:space-between;align-items:center;padding:4px 8px;gap:8px;">
                                <span style="font-weight:800;color:#1f5f2a;text-transform:uppercase;font-size:13.5px;white-space:nowrap;">Total factura</span>
                                <span style="font-size:19px;font-weight:800;color:#1f5f2a;white-space:nowrap;">${formatearMonedaCOP(totalFactura)}</span>
                            </div>
                        </div>
                    </div>
                </div>
            `;

            // Renderizar y generar PDF (140 x 179 mm)
            const wrapper = document.createElement('div');
            wrapper.style.position = 'fixed';
            wrapper.style.left = '-9999px';
            wrapper.style.top = '0';
            wrapper.style.width = '140mm';
            wrapper.style.height = '179mm';
            wrapper.style.background = '#fff3d7';
            wrapper.style.zIndex = '-1';
            wrapper.appendChild(printContainer);
            document.body.appendChild(wrapper);

            const canvas = await html2canvas(printContainer, { scale: 2, useCORS: true, backgroundColor: '#fff3d7' });
            const imgData = canvas.toDataURL('image/png');

            const jsPDF = window.jspdf.jsPDF || window.jspdf;
            const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [140, 179] });
            pdf.addImage(imgData, 'PNG', 0, 0, 140, 179, undefined, 'FAST');
            pdf.save(`Factura_${factura.id}_${(factura.cliente || 'cliente').replace(/[^a-zA-Z0-9_-]/g,'_')}.pdf`);

            document.body.removeChild(wrapper);
            mostrarExito('Factura descargada en PDF');
        } catch (error) {
            console.error('Error descargando PDF:', error);
            mostrarError('Error al descargar PDF de la factura');
        }
    };
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function formatearMonedaCOP(valor) {
    return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(valor || 0);
}

function escapeHtmlAttr(text) {
    return String(text ?? '').replace(/"/g, '&quot;');
}

function escapeJs(text) {
    return String(text ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function parseJSONB(val) {
    if (Array.isArray(val)) return val;
    if (typeof val === 'string') {
        try { return JSON.parse(val); } catch { return []; }
    }
    return [];
}

function mostrarExito(mensaje) { mostrarNotificacion(mensaje, 'success'); }
function mostrarError(mensaje) { mostrarNotificacion(mensaje, 'error'); }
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

// Exportar funciones globalmente
window.mostrarExito = mostrarExito;
window.mostrarError = mostrarError;
window.mostrarNotificacion = mostrarNotificacion;
window.formatearMonedaCOP = formatearMonedaCOP;
window.escapeHtml = escapeHtml;
window.parseJSONB = parseJSONB;
});
