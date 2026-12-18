// Dashboard functionality for Pollero app
document.addEventListener('DOMContentLoaded', async () => {
    // Verificar sesión y permisos
    const usuario = await window.protegerPagina('dashboard');
    if (!usuario) return;

    // Mostrar nombre del usuario
    document.getElementById('userName').textContent = usuario.nombre;
    document.getElementById('welcomeMessage').textContent = `Bienvenido, ${usuario.nombre}`;

    // Ocultar módulos restringidos si no es Administrador
    const esAdmin = usuario && String(usuario.rol).trim().toLowerCase() === 'administrador';
    if (!esAdmin) {
        document.querySelectorAll('[data-page="usuarios"], [data-page="facturacion"], [data-page="kardex"], [data-page="finanzas"], [data-page="dashboard"]').forEach(el => {
            el.style.display = 'none';
        });
    }

    // Manejar cierre de sesión
    document.getElementById('logoutBtn').addEventListener('click', async () => {
        await window.supabaseClient.auth.signOut();
        window.limpiarCacheUsuario ? window.limpiarCacheUsuario() : null;
        window.location.href = 'index.html';
    });

    // Marcar item activo en navegación inferior
    document.querySelectorAll('.nav-item').forEach(item => {
        if (item.dataset.page === 'dashboard') {
            item.classList.add('active');
        } else {
            item.classList.remove('active');
        }
    });

    // ========== FILTROS GLOBALES ==========
    const filtrosGlobales = document.getElementById('filtrosGlobales');
    const filtroFechaDesde = document.getElementById('filtroFechaDesde');
    const filtroFechaHasta = document.getElementById('filtroFechaHasta');
    const filtroProveedorGlobal = document.getElementById('filtroProveedorGlobal');
    const btnAplicarFiltros = document.getElementById('btnAplicarFiltros');
    const btnLimpiarFiltros = document.getElementById('btnLimpiarFiltros');

    // Estado de filtros
    let filtros = {
        fechaDesde: '',
        fechaHasta: '',
        proveedor: ''
    };

    // Cargar proveedores para el filtro global
    async function cargarProveedoresFiltro() {
        try {
            const { data, error } = await window.supabaseClient
                .from('proveedores')
                .select('proveedor')
                .order('proveedor', { ascending: true });
            if (error) throw error;
            filtroProveedorGlobal.innerHTML = '<option value="">Seleccionar proveedor</option>';
            (data || []).forEach(p => {
                if (!p.proveedor) return;
                const opt = document.createElement('option');
                opt.value = p.proveedor;
                opt.textContent = p.proveedor;
                filtroProveedorGlobal.appendChild(opt);
            });
        } catch (error) {
            console.error('Error cargando proveedores filtro:', error);
        }
    }

    // Mostrar/ocultar filtros y cargar datos iniciales
    filtrosGlobales.style.display = '';
    cargarProveedoresFiltro();

    btnAplicarFiltros.addEventListener('click', () => {
        filtros.fechaDesde = filtroFechaDesde.value || '';
        filtros.fechaHasta = filtroFechaHasta.value || '';
        filtros.proveedor = filtroProveedorGlobal.value || '';
        cargarTodosLosInformes();
    });

    btnLimpiarFiltros.addEventListener('click', () => {
        filtroFechaDesde.value = '';
        filtroFechaHasta.value = '';
        filtroProveedorGlobal.value = '';
        filtros.fechaDesde = '';
        filtros.fechaHasta = '';
        filtros.proveedor = '';
    });

    // Pestañas
    const tabBtns = document.querySelectorAll('.tab-btn');
    const tabPanels = document.querySelectorAll('.tab-panel');

    tabBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            const tab = btn.dataset.tab;
            tabBtns.forEach(b => b.classList.remove('active'));
            tabPanels.forEach(p => p.classList.remove('active'));
            btn.classList.add('active');
            document.getElementById(tab).classList.add('active');
        });
    });

    // ========== UTILIDADES ==========
    function parseJSONB(val) {
        if (Array.isArray(val)) return val;
        if (typeof val === 'string') {
            try { return JSON.parse(val); } catch { return []; }
        }
        return [];
    }

    function parseNumero(s) {
        const str = String(s ?? '').replace(/[^0-9,.-]/g, '').replace(',', '.');
        return parseFloat(str) || 0;
    }

    function formatearMoneda(valor) {
        return new Intl.NumberFormat('es-CO', {
            style: 'currency', currency: 'COP', minimumFractionDigits: 0
        }).format(valor || 0);
    }

    function formatearFecha(fechaStr) {
        if (!fechaStr) return '';
        const fecha = new Date(fechaStr + 'T00:00:00');
        return fecha.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
    }

    function normalizarArray(val) {
        if (Array.isArray(val)) return val;
        if (val === null || val === undefined || val === '') return [];
        if (typeof val === 'string') {
            try { const p = JSON.parse(val); return Array.isArray(p) ? p : [p]; } catch { return [val]; }
        }
        return [val];
    }

    function fechaDentroRango(fechaStr) {
        if (!filtros.fechaDesde && !filtros.fechaHasta) return true;
        const fechas = normalizarArray(fechaStr);
        if (fechas.length === 0) return false;
        const desde = filtros.fechaDesde ? new Date(filtros.fechaDesde + 'T00:00:00').getTime() : -Infinity;
        const hasta = filtros.fechaHasta ? new Date(filtros.fechaHasta + 'T00:00:00').getTime() : Infinity;
        return fechas.some(fs => {
            if (!fs) return false;
            const f = new Date(String(fs) + 'T00:00:00').getTime();
            return !isNaN(f) && f >= desde && f <= hasta;
        });
    }

    function coincideProveedor(prov) {
        if (!filtros.proveedor) return true;
        const proveedores = normalizarArray(prov);
        return proveedores.includes(filtros.proveedor);
    }

    function itemCoincideFiltro(fechaItem, proveedorItem) {
        const f = fechaItem ?? '';
        const p = proveedorItem ?? '';
        const fechaOk = (!filtros.fechaDesde && !filtros.fechaHasta) ? true : (() => {
            if (!f) return false;
            const t = new Date(String(f) + 'T00:00:00').getTime();
            const desde = filtros.fechaDesde ? new Date(filtros.fechaDesde + 'T00:00:00').getTime() : -Infinity;
            const hasta = filtros.fechaHasta ? new Date(filtros.fechaHasta + 'T00:00:00').getTime() : Infinity;
            return !isNaN(t) && t >= desde && t <= hasta;
        })();
        const provOk = !filtros.proveedor ? true : (p === filtros.proveedor);
        return fechaOk && provOk;
    }

    function fechaMostrar(fechaVal) {
        const fechas = normalizarArray(fechaVal).filter(Boolean);
        if (filtros.fechaDesde) {
            const match = fechas.find(f => itemCoincideFiltro(f, filtros.proveedor || null) || (String(f) >= filtros.fechaDesde && (!filtros.fechaHasta || String(f) <= filtros.fechaHasta)));
            if (match) return match;
        }
        return fechas[0] || '';
    }

    // ========== CARGA DE TODOS LOS INFORMES ==========
    async function cargarTodosLosInformes() {
        if (!filtros.fechaDesde) return;
        await cargarInformeVentasClientes();
        await cargarInformeGastosFechas();
        await cargarInformeVentasProductos();
        await cargarInformeComprasProveedor();
        await cargarInformeGanancias();
    }

    // ========== 1. VENTAS POR CLIENTES ==========
    async function cargarInformeVentasClientes() {
        const tbody = document.getElementById('tbodyVentasClientes');
        const tfoot = document.getElementById('tfootVentasClientes');
        const vacio = document.getElementById('vacíoVentasClientes');
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:2rem;">Cargando...</td></tr>';
        vacio.style.display = 'none';

        try {
            const { data, error } = await window.supabaseClient
                .from('facturas')
                .select('cliente, producto, cantidad, precio, total, fecha, proveedor')
                .order('created_at', { ascending: false });
            if (error) throw error;

            const facturas = (data || []).filter(f => fechaDentroRango(f.fecha) && coincideProveedor(f.proveedor));
            if (!facturas || facturas.length === 0) {
                tbody.innerHTML = '';
                vacio.style.display = 'block';
                tfoot.innerHTML = '';
                return;
            }

            // Agrupar por fecha + cliente (solo ítems que coinciden con filtro)
            const porClave = {};
            facturas.forEach(f => {
                const fechasArr = normalizarArray(f.fecha);
                const proveedoresArr = normalizarArray(f.proveedor);
                const cantidades = parseJSONB(f.cantidad);
                const precios = parseJSONB(f.precio);
                const cliente = f.cliente || 'Sin cliente';
                let kg = 0;
                let total = 0;
                let conto = false;
                const len = Math.max(fechasArr.length, proveedoresArr.length, cantidades.length, precios.length, 1);
                for (let i = 0; i < len; i++) {
                    const fItem = fechasArr[i] ?? fechasArr[0] ?? '';
                    const pItem = proveedoresArr[i] ?? proveedoresArr[0] ?? '';
                    if (!itemCoincideFiltro(fItem, pItem)) continue;
                    conto = true;
                    const cant = parseFloat(cantidades[i]?.valor ?? cantidades[i] ?? 0) || 0;
                    const precio = parseFloat(precios[i]?.valor ?? precios[i] ?? 0) || 0;
                    kg += cant;
                    total += cant * precio;
                }
                if (!conto) return;
                const fecha = fechaMostrar(f.fecha) || filtros.fechaDesde || '';
                const clave = `${fecha}__${cliente}`;
                if (!porClave[clave]) {
                    porClave[clave] = { fecha, cliente, facturas: 0, kg: 0, total: 0 };
                }
                porClave[clave].facturas++;
                porClave[clave].kg += kg;
                porClave[clave].total += total;
            });

            tbody.innerHTML = '';
            let totalFacturas = 0, totalKg = 0, totalVenta = 0;
            Object.values(porClave).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || b.total - a.total).forEach(d => {
                totalFacturas += d.facturas;
                totalKg += d.kg;
                totalVenta += d.total;
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${formatearFecha(d.fecha)}</td>
                    <td>${escapeHtml(d.cliente)}</td>
                    <td class="text-center">${d.facturas}</td>
                    <td class="text-center">${d.kg.toFixed(2)}</td>
                    <td class="text-right">${formatearMoneda(d.total)}</td>
                `;
                tbody.appendChild(tr);
            });

            tfoot.innerHTML = `
                <tr>
                    <td colspan="2"><strong>Total</strong></td>
                    <td class="text-center"><strong>${totalFacturas}</strong></td>
                    <td class="text-center"><strong>${totalKg.toFixed(2)}</strong></td>
                    <td class="text-right"><strong>${formatearMoneda(totalVenta)}</strong></td>
                </tr>
            `;
            vacio.style.display = 'none';
        } catch (error) {
            console.error('Error ventas por clientes:', error);
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:2rem;color:var(--danger);">Error: ${error.message}</td></tr>`;
            vacio.style.display = 'none';
        }
    }

    // ========== 2. GASTOS POR FECHAS ==========
    async function cargarInformeGastosFechas() {
        const tbody = document.getElementById('tbodyGastosFechas');
        const tfoot = document.getElementById('tfootGastosFechas');
        const vacio = document.getElementById('vacíoGastosFechas');
        tbody.innerHTML = '<tr><td colspan="11" style="text-align:center;padding:2rem;">Cargando...</td></tr>';
        vacio.style.display = 'none';

        try {
            let query = window.supabaseClient
                .from('finanzas')
                .select('fecha, proveedor, categoria, valor_egresos')
                .order('fecha', { ascending: false });

            const { data, error } = await query;
            if (error) throw error;

            const gastos = (data || []).filter(g => fechaDentroRango(g.fecha) && coincideProveedor(g.proveedor));

            if (!gastos || gastos.length === 0) {
                tbody.innerHTML = '';
                vacio.style.display = 'block';
                tfoot.innerHTML = '';
                return;
            }

            const categorias = ['marinado', 'nomina', 'arriendo', 'carro', 'gasolina', 'salmuera', 'sacos', 'compra_pollo'];

            tbody.innerHTML = '';
            let totales = { marinado: 0, nomina: 0, arriendo: 0, carro: 0, gasolina: 0, salmuera: 0, sacos: 0, compra_pollo: 0, total: 0 };

            gastos.forEach(g => {
                const catData = JSON.parse(g.categoria || '{}');
                const egresos = parseFloat(g.valor_egresos) || 0;
                const fila = [
                    formatearFecha(g.fecha),
                    escapeHtml(g.proveedor || '-'),
                    parseFloat(catData.marinado) || 0,
                    parseFloat(catData.nomina) || 0,
                    parseFloat(catData.arriendo) || 0,
                    parseFloat(catData.carro) || 0,
                    parseFloat(catData.gasolina) || 0,
                    parseFloat(catData.salmuera) || 0,
                    parseFloat(catData.sacos) || 0,
                    parseFloat(catData.compra_pollo) || 0,
                    egresos
                ];
                categorias.forEach((c, i) => { totales[c] += fila[i + 2]; });
                totales.total += egresos;

                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${fila[0]}</td>
                    <td>${fila[1]}</td>
                    <td class="text-right">${fila[2].toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                    <td class="text-right">${fila[3].toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                    <td class="text-right">${fila[4].toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                    <td class="text-right">${fila[5].toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                    <td class="text-right">${fila[6].toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                    <td class="text-right">${fila[7].toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                    <td class="text-right">${fila[8].toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                    <td class="text-right">${fila[9].toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                    <td class="text-right">${fila[10].toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                `;
                tbody.appendChild(tr);
            });

            tfoot.innerHTML = `
                <tr>
                    <td><strong>Total</strong></td><td></td>
                    <td class="text-right"><strong>${totales.marinado.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</strong></td>
                    <td class="text-right"><strong>${totales.nomina.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</strong></td>
                    <td class="text-right"><strong>${totales.arriendo.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</strong></td>
                    <td class="text-right"><strong>${totales.carro.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</strong></td>
                    <td class="text-right"><strong>${totales.gasolina.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</strong></td>
                    <td class="text-right"><strong>${totales.salmuera.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</strong></td>
                    <td class="text-right"><strong>${totales.sacos.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</strong></td>
                    <td class="text-right"><strong>${totales.compra_pollo.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</strong></td>
                    <td class="text-right"><strong>${totales.total.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</strong></td>
                </tr>
            `;
            vacio.style.display = 'none';
        } catch (error) {
            console.error('Error gastos por fechas:', error);
            tbody.innerHTML = `<tr><td colspan="12" style="text-align:center;padding:2rem;color:var(--danger);">Error: ${error.message}</td></tr>`;
            vacio.style.display = 'none';
        }
    }

    // ========== 3. VENTAS POR PRODUCTOS ==========
    async function cargarInformeVentasProductos() {
        const tbody = document.getElementById('tbodyVentasProductos');
        const tfoot = document.getElementById('tfootVentasProductos');
        const vacio = document.getElementById('vacíoVentasProductos');
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:2rem;">Cargando...</td></tr>';
        vacio.style.display = 'none';

        try {
            const { data, error } = await window.supabaseClient
                .from('facturas')
                .select('producto, precio, cantidad, bultos, total, fecha, proveedor')
                .order('created_at', { ascending: false });
            if (error) throw error;

            const facturas = (data || []).filter(f => fechaDentroRango(f.fecha) && coincideProveedor(f.proveedor));
            if (!facturas || facturas.length === 0) {
                tbody.innerHTML = '';
                vacio.style.display = 'block';
                tfoot.innerHTML = '';
                return;
            }

            // Agrupar por fecha + producto (solo ítems que coinciden con filtro)
            const porClave = {};
            facturas.forEach(f => {
                const fechasArr = normalizarArray(f.fecha);
                const proveedoresArr = normalizarArray(f.proveedor);
                const productos = parseJSONB(f.producto);
                const precios = parseJSONB(f.precio);
                const cantidades = parseJSONB(f.cantidad);
                const bultos = parseJSONB(f.bultos);

                productos.forEach((prod, idx) => {
                    const fItem = fechasArr[idx] ?? fechasArr[0] ?? '';
                    const pItem = proveedoresArr[idx] ?? proveedoresArr[0] ?? '';
                    if (!itemCoincideFiltro(fItem, pItem)) return;

                    const fecha = filtros.fechaDesde ? (fItem || fechaMostrar(f.fecha) || filtros.fechaDesde) : (fItem || fechaMostrar(f.fecha) || '');
                    const kg = parseFloat(cantidades[idx]?.valor ?? cantidades[idx] ?? 0) || 0;
                    const cant = parseFloat(cantidades[idx]?.valor ?? cantidades[idx] ?? 0) || 0;
                    const bult = parseFloat(bultos[idx]?.valor ?? bultos[idx] ?? 0) || 0;
                    const precio = parseFloat(precios[idx]?.valor ?? precios[idx] ?? 0) || 0;
                    const subtotal = precio * cant;
                    const clave = `${fecha}__${prod}`;

                    if (!porClave[clave]) {
                        porClave[clave] = { fecha, producto: prod, kg: 0, cantidad: 0, bultos: 0, total: 0 };
                    }
                    porClave[clave].kg += kg;
                    porClave[clave].cantidad += cant;
                    porClave[clave].bultos += bult;
                    porClave[clave].total += subtotal;
                });
            });

            tbody.innerHTML = '';
            let totalKg = 0, totalCant = 0, totalBultos = 0, totalVenta = 0;
            Object.values(porClave).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || b.total - a.total).forEach(d => {
                totalKg += d.kg;
                totalCant += d.cantidad;
                totalBultos += d.bultos;
                totalVenta += d.total;
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${formatearFecha(d.fecha)}</td>
                    <td>${escapeHtml(d.producto)}</td>
                    <td class="text-center">${d.kg.toFixed(2)}</td>
                    <td class="text-center">${d.cantidad.toFixed(2)}</td>
                    <td class="text-center">${d.bultos.toFixed(2)}</td>
                    <td class="text-right">${formatearMoneda(d.total)}</td>
                `;
                tbody.appendChild(tr);
            });

            tfoot.innerHTML = `
                <tr>
                    <td colspan="2"><strong>Total</strong></td>
                    <td class="text-center"><strong>${totalKg.toFixed(2)}</strong></td>
                    <td class="text-center"><strong>${totalCant.toFixed(2)}</strong></td>
                    <td class="text-center"><strong>${totalBultos.toFixed(2)}</strong></td>
                    <td class="text-right"><strong>${formatearMoneda(totalVenta)}</strong></td>
                </tr>
            `;
            vacio.style.display = 'none';
        } catch (error) {
            console.error('Error ventas por productos:', error);
            tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;padding:2rem;color:var(--danger);">Error: ${error.message}</td></tr>`;
            vacio.style.display = 'none';
        }
    }

    // ========== 4. COMPRAS POR PROVEEDOR ==========
    async function cargarInformeComprasProveedor() {
        const tbody = document.getElementById('tbodyComprasProveedor');
        const tfoot = document.getElementById('tfootComprasProveedor');
        const vacio = document.getElementById('vacíoComprasProveedor');
        tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:2rem;">Cargando...</td></tr>';
        vacio.style.display = 'none';

        try {
            // Entradas de producción (pollo: peso total, precio/kg, total compra)
            const { data, error } = await window.supabaseClient
                .from('produccion')
                .select('producto, peso, bultos, fecha_produccion, proveedor, pollos')
                .eq('tipo', 'entrada')
                .order('fecha_produccion', { ascending: false });
            if (error) throw error;

            const entradas = (data || []).filter(e => fechaDentroRango(e.fecha_produccion) && coincideProveedor(e.proveedor));

            // Gastos de sacos desde finanzas (por proveedor/fecha, mismo rango de consulta)
            let gastosQuery = window.supabaseClient.from('finanzas').select('fecha, proveedor, categoria');
            if (filtros.fechaDesde) gastosQuery = gastosQuery.gte('fecha', filtros.fechaDesde);
            if (filtros.fechaHasta) gastosQuery = gastosQuery.lte('fecha', filtros.fechaHasta);
            if (filtros.proveedor) gastosQuery = gastosQuery.eq('proveedor', filtros.proveedor);
            const { data: gastosData, error: gastosError } = await gastosQuery;
            if (gastosError) throw gastosError;
            const gastosFiltrados = (gastosData || []).filter(g => fechaDentroRango(g.fecha) && coincideProveedor(g.proveedor));

            if ((!entradas || entradas.length === 0) && gastosFiltrados.length === 0) {
                tbody.innerHTML = '';
                vacio.style.display = 'block';
                tfoot.innerHTML = '';
                return;
            }

            // Agrupar por fecha + proveedor (fecha de entrada/produccion)
            const porClave = {};
            entradas.forEach(e => {
                const fecha = e.fecha_produccion || '';
                const proveedor = e.proveedor || 'Sin proveedor';
                const clave = `${fecha}__${proveedor}`;
                let pollos = e.pollos || {};
                if (typeof pollos === 'string') { try { pollos = JSON.parse(pollos); } catch { pollos = {}; } }
                const kgPollo = parseFloat(pollos.pesoTotal ?? 0) || 0;
                const totalCompra = parseFloat(pollos.total ?? 0) || 0;

                if (!porClave[clave]) {
                    porClave[clave] = { fecha, proveedor, entradas: 0, kg: 0, totalCompra: 0, sacos: 0 };
                }
                porClave[clave].entradas++;
                porClave[clave].kg += kgPollo;
                porClave[clave].totalCompra += totalCompra;
            });

            gastosFiltrados.forEach(g => {
                const fecha = g.fecha || '';
                const proveedor = g.proveedor || 'Sin proveedor';
                const clave = `${fecha}__${proveedor}`;
                const catData = JSON.parse(g.categoria || '{}');
                const sacosVal = parseFloat(catData.sacos) || 0;
                if (!porClave[clave]) {
                    porClave[clave] = { fecha, proveedor, entradas: 0, kg: 0, totalCompra: 0, sacos: 0 };
                }
                porClave[clave].sacos += sacosVal;
            });

            tbody.innerHTML = '';
            let totalEntradas = 0, totalKg = 0, totalCompraAll = 0, totalSacos = 0, totalGeneral = 0;
            Object.values(porClave).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || (b.totalCompra + b.sacos) - (a.totalCompra + a.sacos)).forEach(d => {
                const precioKgProm = d.kg > 0 ? (d.totalCompra / d.kg) : 0;
                const totalRow = d.totalCompra + d.sacos;
                totalEntradas += d.entradas;
                totalKg += d.kg;
                totalCompraAll += d.totalCompra;
                totalSacos += d.sacos;
                totalGeneral += totalRow;
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${formatearFecha(d.fecha)}</td>
                    <td>${escapeHtml(d.proveedor)}</td>
                    <td class="text-center">${d.entradas}</td>
                    <td class="text-center">${d.kg.toFixed(2)}</td>
                    <td class="text-right">${formatearMoneda(precioKgProm)}</td>
                    <td class="text-right">${formatearMoneda(d.totalCompra)}</td>
                    <td class="text-right">${formatearMoneda(d.sacos)}</td>
                    <td class="text-right">${formatearMoneda(totalRow)}</td>
                `;
                tbody.appendChild(tr);
            });

            const precioKgPromTotal = totalKg > 0 ? (totalCompraAll / totalKg) : 0;
            tfoot.innerHTML = `
                <tr>
                    <td colspan="2"><strong>Total</strong></td>
                    <td class="text-center"><strong>${totalEntradas}</strong></td>
                    <td class="text-center"><strong>${totalKg.toFixed(2)}</strong></td>
                    <td class="text-right"><strong>${formatearMoneda(precioKgPromTotal)}</strong></td>
                    <td class="text-right"><strong>${formatearMoneda(totalCompraAll)}</strong></td>
                    <td class="text-right"><strong>${formatearMoneda(totalSacos)}</strong></td>
                    <td class="text-right"><strong>${formatearMoneda(totalGeneral)}</strong></td>
                </tr>
            `;
            vacio.style.display = 'none';
        } catch (error) {
            console.error('Error compras por proveedor:', error);
            tbody.innerHTML = `<tr><td colspan="8" style="text-align:center;padding:2rem;color:var(--danger);">Error: ${error.message}</td></tr>`;
            vacio.style.display = 'none';
        }
    }

    // ========== 5. GANANCIAS (INGRESOS - EGRESOS) ==========
    async function cargarInformeGanancias() {
        const tbody = document.getElementById('tbodyGanancias');
        const tfoot = document.getElementById('tfootGanancias');
        const vacio = document.getElementById('vacioGanancias');
        if (!tbody) return;
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:2rem;">Cargando...</td></tr>';
        vacio.style.display = 'none';

        try {
            // Ingresos: facturas (sumar solo ítems que coinciden fecha+proveedor)
            const { data: facturas, error: errFac } = await window.supabaseClient
                .from('facturas')
                .select('fecha, proveedor, precio, cantidad, total, created_at')
                .order('created_at', { ascending: false });
            if (errFac) throw errFac;

            // Egresos: finanzas (filtrar proveedor en cliente)
            let finQuery = window.supabaseClient.from('finanzas').select('fecha, proveedor, valor_egresos');
            if (filtros.fechaDesde) finQuery = finQuery.gte('fecha', filtros.fechaDesde);
            if (filtros.fechaHasta) finQuery = finQuery.lte('fecha', filtros.fechaHasta);
            const { data: gastos, error: errGas } = await finQuery;
            if (errGas) throw errGas;

            const porClave = {}; // fecha__proveedor -> {fecha, proveedor, ingresos, egresos}

            (facturas || []).filter(f => fechaDentroRango(f.fecha) && coincideProveedor(f.proveedor)).forEach(f => {
                const fechasArr = normalizarArray(f.fecha);
                const proveedoresArr = normalizarArray(f.proveedor);
                const precios = parseJSONB(f.precio);
                const cantidades = parseJSONB(f.cantidad);
                const len = Math.max(fechasArr.length, proveedoresArr.length, precios.length, cantidades.length, 1);
                for (let i = 0; i < len; i++) {
                    const fItem = fechasArr[i] ?? fechasArr[0] ?? '';
                    const pItem = proveedoresArr[i] ?? proveedoresArr[0] ?? 'Sin proveedor';
                    if (!itemCoincideFiltro(fItem, pItem)) continue;
                    const fecha = filtros.fechaDesde ? (fItem || fechaMostrar(f.fecha) || filtros.fechaDesde) : (fItem || fechaMostrar(f.fecha) || '');
                    const clave = `${fecha}__${pItem || 'Sin proveedor'}`;
                    if (!porClave[clave]) porClave[clave] = { fecha, proveedor: pItem || 'Sin proveedor', ingresos: 0, egresos: 0 };
                    const precioKg = parseFloat(precios[i]?.valor ?? precios[i] ?? 0) || 0;
                    const cant = parseFloat(cantidades[i]?.valor ?? cantidades[i] ?? 0) || 0;
                    porClave[clave].ingresos += (precioKg * cant);
                }
            });

            (gastos || []).filter(g => fechaDentroRango(g.fecha) && (!filtros.proveedor || coincideProveedor(g.proveedor))).forEach(g => {
                const fecha = g.fecha || '';
                const proveedor = g.proveedor || 'Sin proveedor';
                const clave = `${fecha}__${proveedor}`;
                if (!porClave[clave]) porClave[clave] = { fecha, proveedor, ingresos: 0, egresos: 0 };
                porClave[clave].egresos += parseFloat(g.valor_egresos) || 0;
            });

            const filas = Object.values(porClave).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || a.proveedor.localeCompare(b.proveedor));
            tbody.innerHTML = '';

            if (filas.length === 0) {
                vacio.style.display = 'block';
                tfoot.innerHTML = '';
                return;
            }

            let tIng = 0, tEgr = 0, tGan = 0;
            filas.forEach(d => {
                const ganancia = d.ingresos - d.egresos;
                tIng += d.ingresos; tEgr += d.egresos; tGan += ganancia;
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${formatearFecha(d.fecha)}</td>
                    <td>${escapeHtml(d.proveedor)}</td>
                    <td class="text-right">${formatearMoneda(d.ingresos)}</td>
                    <td class="text-right">${formatearMoneda(d.egresos)}</td>
                    <td class="text-right" style="font-weight:700;color:${ganancia >= 0 ? 'var(--success)' : 'var(--danger)'};">${formatearMoneda(ganancia)}</td>
                `;
                tbody.appendChild(tr);
            });

            tfoot.innerHTML = `
                <tr>
                    <td colspan="2"><strong>Total</strong></td>
                    <td class="text-right"><strong>${formatearMoneda(tIng)}</strong></td>
                    <td class="text-right"><strong>${formatearMoneda(tEgr)}</strong></td>
                    <td class="text-right" style="font-weight:700;color:${tGan >= 0 ? 'var(--success)' : 'var(--danger)'};"><strong>${formatearMoneda(tGan)}</strong></td>
                </tr>
            `;
            vacio.style.display = 'none';
        } catch (error) {
            console.error('Error ganancias:', error);
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center;padding:2rem;color:var(--danger);">Error: ${error.message}</td></tr>`;
            vacio.style.display = 'none';
        }
    }

    // ========== DESCARGAR REPORTE (Excel formato tabla) ==========
    window.descargarReporte = function(tabId) {
        const map = {
            informeVentasClientes: { wrap: 'tbodyVentasClientes', titulo: 'Ventas por Clientes', nombre: 'ventas_por_clientes', tableWrapId: 'wrapVentasClientes' },
            informeGastosFechas: { wrap: 'tbodyGastosFechas', titulo: 'Gastos por Fechas', nombre: 'gastos_por_fechas', tableWrapId: 'wrapGastosFechas' },
            informeVentasProductos: { wrap: 'tbodyVentasProductos', titulo: 'Ventas por Productos', nombre: 'ventas_por_productos', tableWrapId: 'wrapVentasProductos' },
            informeComprasProveedor: { wrap: 'tbodyComprasProveedor', titulo: 'Compras por Proveedor', nombre: 'compras_por_proveedor', tableWrapId: 'wrapComprasProveedor' },
            informeGanancias: { wrap: 'tbodyGanancias', titulo: 'Ganancias', nombre: 'ganancias', tableWrapId: 'wrapGanancias' }
        };
        const cfg = map[tabId];
        if (!cfg) return;

        const tbody = document.getElementById(cfg.wrap);
        if (!tbody || !tbody.querySelector('tr')) {
            mostrarError('No hay datos para descargar');
            return;
        }

        // Clonar la tabla visible (incluye thead y tfoot) como tabla real
        const wrapper = document.getElementById(cfg.tableWrapId) || tbody.closest('.data-table-wrapper');
        const table = wrapper ? wrapper.querySelector('table') : tbody.closest('table');
        if (!table) { mostrarError('No hay datos para descargar'); return; }

        const clone = table.cloneNode(true);
        // Quitar filas vacías/mensajes de carga del tbody clonado
        const cloneBody = clone.querySelector('tbody');
        if (cloneBody) {
            const rows = Array.from(cloneBody.querySelectorAll('tr')).filter(tr => {
                const tds = tr.querySelectorAll('td');
                return tds.length > 1;
            });
            cloneBody.innerHTML = '';
            rows.forEach(r => cloneBody.appendChild(r));
            if (rows.length === 0) { mostrarError('No hay datos para descargar'); return; }
        }

        clone.setAttribute('border', '1');
        clone.setAttribute('cellspacing', '0');
        clone.setAttribute('cellpadding', '6');
        clone.style.borderCollapse = 'collapse';
        clone.style.width = '100%';
        clone.querySelectorAll('th').forEach(th => {
            th.style.backgroundColor = '#D9E2F3';
            th.style.fontWeight = 'bold';
            th.style.border = '1px solid #999';
        });
        clone.querySelectorAll('td').forEach(td => {
            td.style.border = '1px solid #999';
        });
        clone.querySelectorAll('tfoot td, tfoot th').forEach(td => {
            td.style.fontWeight = 'bold';
            td.style.backgroundColor = '#F2F2F2';
        });

        const contenido = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="UTF-8">
<!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>${cfg.titulo}</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
</head>
<body>
<h3 style="font-family:Arial,sans-serif;">${cfg.titulo}</h3>
${clone.outerHTML}
</body>
</html>`;

        const blob = new Blob(['\uFEFF' + contenido], { type: 'application/vnd.ms-excel;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${cfg.nombre}_${filtros.fechaDesde || 'inicio'}_${filtros.fechaHasta || 'fin'}.xls`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    };

    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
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
});
