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

    // Elementos DOM
    const finFecha = document.getElementById('finFecha');
    const finProveedor = document.getElementById('finProveedor');
    const btnConsultar = document.getElementById('btnConsultarFinanzas');
    const btnLimpiar = document.getElementById('btnLimpiarFinanzas');
    const btnDescargar = document.getElementById('btnDescargarFinanzas');
    const totalIngresos = document.getElementById('totalIngresos');
    const totalEgresos = document.getElementById('totalEgresos');
    const balanceNeto = document.getElementById('balanceNeto');

    // Formulario gastos fijos
    const formGasto = document.getElementById('formGasto');
    const btnGuardarGastos = formGasto ? formGasto.querySelector('button[type="submit"]') : null;
    const gastoMarinado = document.getElementById('gastoMarinado');
    const gastoNomina = document.getElementById('gastoNomina');
    const gastoArriendo = document.getElementById('gastoArriendo');
    const gastoCarro = document.getElementById('gastoCarro');
    const gastoGasolina = document.getElementById('gastoGasolina');
    const gastoSalmuera = document.getElementById('gastoSalmuera');
    const gastoSacos = document.getElementById('gastoSacos');
    const gastoCompraPollo = document.getElementById('gastoCompraPollo');

    let gastosYaRegistrados = false;
    function setGuardarGastosBloqueado(bloqueado, motivo = '') {
        gastosYaRegistrados = !!bloqueado;
        if (!btnGuardarGastos) return;
        btnGuardarGastos.disabled = !!bloqueado;
        if (bloqueado) {
            btnGuardarGastos.setAttribute('disabled', 'disabled');
            btnGuardarGastos.setAttribute('aria-disabled', 'true');
            btnGuardarGastos.style.pointerEvents = 'none';
        } else {
            btnGuardarGastos.removeAttribute('disabled');
            btnGuardarGastos.setAttribute('aria-disabled', 'false');
            btnGuardarGastos.style.pointerEvents = '';
        }
        btnGuardarGastos.title = motivo || '';
        btnGuardarGastos.style.opacity = bloqueado ? '0.6' : '';
        btnGuardarGastos.style.cursor = bloqueado ? 'not-allowed' : '';
    }

    // Gastos
    const tbodyGastos = document.getElementById('tbodyGastos');
    const gastosVacio = document.getElementById('gastosVacio');

    // Ventas
    const tbodyVentasDia = document.getElementById('tbodyVentasDia');
    const ventasDiaVacio = document.getElementById('ventasDiaVacio');
    const tbodyVentasProducto = document.getElementById('tbodyVentasProducto');
    const ventasProductoVacio = document.getElementById('ventasProductoVacio');

    const hoy = new Date().toISOString().split('T')[0];

    // ========== AUTO-CALCULO GASTOS FIJOS ==========
    async function calcularGastosFijos() {
        const fecha = finFecha.value;
        const proveedor = finProveedor.value;

        if (!fecha) return;

        try {
            // Constantes
            gastoNomina.dataset.value = ((900000 * 4) / 24).toFixed(2);
            gastoNomina.value = formatearMonedaCO((900000 * 4) / 24);
            gastoArriendo.dataset.value = (1500000 / 24).toFixed(2);
            gastoArriendo.value = formatearMonedaCO(1500000 / 24);
            gastoCarro.dataset.value = (4000000 / 24).toFixed(2);
            gastoCarro.value = formatearMonedaCO(4000000 / 24);
            gastoGasolina.dataset.value = ((150000 * 4) / 24).toFixed(2);
            gastoGasolina.value = formatearMonedaCO((150000 * 4) / 24);

            // Consultar entrada de producción para marinado y salmuera
            const { data: entradas, error: errEnt } = await window.supabaseClient
                .from('produccion')
                .select('peso, producto, proveedor, fecha_produccion, pollos')
                .eq('fecha_produccion', fecha)
                .eq('tipo', 'entrada');

            if (!errEnt && entradas) {
                let pesoTotalEntrada = 0;
                let pesoTotalPollos = 0;
                let totalCompraPollo = 0;
                entradas.forEach(ent => {
                    if (proveedor && ent.proveedor !== proveedor) return;
                    const pesos = parseJSON(ent.peso);
                    pesos.forEach(p => {
                        pesoTotalEntrada += parseFloat(p?.valor ?? p ?? 0);
                    });
                    // Total compra pollo: leer pollos.total (JSONB) de la entrada en produccion
                    let pollos = ent.pollos || {};
                    if (typeof pollos === 'string') {
                        try { pollos = JSON.parse(pollos); } catch { pollos = {}; }
                    }
                    // Peso total KG pollos (para marinado): clave pesoTotal en jsonb pollos
                    if (Array.isArray(pollos)) {
                        pollos.forEach(item => {
                            const v = item?.pesoTotal ?? item?.pesototal ?? item?.peso_total;
                            if (v !== undefined && v !== null && v !== '') pesoTotalPollos += parseFloat(v) || 0;
                        });
                    } else if (pollos && typeof pollos === 'object') {
                        const v = pollos.pesoTotal ?? pollos.pesototal ?? pollos.peso_total;
                        if (v !== undefined && v !== null && v !== '') pesoTotalPollos += parseFloat(v) || 0;
                    }
                    totalCompraPollo += parseFloat(pollos?.total) || 0;
                });

                // marinado = peso total KG pollos x 500
                const marinadoVal = (pesoTotalPollos * 500).toFixed(2);
                gastoMarinado.dataset.value = marinadoVal;
                gastoMarinado.value = formatearMonedaCO(marinadoVal);

                // salmuera = (peso total × 295500) / 1000
                const salmueraVal = ((pesoTotalEntrada * 295500) / 1000).toFixed(2);
                gastoSalmuera.dataset.value = salmueraVal;
                gastoSalmuera.value = formatearMonedaCO(salmueraVal);

                // compra pollo = suma total de pollos en entradas
                const compraPolloVal = totalCompraPollo.toFixed(2);
                if (gastoCompraPollo) {
                    gastoCompraPollo.dataset.value = compraPolloVal;
                    gastoCompraPollo.value = formatearMonedaCO(compraPolloVal);
                }
            }

            // Consultar salida de producción para sacos
            const { data: salidas, error: errSal } = await window.supabaseClient
                .from('produccion')
                .select('bultos, producto, proveedor, fecha_produccion')
                .eq('fecha_produccion', fecha)
                .eq('tipo', 'salida');

            if (!errSal && salidas) {
                let bultosTotalSalida = 0;
                salidas.forEach(sal => {
                    if (proveedor && sal.proveedor !== proveedor) return;
                    const bultosArr = parseJSON(sal.bultos);
                    bultosArr.forEach(b => {
                        bultosTotalSalida += parseInt(b?.valor ?? b ?? 0);
                    });
                });

                // sacos = (bultos total × 65000) / 50
                const sacosVal = ((bultosTotalSalida * 65000) / 50).toFixed(2);
                gastoSacos.dataset.value = sacosVal;
                gastoSacos.value = formatearMonedaCO(sacosVal);
            }

        } catch (error) {
            console.error('Error calculando gastos fijos:', error);
        }
    }

        // Solo al hacer clic en Consultar (sin autoconsulta ni autocalculo)


    formGasto.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (gastosYaRegistrados || (btnGuardarGastos && btnGuardarGastos.disabled)) {
            mostrarError('Ya existen gastos registrados para esta fecha/proveedor');
            return;
        }

        const fecha = finFecha.value;

        if (!fecha) {
            mostrarError('Seleccione una fecha');
            return;
        }

        // Recolectar gastos fijos con valor > 0
        const valorGastos = {};

        const campos = [
            { input: gastoMarinado, clave: 'marinado' },
            { input: gastoNomina, clave: 'nomina' },
            { input: gastoArriendo, clave: 'arriendo' },
            { input: gastoCarro, clave: 'carro' },
            { input: gastoGasolina, clave: 'gasolina' },
            { input: gastoSalmuera, clave: 'salmuera' },
            { input: gastoSacos, clave: 'sacos' },
            { input: gastoCompraPollo, clave: 'compra_pollo' }
        ];

        let hayAlguno = false;
        campos.forEach(({ input, clave }) => {
            const val = parseFloat(input.dataset.value || input.value);
            if (!isNaN(val) && val > 0) {
                valorGastos[clave] = val;
                hayAlguno = true;
            }
        });

        if (!hayAlguno) {
            mostrarError('Ingrese al menos un monto mayor a 0');
            return;
        }

        try {
            // Guardar en finanzas: valor_gastos = jsonb { clave: valor }, valor_egresos = suma total
            const totalEgresos = Object.values(valorGastos).reduce((a, b) => a + b, 0);

            const { error } = await window.supabaseClient
                .from('finanzas')
                .insert([{
                    fecha,
                    proveedor: finProveedor.value || null,
                    categoria: JSON.stringify(valorGastos),
                    valor_gastos: valorGastos,
                    valor_ingresos: 0,
                    valor_egresos: totalEgresos
                }]);

            if (error) throw error;

            mostrarExito('Gastos fijos guardados correctamente');
            campos.forEach(({ input }) => { input.value = ''; });
            await consultarFinanzas();
        } catch (error) {
            console.error('Error guardando gastos fijos:', error);
            mostrarError('Error al guardar gastos fijos: ' + error.message);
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

            finProveedor.innerHTML = '<option value="">Seleccione proveedor</option>';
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

        if (!proveedor) {
            mostrarError('Seleccione un proveedor');
            return;
        }

        setGuardarGastosBloqueado(false);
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
        tbodyGastos.innerHTML = '<tr><td colspan="12" style="text-align: center; padding: 2rem;">Cargando...</td></tr>';
        gastosVacio.style.display = 'none';
        setGuardarGastosBloqueado(false);

        try {
            let query = window.supabaseClient
                .from('finanzas')
                .select('id, fecha, proveedor, categoria, valor_ingresos, valor_egresos, created_at')
                .eq('fecha', fecha)
                .order('created_at', { ascending: false });

            if (proveedor) {
                query = query.eq('proveedor', proveedor);
            }

            const { data, error } = await query;
            if (error) throw error;

            if (!data || data.length === 0) {
                tbodyGastos.innerHTML = '';
                gastosVacio.style.display = 'block';
                setGuardarGastosBloqueado(false);
                return;
            }

            // Si ya hay gastos registrados para el día/proveedor consultado, bloquear guardado
            setGuardarGastosBloqueado(true, 'Ya existen gastos registrados para esta fecha/proveedor');

            renderGastos(data);
        } catch (error) {
            console.error('Error cargando gastos:', error);
            tbodyGastos.innerHTML = `<tr><td colspan="12" style="text-align: center; padding: 2rem; color: var(--danger);">Error: ${error.message}</td></tr>`;
            gastosVacio.style.display = 'none';
        }
    }

    function renderGastos(data) {
        tbodyGastos.innerHTML = '';

        data.forEach(item => {
            const catData = JSON.parse(item.categoria || '{}');
            const proveedor = item.proveedor || '-';
            const totalEgresos = parseFloat(item.valor_egresos) || 0;

            // Obtener valor por categoría (0 si no existe)
            const getValor = (clave) => parseFloat(catData[clave]) || 0;

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${formatearFecha(item.fecha)}</td>
                <td>${escapeHtml(proveedor)}</td>
                <td class="text-right">${getValor('marinado').toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                <td class="text-right">${getValor('nomina').toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                <td class="text-right">${getValor('arriendo').toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                <td class="text-right">${getValor('carro').toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                <td class="text-right">${getValor('gasolina').toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                <td class="text-right">${getValor('salmuera').toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                <td class="text-right">${getValor('sacos').toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                <td class="text-right">${getValor('compra_pollo').toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                <td class="text-right">${totalEgresos.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 0 })}</td>
                <td class="text-center">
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
                .select('valor_egresos, proveedor')
                .eq('fecha', fecha);
            if (proveedor) query = query.eq('proveedor', proveedor);
            const { data, error } = await query;
            if (error) return 0;
            return (data || []).reduce((acc, cur) => acc + (parseFloat(cur.valor_egresos) || 0), 0);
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
            // fecha/proveedor en facturas ahora son JSONB (arrays por item)
            const { data, error } = await window.supabaseClient
                .from('facturas')
                .select('id, cliente, fecha, producto, precio, cantidad, bultos, total, proveedor, created_at')
                .order('created_at', { ascending: false });

            if (error) throw error;

            const filtradas = (data || []).filter(f => {
                const fechas = Array.isArray(f.fecha) ? f.fecha : (f.fecha ? [f.fecha] : []);
                const proveedores = Array.isArray(f.proveedor) ? f.proveedor : (f.proveedor ? [f.proveedor] : []);
                const matchFecha = !fecha || fechas.includes(fecha);
                const matchProv = !proveedor || proveedores.includes(proveedor);
                return matchFecha && matchProv;
            });

            if (!filtradas || filtradas.length === 0) {
                tbodyVentasDia.innerHTML = '';
                tbodyVentasProducto.innerHTML = '';
                ventasDiaVacio.style.display = 'block';
                ventasProductoVacio.style.display = 'block';
                return;
            }

            procesarVentas(filtradas, fecha, proveedor);
        } catch (error) {
            console.error('Error cargando ventas:', error);
            tbodyVentasDia.innerHTML = `<tr><td colspan="4" style="text-align: center; padding: 2rem; color: var(--danger);">Error: ${error.message}</td></tr>`;
            ventasDiaVacio.style.display = 'none';
        }
    }

    async function obtenerTotalIngresos(fecha, proveedor) {
        try {
            const { data, error } = await window.supabaseClient
                .from('facturas')
                .select('fecha, proveedor, precio, cantidad, total');
            if (error) return 0;
            return (data || []).reduce((acc, cur) => {
                const fechas = Array.isArray(cur.fecha) ? cur.fecha : (cur.fecha ? [cur.fecha] : []);
                const proveedores = Array.isArray(cur.proveedor) ? cur.proveedor : (cur.proveedor ? [cur.proveedor] : []);
                const precios = parseJSON(cur.precio);
                const cantidades = parseJSON(cur.cantidad);

                // Sumar solo ítems que coinciden con fecha+proveedor seleccionados
                let suma = 0;
                const len = Math.max(fechas.length, proveedores.length, precios.length, cantidades.length, 1);
                let matchedAny = false;
                let sumaItemsMatched = 0;
                for (let i = 0; i < len; i++) {
                    const f = fechas[i] ?? fechas[0];
                    const p = proveedores[i] ?? proveedores[0];
                    const matchFecha = !fecha || f === fecha;
                    const matchProv = !proveedor || p === proveedor;
                    if (matchFecha && matchProv) {
                        matchedAny = true;
                        const precioKg = parseFloat(precios[i]?.valor ?? precios[i] ?? 0);
                        const cant = parseFloat(cantidades[i]?.valor ?? cantidades[i] ?? 0);
                        sumaItemsMatched += precioKg * cant;
                    }
                }
                if (matchedAny) {
                    suma += sumaItemsMatched;
                } else if (fechas.length <= 1 && proveedores.length <= 1) {
                    // Fallback legacy: factura completa de un solo proveedor/fecha
                    const matchFecha = !fecha || (fechas[0] === fecha);
                    const matchProv = !proveedor || (proveedores[0] === proveedor);
                    if (matchFecha && matchProv) suma += parseFloat(cur.total) || 0;
                }
                return acc + suma;
            }, 0);
        } catch {
            return 0;
        }
    }

    function procesarVentas(facturas, fechaFiltro, proveedorFiltro) {
        const porFecha = {};
        const porProducto = {};
        const porFactura = [];

        facturas.forEach(factura => {
            const fechasArr = Array.isArray(factura.fecha) ? factura.fecha : (factura.fecha ? [factura.fecha] : []);
            const proveedoresArr = Array.isArray(factura.proveedor) ? factura.proveedor : (factura.proveedor ? [factura.proveedor] : []);
            const fecha = fechaFiltro || fechasArr[0] || '-';
            const productos = parseJSON(factura.producto);
            const precios = parseJSON(factura.precio);
            const cantidades = parseJSON(factura.cantidad);
            const bultos = parseJSON(factura.bultos);

            if (!porFecha[fecha]) {
                porFecha[fecha] = { facturas: 0, kg: 0, total: 0 };
            }

            let facturaContada = false;
            let kgFactura = 0;
            let totalFactura = 0;
            let bultosFactura = 0;
            const itemsFactura = [];
            productos.forEach((prod, idx) => {
                const fItem = fechasArr[idx] ?? fechasArr[0];
                const pItem = proveedoresArr[idx] ?? proveedoresArr[0];
                const matchFecha = !fechaFiltro || fItem === fechaFiltro;
                const matchProv = !proveedorFiltro || pItem === proveedorFiltro;
                if (!matchFecha || !matchProv) return;

                const precioKg = parseFloat(precios[idx]?.valor ?? precios[idx] ?? 0);
                const cant = parseFloat(cantidades[idx]?.valor ?? cantidades[idx] ?? 0);
                const bult = parseInt(bultos[idx]?.valor ?? bultos[idx] ?? 0);
                const subtotal = precioKg * cant;

                if (!facturaContada) { porFecha[fecha].facturas++; facturaContada = true; }
                porFecha[fecha].kg += cant;
                porFecha[fecha].total += subtotal;
                kgFactura += cant;
                totalFactura += subtotal;
                bultosFactura += bult;
                itemsFactura.push({ producto: prod, kg: cant, bultos: bult, precio: precioKg, total: subtotal });

                if (!porProducto[prod]) {
                    porProducto[prod] = { kg: 0, cantidad: 0, bultos: 0, total: 0, precioKg: 0 };
                }
                porProducto[prod].kg += cant;
                porProducto[prod].cantidad += cant;
                porProducto[prod].bultos += bult;
                porProducto[prod].total += subtotal;
                if (precioKg > 0) porProducto[prod].precioKg = precioKg;
            });

            if (facturaContada) {
                porFactura.push({
                    fecha,
                    id: factura.id ?? '-',
                    cliente: factura.cliente || 'Sin cliente',
                    kg: kgFactura,
                    bultos: bultosFactura,
                    total: totalFactura,
                    items: itemsFactura
                });
            }
        });

        renderVentasDia(porFecha, porFactura, proveedorFiltro);
        renderVentasProducto(porProducto);
    }

    function renderVentasDia(porFecha, porFactura = [], proveedorFiltro = '') {
        tbodyVentasDia.innerHTML = '';
        const filas = (porFactura && porFactura.length)
            ? porFactura.sort((a,b) => String(b.fecha).localeCompare(String(a.fecha)) || (b.id - a.id))
            : Object.keys(porFecha).sort().reverse().map(fecha => ({ fecha, id: '-', cliente: `${porFecha[fecha].facturas} factura(s)`, kg: porFecha[fecha].kg, bultos: 0, total: porFecha[fecha].total, items: [] }));

        filas.forEach(d => {
            const etiqueta = d.id !== '-' ? `#${d.id} · ${escapeHtml(d.cliente || '')}` : escapeHtml(d.cliente || '-');
            const items = (d.items && d.items.length) ? d.items : [{ producto: '-', kg: d.kg, bultos: d.bultos || 0, precio: (d.kg > 0 ? d.total / d.kg : 0), total: d.total }];
            items.forEach((it, idx) => {
                const tr = document.createElement('tr');
                const cellStyle = 'vertical-align:middle;';
                const fechaCell = idx === 0 ? `<td rowspan="${items.length}" style="${cellStyle}">${formatearFecha(d.fecha)}</td>` : '';
                const facturaCell = idx === 0 ? `<td rowspan="${items.length}" style="${cellStyle}">${etiqueta}${proveedorFiltro ? ` <span style="color:var(--text-secondary);font-size:0.75rem;">(${escapeHtml(proveedorFiltro)})</span>` : ''}</td>` : '';
                tr.innerHTML = `
                    ${fechaCell}
                    ${facturaCell}
                    <td style="${cellStyle} text-align:center;">${escapeHtml(it.producto ?? '-')}</td>
                    <td class="text-center" style="${cellStyle}">${Number(it.kg || 0).toFixed(2)}</td>
                    <td class="text-center" style="${cellStyle}">${Number(it.bultos || 0).toLocaleString()}</td>
                    <td class="text-right" style="${cellStyle}">$${Number(it.precio || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    <td class="text-right" style="${cellStyle}">$${Number(it.total || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                `;
                tbodyVentasDia.appendChild(tr);
            });
        });

        // Fila total
        const totalKg = filas.reduce((s, x) => s + (Number(x.kg) || 0), 0);
        const totalVenta = filas.reduce((s, x) => s + (Number(x.total) || 0), 0);
        const totalBultos = filas.reduce((s, x) => s + (Number(x.bultos) || 0), 0);
        if (filas.length > 0) {
            const trTotal = document.createElement('tr');
            trTotal.innerHTML = `
                <td colspan="3"><strong>Total</strong></td>
                <td class="text-center"><strong>${totalKg.toFixed(2)}</strong></td>
                <td class="text-center"><strong>${totalBultos.toLocaleString()}</strong></td>
                <td></td>
                <td class="text-right"><strong>$${totalVenta.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong></td>
            `;
            tbodyVentasDia.appendChild(trTotal);
        }

        ventasDiaVacio.style.display = filas.length === 0 ? 'block' : 'none';
        const numFacturas = filas.length;
        if (ventasDiaResumen) {
            ventasDiaResumen.innerHTML = `
                <div class="finanzas-stats" style="grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap:0.75rem;">
                    <div class="finanzas-stat-card" style="padding:0.9rem;">
                        <span class="finanzas-stat-label">Facturas</span>
                        <p class="finanzas-stat-value" style="font-size:1.35rem; color:var(--primary);">${numFacturas}</p>
                    </div>
                    <div class="finanzas-stat-card" style="padding:0.9rem;">
                        <span class="finanzas-stat-label">Bultos</span>
                        <p class="finanzas-stat-value" style="font-size:1.35rem; color:var(--text-primary);">${totalBultos.toLocaleString()}</p>
                    </div>
                    <div class="finanzas-stat-card" style="padding:0.9rem;">
                        <span class="finanzas-stat-label">Kg Vendidos</span>
                        <p class="finanzas-stat-value" style="font-size:1.35rem; color:var(--success);">${totalKg.toFixed(2)}</p>
                    </div>
                    <div class="finanzas-stat-card" style="padding:0.9rem;">
                        <span class="finanzas-stat-label">Total</span>
                        <p class="finanzas-stat-value" style="font-size:1.35rem; color:var(--primary);">$${totalVenta.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                    </div>
                </div>`;
        }
    }

    function renderVentasProducto(porProducto) {
        tbodyVentasProducto.innerHTML = '';
        const productos = Object.keys(porProducto).sort();

        productos.forEach(prod => {
            const d = porProducto[prod];
            const precioKg = d.precioKg > 0 ? d.precioKg : (d.kg > 0 ? (d.total / d.kg) : 0);
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${escapeHtml(prod)}</td>
                <td class="text-center">${d.kg.toFixed(2)}</td>
                <td class="text-center">${d.bultos}</td>
                <td class="text-right">$${precioKg.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                <td class="text-right">$${d.total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            `;
            tbodyVentasProducto.appendChild(tr);
        });

        ventasProductoVacio.style.display = productos.length === 0 ? 'block' : 'none';
    }

    // Toggle Ventas por Día
    const btnToggleVentasDia = document.getElementById('btnToggleVentasDia');
    const ventasDiaBody = document.getElementById('ventasDiaBody');
    const ventasDiaDetalle = document.getElementById('ventasDiaDetalle');
    const ventasDiaResumen = document.getElementById('ventasDiaResumen');
    const toggleVentasDia = document.getElementById('toggleVentasDia');
    function setVentasDiaVisible(visible) {
        if (!btnToggleVentasDia) return;
        if (ventasDiaDetalle) ventasDiaDetalle.style.display = visible ? '' : 'none';
        btnToggleVentasDia.textContent = visible ? 'Ocultar' : 'Mostrar';
        btnToggleVentasDia.setAttribute('aria-expanded', visible ? 'true' : 'false');
    }
    if (btnToggleVentasDia) {
        let visible = false; // inicia oculto: solo resumen
        setVentasDiaVisible(visible);
        btnToggleVentasDia.addEventListener('click', (e) => { e.stopPropagation(); visible = !visible; setVentasDiaVisible(visible); });
        if (toggleVentasDia) toggleVentasDia.addEventListener('click', (e) => {
            if (e.target && e.target.id === 'btnToggleVentasDia') return;
            visible = !visible; setVentasDiaVisible(visible);
        });
    }

    // ========== DESCARGAR EXCEL (formato tabla) ==========
    function buildTableHTML(wrapperId, titulo, skipLastCol = false) {
        const wrapper = document.getElementById(wrapperId);
        if (!wrapper) return '';
        const table = wrapper.querySelector('table');
        if (!table) return '';
        const tbody = table.querySelector('tbody');
        if (!tbody) return '';

        const rows = Array.from(tbody.querySelectorAll('tr')).filter(tr => {
            const tds = tr.querySelectorAll('td');
            if (tds.length === 0) return false;
            if (tds.length === 1) return false; // "Cargando..." / vacio
            return true;
        });
        if (rows.length === 0) return '';

        const clone = table.cloneNode(true);
        if (skipLastCol) {
            clone.querySelectorAll('tr').forEach(tr => {
                const cells = tr.querySelectorAll('th,td');
                if (cells.length > 1) cells[cells.length - 1].remove();
            });
        }
        const cloneBody = clone.querySelector('tbody');
        cloneBody.innerHTML = '';
        rows.forEach(tr => {
            const c = tr.cloneNode(true);
            if (skipLastCol) {
                const cells = c.querySelectorAll('td,th');
                if (cells.length > 1) cells[cells.length - 1].remove();
            }
            cloneBody.appendChild(c);
        });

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

        return `<h3 style="font-family:Arial,sans-serif;">${escapeHtml(titulo)}</h3>${clone.outerHTML}`;
    }

    function descargarFinanzasExcel() {
        const fecha = finFecha.value || 'sin_fecha';
        const proveedor = finProveedor.value || 'todos';
        const nombreArchivo = `finanzas_${fecha}_${proveedor.replace(/[^a-zA-Z0-9]/g, '_')}.xls`;

        const secciones = [];
        const gastosTable = buildTableHTML('tableGastos', 'Gastos Registrados', true);
        if (gastosTable) secciones.push(gastosTable);
        const ventasDia = buildTableHTML('tableVentasDia', 'Ventas por Día');
        if (ventasDia) secciones.push(ventasDia);
        const ventasProd = buildTableHTML('tableVentasProducto', 'Detalle Ventas por Producto');
        if (ventasProd) secciones.push(ventasProd);

        secciones.push(`
            <h3 style="font-family:Arial,sans-serif;">Resumen del Día</h3>
            <table border="1" cellspacing="0" cellpadding="6" style="border-collapse:collapse;">
                <thead>
                    <tr>
                        <th style="background:#D9E2F3;font-weight:bold;border:1px solid #999;">Ingresos (Ventas)</th>
                        <th style="background:#D9E2F3;font-weight:bold;border:1px solid #999;">Egresos (Gastos)</th>
                        <th style="background:#D9E2F3;font-weight:bold;border:1px solid #999;">Saldo</th>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td style="border:1px solid #999;">${escapeHtml(totalIngresos ? totalIngresos.textContent : '$0.00')}</td>
                        <td style="border:1px solid #999;">${escapeHtml(totalEgresos ? totalEgresos.textContent : '$0.00')}</td>
                        <td style="border:1px solid #999;">${escapeHtml(balanceNeto ? balanceNeto.textContent : '$0.00')}</td>
                    </tr>
                </tbody>
            </table>
        `);

        if (secciones.length === 0) {
            mostrarError('No hay información para descargar');
            return;
        }

        const contenido = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
<meta charset="UTF-8">
<!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>Finanzas</x:Name><x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
</head>
<body>${secciones.join('<br>')}</body>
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

    // ========== EVENTOS ==========
    btnConsultar.addEventListener('click', async () => {
        const fecha = finFecha.value;
        const proveedor = finProveedor.value;

        if (!fecha) {
            mostrarError('Seleccione una fecha');
            return;
        }

        if (!proveedor) {
            mostrarError('Seleccione un proveedor');
            return;
        }

        await calcularGastosFijos();
        await consultarFinanzas();
    });
    btnDescargar.addEventListener('click', descargarFinanzasExcel);
    btnLimpiar.addEventListener('click', () => {
        finFecha.value = hoy;
        finProveedor.value = '';
        [gastoMarinado, gastoNomina, gastoArriendo, gastoCarro, gastoGasolina, gastoSalmuera, gastoSacos, gastoCompraPollo].forEach(input => {
            if (!input) return;
            input.value = '';
            input.dataset.value = '';
        });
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

    function formatearMonedaCO(valor) {
        return new Intl.NumberFormat('es-CO', {
            style: 'currency',
            currency: 'COP',
            minimumFractionDigits: 0,
            maximumFractionDigits: 0
        }).format(valor || 0);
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

    // Solo cargar proveedores al iniciar (sin auto-consultar ni auto-calcular)
    await cargarProveedores();
});