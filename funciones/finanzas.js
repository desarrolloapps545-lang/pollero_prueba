// Finanzas - Reporte unificado: Gastos (finanzas) + Ventas (facturas) por día
document.addEventListener('DOMContentLoaded', async () => {
    const usuario = await window.protegerPagina('finanzas');
    if (!usuario) return;

    const userNameEl = document.getElementById('userName');
    if (userNameEl) userNameEl.textContent = usuario.nombre;
    const sidebarUserName = document.getElementById('sidebarUserName');
    if (sidebarUserName) sidebarUserName.textContent = usuario.nombre;
    const sidebarUserRol = document.getElementById('sidebarUserRol');
    if (sidebarUserRol) sidebarUserRol.textContent = usuario.rol;

    const esAdmin = usuario && String(usuario.rol).trim().toLowerCase() === 'administrador';
    if (!esAdmin) {
        document.querySelectorAll('[data-page="usuarios"], [data-page="facturacion"]').forEach(el => {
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

    // Elementos DOM
    const finFecha = document.getElementById('finFecha');
    const finProveedor = document.getElementById('finProveedor');
    const btnConsultar = document.getElementById('btnConsultarFinanzas');
    const btnLimpiar = document.getElementById('btnLimpiarFinanzas');
    const totalIngresos = document.getElementById('totalIngresos');
    const totalEgresos = document.getElementById('totalEgresos');
    const balanceNeto = document.getElementById('balanceNeto');

    // Formulario gasto
    const formGasto = document.getElementById('formGasto');
    const gastoFecha = document.getElementById('gastoFecha');
    const gastoCategoria = document.getElementById('gastoCategoria');
    const gastoMonto = document.getElementById('gastoMonto');
    const gastoDescripcion = document.getElementById('gastoDescripcion');

    // Gastos
    const tbodyGastos = document.getElementById('tbodyGastos');
    const gastosVacio = document.getElementById('gastosVacio');

    // Ventas
    const tbodyVentasDia = document.getElementById('tbodyVentasDia');
    const ventasDiaVacio = document.getElementById('ventasDiaVacio');
    const tbodyVentasProducto = document.getElementById('tbodyVentasProducto');
    const ventasProductoVacio = document.getElementById('ventasProductoVacio');

    // Fecha hoy por defecto
    const hoy = new Date().toISOString().split('T')[0];
    finFecha.value = hoy;
    gastoFecha.value = hoy;

    // ========== REGISTRAR GASTO ==========
    formGasto.addEventListener('submit', async (e) => {
        e.preventDefault();

        const fecha = gastoFecha.value;
        const categoria = gastoCategoria.value;
        const monto = parseFloat(gastoMonto.value);
        const descripcion = gastoDescripcion.value.trim();

        if (!fecha || !categoria || isNaN(monto) || monto <= 0) {
            mostrarError('Complete todos los campos obligatorios');
            return;
        }

        try {
            // categoria jsonb: { "alimentacion": monto }
            // valor_ingresos = 0, valor_egresos = monto
            const categoriaJson = { [categoria]: monto };

            const { error } = await window.supabaseClient
                .from('finanzas')
                .insert([{
                    fecha,
                    categoria: categoriaJson,
                    valor_ingresos: 0,
                    valor_egresos: monto
                }]);

            if (error) throw error;

            mostrarExito('Gasto registrado correctamente');
            formGasto.reset();
            gastoFecha.value = hoy;
            gastoDescripcion.value = '';
            await consultarFinanzas();
        } catch (error) {
            console.error('Error registrando gasto:', error);
            mostrarError('Error al registrar gasto: ' + error.message);
        }
    });

    // ========== CARGAR PROVEEDORES ==========
    async function cargarProveedores() {
        try {
            // Cargar proveedores SOLO de la tabla proveedores
            const { data: proveedores, error } = await window.supabaseClient
                .from('proveedores')
                .select('proveedor')
                .order('proveedor');

            if (error) throw error;

            finProveedor.innerHTML = '<option value="">Todos los proveedores</option>';
            proveedores?.forEach(p => {
                if (!p.proveedor) return;
                const opt = document.createElement('option');
                opt.value = p.proveedor;
                opt.textContent = p.proveedor;
                finProveedor.appendChild(opt);
            });
        } catch (error) {
            console.error('Error cargando proveedores:', error);
        }
    }

    // ========== CONSULTAR ==========
    async function consultarFinanzas() {
        const fecha = finFecha.value;
        const proveedor = finProveedor.value;

        if (!fecha) {
            mostrarError('Seleccione una fecha');
            return;
        }

        // Cargar gastos
        await cargarGastos(fecha, proveedor);

        // Cargar ventas (desde facturas)
        await cargarVentas(fecha, proveedor);

        // Calcular balance
        const ingresos = await obtenerTotalIngresos(fecha, proveedor);
        const egresos = await obtenerTotalEgresos(fecha, proveedor);

        totalIngresos.textContent = '$' + ingresos.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        totalEgresos.textContent = '$' + egresos.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        const balance = ingresos - egresos;
        balanceNeto.textContent = '$' + balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
        balanceNeto.style.color = balance >= 0 ? 'var(--success)' : 'var(--danger)';
    }

    // ========== GASTOS ==========
    async function cargarGastos(fecha, proveedor) {
        tbodyGastos.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 2rem;">Cargando...</td></tr>';
        gastosVacio.style.display = 'none';

        try {
            let query = window.supabaseClient
                .from('finanzas')
                .select('id, fecha, categoria, valor_ingresos, valor_egresos, created_at')
                .eq('fecha', fecha)
                .order('created_at', { ascending: false });

            const { data, error } = await query;
            if (error) throw error;

            if (!data || data.length === 0) {
                tbodyGastos.innerHTML = '';
                gastosVacio.style.display = 'block';
                return;
            }

            renderGastos(data);
        } catch (error) {
            console.error('Error cargando gastos:', error);
            tbodyGastos.innerHTML = `<tr><td colspan="5" style="text-align: center; padding: 2rem; color: var(--danger);">Error: ${error.message}</td></tr>`;
            gastosVacio.style.display = 'none';
        }
    }

    function renderGastos(data) {
        tbodyGastos.innerHTML = '';

        data.forEach(item => {
            const catData = JSON.parse(item.categoria || '{}');
            const catName = Object.keys(catData)[0] || '';
            const monto = parseFloat(item.valor_ingresos) || 0;
            const descripcion = Object.entries(catData).map(([k, v]) => `${k}: $${parseFloat(v).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`).join(', ');

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${formatearFecha(item.fecha)}</td>
                <td>${getCategoriaLabel(catName)}</td>
                <td>${escapeHtml(descripcion)}</td>
                <td class="text-right">$${monto.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                <td>
                    <button class="btn btn-danger btn-sm" onclick="eliminarFinanzas('${item.id}')" title="Eliminar">🗑️</button>
                </td>
            `;
            tbodyGastos.appendChild(tr);
        });

        gastosVacio.style.display = 'none';
    }

    async function obtenerTotalEgresos(fecha, proveedor) {
        try {
            let query = window.supabaseClient
                .from('finanzas')
                .select('valor_egresos')
                .eq('fecha', fecha);
            if (proveedor) query = query.eq('proveedor', proveedor);
            const { data, error } = await query;
            if (error) return 0;
            return data?.reduce((acc, cur) => acc + (parseFloat(cur.valor_egresos) || 0), 0) || 0;
        } catch {
            return 0;
        }
    }

    // Eliminar gasto
    window.eliminarFinanzas = async function(id) {
        if (!confirm('¿Eliminar este registro?')) return;

        try {
            const { error } = await window.supabaseClient
                .from('finanzas')
                .delete()
                .eq('id', id);

            if (error) throw error;

            mostrarExito('Registro eliminado');
            await consultarFinanzas();
        } catch (error) {
            console.error('Error eliminando:', error);
            mostrarError('Error al eliminar');
        }
    };

    // ========== VENTAS (desde facturas) ==========
    async function cargarVentas(fecha, proveedor) {
        tbodyVentasDia.innerHTML = '<tr><td colspan="4" style="text-align: center; padding: 2rem;">Cargando...</td></tr>';
        tbodyVentasProducto.innerHTML = '<tr><td colspan="5" style="text-align: center; padding: 2rem;">Cargando...</td></tr>';
        ventasDiaVacio.style.display = 'none';
        ventasProductoVacio.style.display = 'none';

        try {
            let query = window.supabaseClient
                .from('facturas')
                .select('fecha, producto, precio, cantidad, bultos, total, proveedor')
                .eq('fecha', fecha)
                .order('created_at', { ascending: false });

            if (proveedor) {
                query = query.eq('proveedor', proveedor);
            }

            const { data, error } = await query;
            if (error) throw error;

            if (!data || data.length === 0) {
                tbodyVentasDia.innerHTML = '';
                tbodyVentasProducto.innerHTML = '';
                ventasDiaVacio.style.display = 'block';
                ventasProductoVacio.style.display = 'block';
                return;
            }

            procesarVentas(data);
        } catch (error) {
            console.error('Error cargando ventas:', error);
            tbodyVentasDia.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 2rem; color: var(--danger);">Error: ${error.message}</td></tr>`;
            ventasDiaVacio.style.display = 'none';
        }
    }

    async function obtenerTotalIngresos(fecha, proveedor) {
        try {
            let query = window.supabaseClient
                .from('facturas')
                .select('total')
                .eq('fecha', fecha);
            if (proveedor) query = query.eq('proveedor', proveedor);
            const { data, error } = await query;
            if (error) return 0;
            return data?.reduce((acc, cur) => acc + (parseFloat(cur.total) || 0), 0) || 0;
        } catch {
            return 0;
        }
    }

    function procesarVentas(facturas) {
        const porFecha = {};
        const porProducto = {};

        facturas.forEach(factura => {
            const fecha = factura.fecha;
            const productos = parseJSON(factura.producto);
            const precios = parseJSON(factura.precio);
            const cantidades = parseJSON(factura.cantidad);
            const bultos = parseJSON(factura.bultos);

            if (!porFecha[fecha]) {
                porFecha[fecha] = { facturas: 0, kg: 0, total: 0 };
            }
            porFecha[fecha].facturas++;
            porFecha[fecha].total += parseFloat(factura.total);

            productos.forEach((prod, idx) => {
                const peso = parseFloat(precios[idx]?.valor ?? precios[idx] ?? 0);
                const cant = parseInt(cantidades[idx]?.valor ?? cantidades[idx] ?? 0);
                const bult = parseInt(bultos[idx]?.valor ?? bultos[idx] ?? 0);
                const subtotal = parseFloat(precios[idx]?.valor ?? precios[idx] ?? 0) * cant;

                porFecha[fecha].kg += cant;

                if (!porProducto[prod]) {
                    porProducto[prod] = { kg: 0, cantidad: 0, bultos: 0, total: 0 };
                }
                porProducto[prod].kg += cant;
                porProducto[prod].cantidad += cant;
                porProducto[prod].bultos += bult;
                porProducto[prod].total += subtotal;
            });
        });

        renderVentasDia(porFecha);
        renderVentasProducto(porProducto);
    }

    function renderVentasDia(porFecha) {
        tbodyVentasDia.innerHTML = '';
        const fechas = Object.keys(porFecha).sort().reverse();

        fechas.forEach(fecha => {
            const d = porFecha[fecha];
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${formatearFecha(fecha)}</td>
                <td class="text-center">${d.facturas}</td>
                <td class="text-center">${d.kg.toFixed(2)}</td>
                <td class="text-right">$${d.total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            `;
            tbodyVentasDia.appendChild(tr);
        });

        ventasDiaVacio.style.display = fechas.length === 0 ? 'block' : 'none';
    }

    function renderVentasProducto(porProducto) {
        tbodyVentasProducto.innerHTML = '';
        const productos = Object.keys(porProducto).sort();

        productos.forEach(prod => {
            const d = porProducto[prod];
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${escapeHtml(prod)}</td>
                <td class="text-center">${d.kg.toFixed(2)}</td>
                <td class="text-center">${d.cantidad}</td>
                <td class="text-center">${d.bultos}</td>
                <td class="text-right">$${d.total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            `;
            tbodyVentasProducto.appendChild(tr);
        });

        ventasProductoVacio.style.display = productos.length === 0 ? 'block' : 'none';
    }

    // ========== EVENTOS ==========
    btnConsultar.addEventListener('click', consultarFinanzas);
    btnLimpiar.addEventListener('click', () => {
        finFecha.value = hoy;
        finProveedor.value = '';
        gastoFecha.value = hoy;
        gastoCategoria.value = '';
        gastoMonto.value = '';
        gastoDescripcion.value = '';
        tbodyGastos.innerHTML = '';
        tbodyVentasDia.innerHTML = '';
        tbodyVentasProducto.innerHTML = '';
        gastosVacio.style.display = 'none';
        ventasDiaVacio.style.display = 'none';
        ventasProductoVacio.style.display = 'none';
        totalIngresos.textContent = '$0.00';
        totalEgresos.textContent = '$0.00';
        balanceNeto.textContent = '$0.00';
    });

    finFecha.addEventListener('change', consultarFinanzas);

    // ========== UTILIDADES ==========
    function parseJSON(val) {
        if (!val) return [];
        if (Array.isArray(val)) return val;
        try {
            return JSON.parse(val);
        } catch {
            return [];
        }
    }

    function formatearFecha(fechaStr) {
        if (!fechaStr) return '';
        const fecha = new Date(fechaStr + 'T00:00:00');
        return fecha.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
    }

    function getCategoriaLabel(cat) {
        const labels = {
            alimentacion: '🍗 Alimentación',
            medicamentos: '💊 Medicamentos',
            servicios: '💡 Servicios',
            transporte: '🚚 Transporte',
            mano_obra: '👷 Mano de obra',
            mantenimiento: '🔧 Mantenimiento',
            otros: '📦 Otros'
        };
        return labels[cat] || cat;
    }

    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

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

    // Auto-consultar al cargar con fecha de hoy
    await cargarProveedores();
    await consultarFinanzas();
});