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
        // Ocultar mdulos restringidos para rol Usuario (mantener navegacin visible)
// Ocultar mdulos restringidos para rol Usuario (mantener navegacin visible)
        document.querySelectorAll('[data-page="usuarios"], [data-page="facturacion"], [data-page="kardex"], [data-page="finanzas"]').forEach(el => {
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
    const selectCliente = document.getElementById('facturaCliente');
    const selectProveedor = document.getElementById('facturaProveedor');
    const inputFecha = document.getElementById('facturaFecha');
    const spanTotal = document.getElementById('facturaTotal');
    const listaClientes = document.getElementById('listaClientes');
    const listaFacturas = document.getElementById('listaFacturas');

    // Selects de item
    const selectItemProducto = document.getElementById('itemProducto');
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
            const { data, error } = await window.supabaseClient
                .from('proveedores')
                .select('proveedor')
                .order('proveedor', { ascending: true });

            if (error) throw error;

            selectProveedor.innerHTML = '<option value="">Seleccione un proveedor</option>';
            (data || []).forEach(p => {
                const opt = document.createElement('option');
                opt.value = p.proveedor;
                opt.textContent = p.proveedor;
                selectProveedor.appendChild(opt);
            });
        } catch (error) {
            console.error('Error cargando proveedores:', error);
            mostrarError('Error al cargar proveedores');
        }
    }

    // ===== PRODUCTOS POR PROVEEDOR Y FECHA =====

    async function cargarInventarioParaFactura() {
        const proveedor = selectProveedor.value;
        const fecha = inputFecha.value;
        
        selectItemProducto.innerHTML = '<option value="">Seleccione un producto</option>';
        spanPesoDisp.textContent = '-';
        spanBultosDisp.textContent = '-';
        inputPesoVender.value = '';
        inputBultosVender.value = '';
        inputPrecio.value = '';
        inventarioDisponible = {};
        inventarioKardexMap = {}; // producto -> { inventario_id, precio_venta }

        if (!proveedor || !fecha) return;

        try {
            const { data, error } = await window.supabaseClient
                .from('inventario')
                .select('id, producto, peso, cantidad, bultos')
                .eq('proveedor', proveedor)
                .eq('fecha', fecha);

            if (error) throw error;

            if (!data || data.length === 0) {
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
        } catch (error) {
            console.error('Error cargando inventario:', error);
            mostrarError('Error al cargar inventario');
        }
    }

    selectProveedor.addEventListener('change', () => {
        cargarInventarioParaFactura();
    });

    inputFecha.addEventListener('change', cargarInventarioParaFactura);

    selectItemProducto.addEventListener('change', () => {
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

        if (!producto) { mostrarError('Seleccione un producto'); return; }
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
            subtotal
        });

        // Descontar en tiempo real del disponible local
        disp.peso -= peso;
        disp.bultos -= bultos;
        spanPesoDisp.textContent = disp.peso.toFixed(2);
        spanBultosDisp.textContent = disp.bultos.toFixed(2);

        limpiarItem();
        renderItems();
    });

    function limpiarItem() {
        selectItemProducto.selectedIndex = 0;
        inputPesoVender.value = '';
        inputBultosVender.value = '';
        inputPrecio.value = '';
        if (spanItemSubtotal) spanItemSubtotal.textContent = '0.00';
        inputPesoVender.max = '';
        inputBultosVender.max = '';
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
                <td style="text-align:center"><button class="btn btn-danger btn-sm" onclick="removerItem(${idx})">×</button></td>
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
    };

    // ===== FACTURAS =====

    async function cargarFacturas() {
        try {
            const { data, error } = await window.supabaseClient
                .from('facturas')
                .select('id, created_at, cliente, producto, precio, cantidad, bultos, fecha, proveedor, total')
                .order('created_at', { ascending: false });

            if (error) throw error;

            if (!data || data.length === 0) {
                listaFacturas.innerHTML = `<p class="text-center" style="color:var(--text-secondary); padding:1rem;">No hay facturas registradas</p>`;
            } else {
                let html = `<table class="table-wrap">
                    <thead><tr><th>Fecha Factura</th><th>Cliente</th><th>Proveedor</th><th style="text-align:right">Total</th><th style="text-align:center">Acciones</th></tr></thead>
                    <tbody>`;
                data.forEach(f => {
                    // created_at es la fecha de emisión de la factura (fecha_factura)
                    const fechaFactura = f.created_at ? new Date(f.created_at).toLocaleDateString('es-CO') : '';
                    html += `<tr>
                        <td>${fechaFactura}</td>
                        <td>${escapeHtml(f.cliente || '-')}</td>
                        <td>${escapeHtml(f.proveedor || '-')}</td>
                        <td style="text-align:right" class="text-mono text-primary">${formatearMonedaCOP(parseFloat(f.total || 0))}</td>
                        <td style="text-align:center">
                            <button class="btn btn-secondary btn-sm" onclick="verFactura('${f.id}')" title="Ver detalles">👝︝ Vista</button>
                            <button class="btn btn-primary btn-sm" onclick="descargarFacturaPDF('${f.id}')" title="Descargar PDF" style="margin-left:0.25rem;">⬇ PDF</button>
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

    window.eliminarFactura = async function (id) {
        if (!confirm('¿Eliminar esta factura?')) return;
        try {
            // Obtener datos de la factura antes de eliminar para devolver el stock
            const { data: factura, error: getError } = await window.supabaseClient
                .from('facturas')
                .select('proveedor, fecha, producto, cantidad, bultos')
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
                await devolverInventario(factura.proveedor, factura.fecha, factura.producto, factura.cantidad, factura.bultos);
            }

            mostrarExito('Factura eliminada y stock devuelto al inventario');
            await cargarFacturas();
        } catch (error) {
            console.error('Error eliminando factura:', error);
            mostrarError('Error al eliminar factura');
        }
    };

    // Abrir modal nueva factura
    btnNuevaFactura.addEventListener('click', () => {
        items = [];
        renderItems();
        formFactura.reset();
        // inputFecha se deja vacio tras reset
        selectCliente.value = '';
        selectProveedor.value = '';
        selectItemProducto.innerHTML = '<option value="">Seleccione un producto</option>';
        spanPesoDisp.textContent = '-';
        spanBultosDisp.textContent = '-';
        inputPesoVender.value = '';
        inputBultosVender.value = '';
        inputPrecio.value = '';
        btnAgregarItem.disabled = true;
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
        const fecha = inputFecha.value;
        const proveedor = selectProveedor.value;

        if (!cliente) { mostrarError('Seleccione un cliente'); return; }
        if (!fecha) { mostrarError('Seleccione una fecha'); return; }
        if (!proveedor) { mostrarError('Seleccione un proveedor'); return; }
        if (items.length === 0) { mostrarError('Agregue al menos un item'); return; }

        // Construir arrays JSONB para guardar
        const productoArr = items.map(it => it.producto);
        const pesoArr = items.map(it => it.peso);
        const bultosArr = items.map(it => it.bultos);
        const precioArr = items.map(it => it.precio);
        const cantidadArr = items.map(it => it.peso); // cantidad = peso vendido
        const total = items.reduce((acc, it) => acc + it.subtotal, 0);

        try {
            // Restar del inventario real en Supabase antes de registrar la factura
            await descontarInventario(proveedor, fecha, items);

            const { error } = await window.registrarFactura({
                cliente, fecha, proveedor,
                producto: productoArr,
                precio: precioArr,
                cantidad: cantidadArr,
                bultos: bultosArr,
                total
            });
            if (error) throw error;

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

            mostrarExito('Factura emitida correctamente');
            cerrarModal();
            items = [];
            await cargarFacturas();
        } catch (error) {
            console.error('Error emitiendo factura:', error);
            mostrarError(error.message || 'Error al emitir factura');
        }
    });

    // Restar peso, cantidad y bultos del inventario de Supabase por producto, proveedor y fecha
    async function descontarInventario(proveedor, fecha, itemsFactura) {
        const { data, error } = await window.supabaseClient
            .from('inventario')
            .select('id, producto, peso, cantidad, bultos')
            .eq('proveedor', proveedor)
            .eq('fecha', fecha);

        if (error) throw error;
        if (!data || data.length === 0) {
            throw new Error('No hay inventario para el proveedor y la fecha seleccionados');
        }

        for (const item of itemsFactura) {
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

    // Devolver stock al inventario al eliminar una factura
    async function devolverInventario(proveedor, fecha, productos, cantidades, bultos) {
        try {
            const { data, error } = await window.supabaseClient
                .from('inventario')
                .select('id, producto, peso, cantidad, bultos')
                .eq('proveedor', proveedor)
                .eq('fecha', fecha);

            if (error) throw error;
            if (!data || data.length === 0) return;

            const prodsArr = Array.isArray(productos) ? productos : [productos];
            const cantArr = Array.isArray(cantidades) ? cantidades : [cantidades];
            const bultosArr = Array.isArray(bultos) ? bultos : [bultos];

            for (let i = 0; i < prodsArr.length; i++) {
                const producto = prodsArr[i];
                const cantidad = parseFloat(cantArr[i] || 0);
                const bultosItem = parseFloat(bultosArr[i] || 0);
                if (!producto || (cantidad <= 0 && bultosItem <= 0)) continue;

                for (const fila of data) {
                    const filaProds = parseJSONB(fila.producto);
                    const idxProd = filaProds.indexOf(producto);
                    if (idxProd === -1) continue;

                    const pesos = parseJSONB(fila.peso);
                    const cantidadesArr = parseJSONB(fila.cantidad);
                    const bultosArrFila = parseJSONB(fila.bultos);

                    const nuevosPesos = [...pesos];
                    const nuevosBultos = [...bultosArrFila];

                    nuevosPesos[idxProd] = parseFloat((parseFloat(pesos[idxProd] || 0) + cantidad).toFixed(2));
                    nuevosBultos[idxProd] = parseFloat((parseFloat(bultosArrFila[idxProd] || 0) + bultosItem).toFixed(2));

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
                    break;
                }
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
                .select('id, created_at, cliente, producto, precio, cantidad, bultos, fecha, proveedor, total')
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
                    </div>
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

    // Descargar factura en PDF
    window.descargarFacturaPDF = async function(id) {
        try {
            const { data: factura, error } = await window.supabaseClient
                .from('facturas')
                .select('id, created_at, cliente, producto, precio, cantidad, bultos, fecha, proveedor, total')
                .eq('id', id)
                .single();

            if (error) throw error;
            if (!factura) { mostrarError('Factura no encontrada'); return; }

            const productos = parseJSONB(factura.producto);
            const precios = parseJSONB(factura.precio);
            const cantidades = parseJSONB(factura.cantidad);
            const bultosArr = parseJSONB(factura.bultos);

            const fechaFactura = factura.created_at
                ? new Date(factura.created_at).toLocaleString('es-CO', {
                    year: 'numeric', month: 'long', day: 'numeric',
                    hour: '2-digit', minute: '2-digit'
                })
                : 'N/A';

            // Generar HTML del ticket/factura
            const printContainer = document.createElement('div');
            printContainer.style.fontFamily = 'Segoe UI, system-ui, sans-serif';
            printContainer.style.fontSize = '11px';
            printContainer.style.color = '#1a1a1a';
            printContainer.style.padding = '16px';
            printContainer.style.width = '210mm';
            printContainer.style.background = '#fff';
            printContainer.style.border = '1px solid #ddd';

            printContainer.innerHTML = `
                <div style="text-align:center;margin-bottom:12px;border-bottom:3px solid #2c3e50;padding-bottom:12px;">
                    <div style="font-size:20px;font-weight:800;letter-spacing:2px;">🐔 POLLERO</div>
                    <div style="font-size:9px;color:#666;text-transform:uppercase;letter-spacing:1px;">Sistema de Inventario y Producción</div>
                    <div style="font-size:9px;color:#666;">FACTURA DE VENTA</div>
                </div>

                <div style="display:flex;justify-content:space-between;margin:14px 0 10px 0;font-size:10px;">
                    <div>
                        <div style="font-weight:700;">Fecha:</div>
                        <div>${fechaFactura}</div>
                    </div>
                    <div>
                        <div style="font-weight:700;">Factura #:</div>
                        <div>${factura.id}</div>
                    </div>
                    <div>
                        <div style="font-weight:700;">Cliente:</div>
                        <div>${escapeHtml(factura.cliente || '-')}</div>
                    </div>
                    <div>
                        <div style="font-weight:700;">Proveedor:</div>
                        <div>${escapeHtml(factura.proveedor || '-')}</div>
                    </div>
                </div>

                <table style="width:100%;border-collapse:collapse;margin-top:8px;font-size:10px;">
                    <thead>
                        <tr style="background:#f4f6f8;">
                            <th style="padding:6px 4px;text-align:left;border:1px solid #ccc;font-size:9px;color:#555;">Producto</th>
                            <th style="padding:6px 4px;text-align:center;border:1px solid #ccc;font-size:9px;color:#555;">Peso (KG)</th>
                            <th style="padding:6px 4px;text-align:center;border:1px solid #ccc;font-size:9px;color:#555;">Bultos</th>
                            <th style="padding:6px 4px;text-align:right;border:1px solid #ccc;font-size:9px;color:#555;">Precio/KG</th>
                            <th style="padding:6px 4px;text-align:right;border:1px solid #ccc;font-size:9px;color:#555;">Subtotal</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${productos.map((p, i) => {
                            const peso = parseFloat(cantidades[i] || 0);
                            const bulto = parseFloat(bultosArr[i] || 0);
                            const precio = parseFloat(precios[i] || 0);
                            const subtotal = peso * precio;
                            return `<tr>
                                <td style="padding:5px 4px;border:1px solid #ccc;font-size:9px;">${escapeHtml(p)}</td>
                                <td style="padding:5px 4px;text-align:center;border:1px solid #ccc;font-size:9px;">${peso.toFixed(2)}</td>
                                <td style="padding:5px 4px;text-align:center;border:1px solid #ccc;font-size:9px;">${bulto.toFixed(2)}</td>
                                <td style="padding:5px 4px;text-align:right;border:1px solid #ccc;font-size:9px;">${formatearMonedaCOP(precio)}</td>
                                <td style="padding:5px 4px;text-align:right;border:1px solid #ccc;font-size:9px;font-weight:700;">${formatearMonedaCOP(subtotal)}</td>
                            </tr>`;
                        }).join('')}
                    </tbody>
                </table>

                <div style="margin-top:14px;display:flex;justify-content:flex-end;">
                    <div style="text-align:right;">
                        <div style="font-size:9px;color:#666;text-transform:uppercase;">Total factura</div>
                        <div style="font-size:16px;font-weight:800;color:#2c3e50;">${formatearMonedaCOP(parseFloat(factura.total || 0))}</div>
                    </div>
                </div>

                <div style="margin-top:20px;border-top:1px solid #ccc;padding-top:8px;font-size:8px;color:#888;text-align:center;">
                    Gracias por su compra - Sistema Pollero
                </div>
            `;

            document.body.appendChild(printContainer);

            const jsPDF = window.jspdf.jsPDF || window.jspdf;
            const canvas = await html2canvas(printContainer, { scale: 2, logging: false, useCORS: true });
            const imgData = canvas.toDataURL('image/png');
            const imgWidth = canvas.width;
            const imgHeight = canvas.height;
            const pdf = new jsPDF({
                orientation: 'p',
                unit: 'mm',
                format: 'a4'
            });
            const pdfWidth = pdf.internal.pageSize.getWidth();
            const pdfHeight = (imgHeight * pdfWidth) / imgWidth;
            pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
            pdf.save(`Factura_${factura.id}.pdf`);

            document.body.removeChild(printContainer);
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