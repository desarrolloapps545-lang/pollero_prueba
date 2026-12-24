// Productos functionality for Pollero app
document.addEventListener('DOMContentLoaded', async () => {
    const btnProductos = document.getElementById('btnProductos');
    const modalProductos = document.getElementById('modalProductos');
    const tbodyProductos = document.getElementById('tbodyProductos');

    if (!btnProductos || !modalProductos || !tbodyProductos) return;

    let esAdmin = false;
    try {
        const { data: { session } } = await window.supabaseClient.auth.getSession();
        if (session) {
            const { data } = await window.supabaseClient.from('usuarios').select('rol').eq('id', session.user.id).single();
            esAdmin = data && String(data.rol).trim().toLowerCase() === 'administrador';
        }
    } catch (e) {
        console.error('Error verificando rol productos:', e);
    }

    // Rol Usuario: puede ver productos/constantes pero no modificarlas

    // Cargar productos al inicio (para llenar el select del formulario)
    await cargarProductos();

    // Abrir modal y recargar productos
    btnProductos.addEventListener('click', async () => {
        await cargarProductos();
        modalProductos.classList.add('show');
        document.body.style.overflow = 'hidden';
    });

    // Cerrar modal
    window.cerrarModalProductos = function cerrarModalProductos() {
        modalProductos.classList.remove('show');
        document.body.style.overflow = '';
    };

    // Cerrar al hacer click en overlay
    modalProductos.onclick = (e) => {
        if (e.target === modalProductos) cerrarModalProductos();
    };

    // Cargar productos de la tabla precios
    async function cargarProductos() {
        try {
            const { data, error } = await window.supabaseClient
                .from('precios')
                .select('id, producto, constante')
                .order('producto', { ascending: true });

            if (error) throw error;

            tbodyProductos.innerHTML = '';

            if (!data || data.length === 0) {
                tbodyProductos.innerHTML = `
                    <tr>
                        <td colspan="3" class="text-center" style="padding: 2rem; color: var(--text-secondary);">
                            No hay productos registrados
                        </td>
                    </tr>
                `;
                return;
            }

            data.forEach(p => {
                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td><strong>${escapeHtml(p.producto)}</strong></td>
                    <td>
                        <input type="number" id="const-${p.id}" step="0.01" min="0" 
                               value="${p.constante !== null ? p.constante : ''}" 
                               inputmode="decimal" placeholder="0.00" ${!esAdmin ? 'readonly disabled' : ''}>
                    </td>
                    <td>
                        ${esAdmin ? `<button class="btn btn-primary btn-sm" onclick="guardarPrecio('${p.id}')" title="Guardar">💾</button>` : '<span style="color:var(--text-secondary);font-size:0.8rem;">Solo lectura</span>'}
                    </td>
                `;
                tbodyProductos.appendChild(tr);

                // Agregar al select del formulario de movimiento
                const select = document.getElementById('movProducto');
                if (select) {
                    const option = document.createElement('option');
                    option.value = p.producto;
                    option.textContent = p.producto;
                    select.appendChild(option);
                }
            });
        } catch (error) {
            console.error('Error cargando productos:', error);
            mostrarError('Error al cargar productos');
        }
    }

    // Guardar precio de un producto (solo actualiza constantes)
    async function guardarPrecio(id) {
        if (!esAdmin) {
            mostrarError('No tienes permisos para modificar constantes');
            return;
        }
        const constante = parseFloat(document.getElementById(`const-${id}`).value);

        if (isNaN(constante)) {
            mostrarError('Ingresa un valor de constante');
            return;
        }

        try {
            const { error } = await window.supabaseClient
                .from('precios')
                .update({ constante })
                .eq('id', id);

            if (error) throw error;
            mostrarExito('Constante guardada correctamente');
            await cargarProductos();
        } catch (error) {
            console.error('Error guardando constante:', error);
            mostrarError(error.message || 'Error al guardar constante');
        }
    }

    // Exponer globalmente
    window.cargarProductos = cargarProductos;
    window.cerrarModalProductos = cerrarModalProductos;
    window.guardarPrecio = guardarPrecio;
});

// ========================================
// INVENTARIO - Modal para ver stock actual
// ========================================
document.addEventListener('DOMContentLoaded', async () => {
    const btnVerInventario = document.getElementById('btnVerInventario');
    const modalInventario = document.getElementById('modalInventario');
    const tbodyInventario = document.getElementById('tbodyInventario');
    const cardsInventario = document.getElementById('cardsInventario');
    const inventarioVacio = document.getElementById('inventarioVacio');
    const pesoTotalInventarioEl = document.getElementById('pesoTotalInventario');
    const cardTotalesInventario = document.getElementById('cardTotalesInventario');

    if (!btnVerInventario || !modalInventario || !tbodyInventario) return;

    let esAdmin = false;
    try {
        const { data: { session } } = await window.supabaseClient.auth.getSession();
        if (session) {
            const { data } = await window.supabaseClient.from('usuarios').select('rol').eq('id', session.user.id).single();
            esAdmin = data && String(data.rol).trim().toLowerCase() === 'administrador';
        }
    } catch (e) {
        console.error('Error verificando rol inventario:', e);
    }

    const btnBorrarTodo = document.querySelector('button[onclick="eliminarTodoInventario()"]');
    if (btnBorrarTodo && !esAdmin) {
        btnBorrarTodo.style.display = 'none';
    }

    // Abrir modal y cargar inventario
    btnVerInventario.addEventListener('click', async () => {
        if (inventarioGeneralContainer) inventarioGeneralContainer.style.display = 'none';
        setInventarioNormalVisible(true);
        await cargarInventario();
        modalInventario.classList.add('show');
        document.body.style.overflow = 'hidden';
    });

    // Filtrar inventario por proveedor y fecha
    const filtroSelect = document.getElementById('filtroProveedorInventario');
    const filtroFecha = document.getElementById('filtroFechaInventario');
    if (filtroSelect) {
        filtroSelect.addEventListener('change', async () => {
            await cargarInventario();
        });
    }
    if (filtroFecha) {
        filtroFecha.addEventListener('change', async () => {
            await cargarInventario();
        });
    }

    // ===== INVENTARIO GENERAL POR PROVEEDOR (SUMA JSONB) =====
    const btnInventarioGeneral = document.getElementById('btnInventarioGeneral');
    const inventarioGeneralContainer = document.getElementById('inventarioGeneralContainer');
    const btnCerrarInventarioGeneral = document.getElementById('btnCerrarInventarioGeneral');
    const tbodyInventarioGeneral = document.getElementById('tbodyInventarioGeneral');
    const tbodyInventarioGeneralTotal = document.getElementById('tbodyInventarioGeneralTotal');
    const tfootInventarioGeneralTotal = document.getElementById('tfootInventarioGeneralTotal');
    const tableInventarioWrapper = document.getElementById('tableInventario');
    const cardsInventarioEl = document.getElementById('cardsInventario');

    function setInventarioNormalVisible(visible) {
        // Forzar visibilidad de la tabla tambien en movil (el CSS la oculta <768px)
        if (tableInventarioWrapper) tableInventarioWrapper.style.display = visible ? 'block' : 'none';
        if (cardsInventarioEl) cardsInventarioEl.style.display = 'none';
        const cardTotales = document.getElementById('cardTotalesInventario');
        if (cardTotales) cardTotales.style.display = visible ? 'flex' : 'none';
        if (!visible && inventarioVacio) inventarioVacio.style.display = 'none';
    }

    async function cargarInventarioGeneral() {
        if (!tbodyInventarioGeneral) return;
        tbodyInventarioGeneral.innerHTML = '<tr><td colspan="4" style="text-align:center;padding:1rem;">Cargando...</td></tr>';
        if (tbodyInventarioGeneralTotal) tbodyInventarioGeneralTotal.innerHTML = '';
        if (tfootInventarioGeneralTotal) tfootInventarioGeneralTotal.innerHTML = '';
        // Mostrar resumen de inmediato y ocultar tabla normal
        setInventarioNormalVisible(false);
        if (inventarioVacio) inventarioVacio.style.display = 'none';
        if (inventarioGeneralContainer) inventarioGeneralContainer.style.display = 'block';
        try {
            const { data, error } = await window.supabaseClient
                .from('inventario')
                .select('proveedor, producto, peso, bultos, cantidad');
            if (error) throw error;

            const porProveedor = {}; // proveedor -> { producto -> {peso,bultos} }
            const totalGeneral = {}; // producto -> {peso,bultos}

            (data || []).forEach(row => {
                const proveedor = row.proveedor || 'Sin proveedor';
                const productos = parseJSON(row.producto);
                const pesos = parseJSON(row.peso);
                const bultosArr = parseJSON(row.bultos);

                if (!porProveedor[proveedor]) porProveedor[proveedor] = {};

                productos.forEach((p, i) => {
                    const nombre = (typeof p === 'object' ? (p.nombre || p.valor || '') : p) || `Producto ${i+1}`;
                    const pesoVal = parseFloat(pesos[i]?.valor ?? pesos[i] ?? 0) || 0;
                    const bultoVal = parseFloat(bultosArr[i]?.valor ?? bultosArr[i] ?? 0) || 0;
                    if (pesoVal <= 0 && bultoVal <= 0) return;

                    if (!porProveedor[proveedor][nombre]) porProveedor[proveedor][nombre] = { peso: 0, bultos: 0 };
                    porProveedor[proveedor][nombre].peso += pesoVal;
                    porProveedor[proveedor][nombre].bultos += bultoVal;

                    if (!totalGeneral[nombre]) totalGeneral[nombre] = { peso: 0, bultos: 0 };
                    totalGeneral[nombre].peso += pesoVal;
                    totalGeneral[nombre].bultos += bultoVal;
                });
            });

            tbodyInventarioGeneral.innerHTML = '';
            const proveedores = Object.keys(porProveedor).sort();
            if (proveedores.length === 0) {
                tbodyInventarioGeneral.innerHTML = '<tr><td colspan="4" style="text-align:center;padding:1rem;color:var(--text-secondary);">No hay inventario</td></tr>';
            } else {
                proveedores.forEach(prov => {
                    const prods = porProveedor[prov];
                    const nombres = Object.keys(prods);
                    let provPeso = 0, provBultos = 0;
                    nombres.forEach((nombre, idx) => {
                        const d = prods[nombre];
                        provPeso += d.peso; provBultos += d.bultos;
                        const tr = document.createElement('tr');
                        tr.innerHTML = `
                            <td>${idx === 0 ? escapeHtml(prov) : ''}</td>
                            <td>${escapeHtml(nombre)}</td>
                            <td class="text-center">${d.peso.toFixed(2)}</td>
                            <td class="text-center">${d.bultos.toFixed(2)}</td>
                        `;
                        tbodyInventarioGeneral.appendChild(tr);
                    });
                    // Subtotal por proveedor
                    const trSub = document.createElement('tr');
                    trSub.style.fontWeight = '700';
                    trSub.style.background = 'var(--background-color)';
                    trSub.innerHTML = `
                        <td>${escapeHtml(prov)}</td>
                        <td><strong>Subtotal proveedor</strong></td>
                        <td class="text-center"><strong>${provPeso.toFixed(2)}</strong></td>
                        <td class="text-center"><strong>${provBultos.toFixed(2)}</strong></td>
                    `;
                    tbodyInventarioGeneral.appendChild(trSub);
                });
            }

            // Total general por producto (tabla)
            const nombresGen = Object.keys(totalGeneral).sort();
            let granPeso = 0, granBultos = 0;
            if (tbodyInventarioGeneralTotal) {
                tbodyInventarioGeneralTotal.innerHTML = '';
                if (nombresGen.length === 0) {
                    tbodyInventarioGeneralTotal.innerHTML = '<tr><td colspan="3" style="text-align:center;padding:1rem;color:var(--text-secondary);">Sin datos.</td></tr>';
                } else {
                    nombresGen.forEach(nombre => {
                        const d = totalGeneral[nombre];
                        granPeso += d.peso; granBultos += d.bultos;
                        const tr = document.createElement('tr');
                        tr.innerHTML = `
                            <td>${escapeHtml(nombre)}</td>
                            <td class="text-center">${d.peso.toFixed(2)}</td>
                            <td class="text-center">${d.bultos.toFixed(2)}</td>
                        `;
                        tbodyInventarioGeneralTotal.appendChild(tr);
                    });
                }
            } else {
                nombresGen.forEach(n => { granPeso += totalGeneral[n].peso; granBultos += totalGeneral[n].bultos; });
            }
            if (tfootInventarioGeneralTotal) {
                tfootInventarioGeneralTotal.innerHTML = nombresGen.length ? `
                    <tr>
                        <td><strong>TOTAL GENERAL</strong></td>
                        <td class="text-center"><strong>${granPeso.toFixed(2)}</strong></td>
                        <td class="text-center"><strong>${granBultos.toFixed(2)}</strong></td>
                    </tr>` : '';
            }

            // Ocultar inventario normal y mostrar resumen
            setInventarioNormalVisible(false);
            if (inventarioVacio) inventarioVacio.style.display = 'none';
            if (inventarioGeneralContainer) inventarioGeneralContainer.style.display = 'block';
        } catch (err) {
            console.error('Error cargando inventario general:', err);
            tbodyInventarioGeneral.innerHTML = `<tr><td colspan="4" style="text-align:center;padding:1rem;color:var(--danger);">Error: ${err.message}</td></tr>`;
        }
    }

    if (btnInventarioGeneral) {
        btnInventarioGeneral.addEventListener('click', cargarInventarioGeneral);
    }
    if (btnCerrarInventarioGeneral) {
        btnCerrarInventarioGeneral.addEventListener('click', () => {
            if (inventarioGeneralContainer) inventarioGeneralContainer.style.display = 'none';
            setInventarioNormalVisible(true);
            // restaurar estado vacío si no hay filas
            const hasRows = tbodyInventario && tbodyInventario.querySelector('tr');
            if (inventarioVacio) inventarioVacio.style.display = hasRows ? 'none' : (tbodyInventario && tbodyInventario.children.length === 0 ? 'block' : 'none');
        });
    }

    // Cerrar modal
    window.cerrarModalInventario = function cerrarModalInventario() {
        modalInventario.classList.remove('show');
        document.body.style.overflow = '';
        
        // Limpiar filtros al cerrar para que la próxima apertura no traiga datos previos
        const filtroSelect = document.getElementById('filtroProveedorInventario');
        const filtroFecha = document.getElementById('filtroFechaInventario');
        if (filtroSelect) filtroSelect.value = '';
        if (filtroFecha) filtroFecha.value = '';
        
        // Ocultar resumen general y restaurar vista normal
        const invGen = document.getElementById('inventarioGeneralContainer');
        if (invGen) invGen.style.display = 'none';
        const tbg = document.getElementById('tbodyInventarioGeneral');
        const tbgt = document.getElementById('tbodyInventarioGeneralTotal');
        const tfgt = document.getElementById('tfootInventarioGeneralTotal');
        if (tbg) tbg.innerHTML = '';
        if (tbgt) tbgt.innerHTML = '';
        if (tfgt) tfgt.innerHTML = '';
        const tableInv = document.getElementById('tableInventario');
        const cardsInv = document.getElementById('cardsInventario');
        if (tableInv) tableInv.style.display = '';
        if (cardsInv) cardsInv.style.display = '';

        // Limpiar tabla y totales
        const tbodyInventario = document.getElementById('tbodyInventario');
        const cardsInventario = document.getElementById('cardsInventario');
        const inventarioVacio = document.getElementById('inventarioVacio');
        const pesoTotalInventarioEl = document.getElementById('pesoTotalInventario');
        if (tbodyInventario) tbodyInventario.innerHTML = '';
        if (cardsInventario) cardsInventario.innerHTML = '';
        if (inventarioVacio) inventarioVacio.style.display = 'none';
        if (pesoTotalInventarioEl) pesoTotalInventarioEl.textContent = '0.00 KG';
    };

    // Cerrar al hacer click en overlay
    modalInventario.onclick = (e) => {
        if (e.target === modalInventario) cerrarModalInventario();
    };

    const parseJSON = (val) => {
        if (Array.isArray(val)) return val;
        if (typeof val === 'string') {
            try { return JSON.parse(val); } catch { return []; }
        }
        return [];
    };

    // Calcular porcentaje según producto
    function calcularPorcentaje(producto, pesoSalida, pesoEntrada) {
        if (pesoEntrada <= 0) return 0;
        if (producto === 'PECHUGA' || producto === 'PERNIL') {
            return ((pesoSalida - pesoEntrada) / pesoEntrada) * 100;
        } else if (producto === 'ALA HUESO' || producto === 'ALA ESP') {
            return ((pesoSalida - pesoEntrada) / pesoEntrada) * 100;
        }
        return ((pesoSalida - pesoEntrada) / pesoEntrada) * 100;
    }

    // Cargar inventario desde tabla inventario
    window.cargarInventario = async function cargarInventario() {
        try {
            tbodyInventario.innerHTML = '';
            if (cardsInventario) cardsInventario.innerHTML = '';

            const filtroSelect = document.getElementById('filtroProveedorInventario');
            const filtroValor = filtroSelect ? filtroSelect.value : '';
            const filtroFechaEl = document.getElementById('filtroFechaInventario');
            const filtroFechaValor = filtroFechaEl ? filtroFechaEl.value : '';

            console.log('cargarInventario llamado, filtro:', filtroValor, 'fecha:', filtroFechaValor);

            // Cargar proveedores para el filtro
            if (filtroSelect) {
                filtroSelect.innerHTML = '<option value="">Seleccione un proveedor</option>';
                const proveedoresSet = new Set();

                const { data: provs, error: provError } = await window.supabaseClient
                    .from('proveedores')
                    .select('proveedor');
                if (!provError && provs) {
                    provs.forEach(p => { if (p.proveedor) proveedoresSet.add(p.proveedor); });
                }

                const { data: prods, error: prodError } = await window.supabaseClient
                    .from('produccion')
                    .select('proveedor')
                    .not('proveedor', 'is', null);
                if (!prodError && prods) {
                    prods.forEach(p => { if (p.proveedor) proveedoresSet.add(p.proveedor); });
                }

                proveedoresSet.forEach(p => {
                    const option = document.createElement('option');
                    option.value = p;
                    option.textContent = p;
                    filtroSelect.appendChild(option);
                });
                if (filtroValor) filtroSelect.value = filtroValor;
            }

            // Si no hay proveedor Y fecha seleccionados, no mostrar inventario
            if (!filtroValor || !filtroFechaValor) {
                inventarioVacio.style.display = 'none';
                if (tbodyInventario) tbodyInventario.innerHTML = '';
                if (cardsInventario) cardsInventario.innerHTML = '';
                if (pesoTotalInventarioEl) pesoTotalInventarioEl.textContent = '0.00 KG';
                return;
            }

            // Obtener inventario filtrado por proveedor y fecha
            let query = window.supabaseClient
                .from('inventario')
                .select('id, producto, peso, cantidad, bultos, porcentajes, fecha, proveedor, porcentaje_marinado_total, produccion_salida_id')
                .eq('proveedor', filtroValor)
                .order('fecha', { ascending: false });

            if (filtroFechaValor) {
                query = query.eq('fecha', filtroFechaValor);
            }

            const { data, error } = await query;

            console.log('Inventario para proveedor', filtroValor, 'fecha', filtroFechaValor, ':', data, error);

            if (error) throw error;

            if (!data || data.length === 0) {
                inventarioVacio.style.display = 'block';
                return;
            }

            inventarioVacio.style.display = 'none';

            // Mapa de datos por id para uso en edición
            const itemDataMap = {};
            data.forEach(item => { itemDataMap[item.id] = item; });

            // Obtener total_peso_productos de la entrada de producción relacionada (una sola vez al cargar)
            let totalPesoEntradaCache = 0;
            if (data.length > 0) {
                const primerItem = data[0];
                const salidaId = primerItem.produccion_salida_id;
                if (salidaId) {
                    try {
                        const { data: salida, error: salError } = await window.supabaseClient
                            .from('produccion')
                            .select('produccion_entrada_id')
                            .eq('id', salidaId)
                            .single();
                        
                        if (!salError && salida && salida.produccion_entrada_id) {
                            const { data: entrada, error: entError } = await window.supabaseClient
                                .from('produccion')
                                .select('totales_produccion')
                                .eq('id', salida.produccion_entrada_id)
                                .single();
                            
                            if (!entError && entrada && entrada.totales_produccion) {
                                totalPesoEntradaCache = parseFloat(entrada.totales_produccion.total_peso_productos) || 0;
                            }
                        }
                    } catch (e) {
                        console.error('Error obteniendo total_peso_productos:', e);
                    }
                }
            }

            // Función para actualizar peso total y porcentaje total en tiempo real
            function actualizarPesoTotalYPorcTotal() {
                let totalPeso = 0;
                // Sumar todos los pesos: inputs en edición y textos estáticos
                tbodyInventario.querySelectorAll('td[data-id]').forEach(td => {
                    const inp = td.querySelector('.inp-peso-edit');
                    if (inp) {
                        totalPeso += parseFloat(inp.value) || 0;
                    } else {
                        totalPeso += parseFloat(td.textContent.replace(' KG','')) || 0;
                    }
                });
                if (pesoTotalInventarioEl) pesoTotalInventarioEl.textContent = totalPeso.toFixed(2) + ' KG';



            }

            data.forEach(item => {
                const productos = parseJSON(item.producto);
                const pesos = parseJSON(item.peso);
                const cantidades = parseJSON(item.cantidad);
                const bultosArr = parseJSON(item.bultos);
                const porcentajesArr = parseJSON(item.porcentajes);

                // Table row (desktop) - una fila por producto
                productos.forEach((nombre, idx) => {
                    const pesoNum = parseFloat(pesos[idx]) || 0;
                    const cantidadNum = parseFloat(cantidades[idx]) || 0;
                    const bultosNum = parseFloat(bultosArr[idx]) || 0;
                    if (pesoNum <= 0 && bultosNum <= 0) return;

                    const pesoKg = `${pesoNum.toFixed(2)} KG`;
                    const cantidad = cantidadNum.toFixed(2);
                    const bultos = bultosNum.toFixed(2);
                    const porcentaje = porcentajesArr[idx] !== null && porcentajesArr[idx] !== undefined
                        ? (parseFloat(porcentajesArr[idx]) || 0).toFixed(2)
                        : '0.00';

                    const tr = document.createElement('tr');
                    const btnEditar = esAdmin ? `<button class="btn btn-secondary btn-sm btn-editar-peso" data-id="${item.id}" data-idx="${idx}">Editar</button>` : '';
                    tr.innerHTML = `
                        <td><strong>${escapeHtml(nombre)}</strong></td>
                        <td class="text-mono text-primary" data-id="${item.id}" data-idx="${idx}">${pesoKg}</td>
                        <td class="text-center">${bultos}</td>
                        <td class="text-center">${porcentaje}%</td>
                        <td class="text-center">${escapeHtml(item.proveedor || '-')}</td>
                        <td class="text-center">${item.fecha || '-'}</td>
                        <td class="text-center">
                            ${btnEditar}
                            <button class="btn btn-primary btn-sm btn-guardar-peso" data-id="${item.id}" data-idx="${idx}" style="display:none;margin-left:0.25rem;">Guardar</button>
                        </td>
                    `;
                    tbodyInventario.appendChild(tr);
                });
            });

            // Guardar referencia de los pesos por fila para usarla al editar
            const pesosPorFila = {};
            data.forEach(item => {
                const pesos = parseJSON(item.peso);
                item.producto = parseJSON(item.producto);
                item.producto.forEach((_, idx) => {
                    pesosPorFila[`${item.id}-${idx}`] = parseFloat(pesos[idx] || 0);
                });
            });

            const hayFilas = tbodyInventario && tbodyInventario.querySelector('tr');
            if (!hayFilas) {
                if (inventarioVacio) inventarioVacio.style.display = 'block';
                if (pesoTotalInventarioEl) pesoTotalInventarioEl.textContent = '0.00 KG';
                return;
            }

            // Actualizar totales iniciales (usa el cache ya cargado)
            actualizarPesoTotalYPorcTotal();

            // Bind events para editar peso
            tbodyInventario.querySelectorAll('.btn-editar-peso').forEach(btn => {
                btn.addEventListener('click', async function () {
                    const id = this.dataset.id;
                    const idx = parseInt(this.dataset.idx);
                    const tdPeso = document.querySelector(`td[data-id="${id}"][data-idx="${idx}"]`);
                    if (!tdPeso) return;
                    const valorActual = pesosPorFila[`${id}-${idx}`] || 0;
                    
                    // Cargar peso de entrada para cálculo en tiempo real
                    let pesoEntrada = 0;
                    const itemData = itemDataMap[id];
                    if (itemData) {
                        const { data: prodData, error: prodError } = await window.supabaseClient
                            .from('produccion')
                            .select('peso, producto')
                            .eq('proveedor', itemData.proveedor)
                            .eq('fecha_produccion', itemData.fecha)
                            .eq('tipo', 'entrada')
                            .order('fecha_produccion', { ascending: false })
                            .limit(1);
                        if (!prodError && prodData && prodData.length > 0) {
                            const pesosEnt = parseJSON(prodData[0].peso);
                            const prodsEnt = parseJSON(prodData[0].producto);
                            const productosItem = parseJSON(itemData.producto);
                            const productoNombre = productosItem[idx];
                            const idxEnt = prodsEnt.indexOf(productoNombre);
                            if (idxEnt !== -1) {
                                pesoEntrada = parseFloat(pesosEnt[idxEnt]?.valor ?? pesosEnt[idxEnt] ?? 0) || 0;
                            }
                        }
                    }

                    tdPeso.innerHTML = `<input type="number" class="inp-peso-edit" data-id="${id}" data-idx="${idx}" step="0.01" min="0" value="${valorActual.toFixed(2)}"> <span class="porc-tiempo-real" style="font-size:0.75rem;color:var(--text-muted);"></span>`;
                    this.style.display = 'none';
                    const btnGuardar = tdPeso.parentElement.querySelector('.btn-guardar-peso');
                    if (btnGuardar) btnGuardar.style.display = '';
                    const input = tdPeso.querySelector('.inp-peso-edit');
                    const spanPorc = tdPeso.querySelector('.porc-tiempo-real');
                    input.focus();
                    
                    function actualizarPorcTiempoReal() {
                        const np = parseFloat(input.value) || 0;
                        if (pesoEntrada > 0) {
                            const pct = ((np - pesoEntrada) / pesoEntrada) * 100;
                            spanPorc.textContent = `(${pct.toFixed(2)}%)`;
                        } else {
                            spanPorc.textContent = '(sin entrada)';
                        }
                        actualizarPesoTotalYPorcTotal();
                    }
                    input.addEventListener('input', actualizarPorcTiempoReal);
                    actualizarPorcTiempoReal();
                });
            });

            // Bind events para guardar peso
            tbodyInventario.querySelectorAll('.btn-guardar-peso').forEach(btn => {
                btn.addEventListener('click', async function () {
                    const id = this.dataset.id;
                    const idx = parseInt(this.dataset.idx);
                    const input = document.querySelector(`.inp-peso-edit[data-id="${id}"][data-idx="${idx}"]`);
                    if (!input) return;
                    const nuevoPeso = parseFloat(input.value) || 0;

                    // Obtener datos actuales del item
                    const { data: itemData, error: itemError } = await window.supabaseClient
                        .from('inventario')
                        .select('producto, peso, porcentajes, proveedor, fecha, porcentaje_marinado_total, produccion_salida_id')
                        .eq('id', id)
                        .single();
                    if (itemError) throw itemError;

                    const productos = parseJSON(itemData.producto);
                    const pesos = parseJSON(itemData.peso);
                    const porcentajes = parseJSON(itemData.porcentajes);

                    // Obtener peso de entrada para calcular porcentaje
                    let pesoEntrada = 0;
                    // Buscar la entrada más reciente para este proveedor (sin filtro de fecha estricto)
                    const { data: prodData, error: prodError } = await window.supabaseClient
                        .from('produccion')
                        .select('peso, producto, fecha_produccion')
                        .eq('proveedor', itemData.proveedor)
                        .eq('tipo', 'entrada')
                        .order('fecha_produccion', { ascending: false })
                        .limit(1);
                    console.log('Buscando entrada para proveedor', itemData.proveedor, ':', prodData, prodError);
                    if (!prodError && prodData && prodData.length > 0) {
                        const pesosEnt = parseJSON(prodData[0].peso);
                        const prodsEnt = parseJSON(prodData[0].producto);
                        console.log('Pesos entrada:', pesosEnt, 'Productos entrada:', prodsEnt, 'Producto buscado:', productos[idx]);
                        const idxEnt = prodsEnt.indexOf(productos[idx]);
                        if (idxEnt !== -1) {
                            pesoEntrada = parseFloat(pesosEnt[idxEnt]?.valor ?? pesosEnt[idxEnt] ?? 0) || 0;
                            console.log('Peso entrada encontrado:', pesoEntrada, 'en índice', idxEnt);
                        } else {
                            console.log('Producto no encontrado en entrada, prodsEnt:', prodsEnt);
                        }
                    }

                    // Calcular nuevo porcentaje
                    const nuevoPorcentaje = pesoEntrada > 0 ? ((nuevoPeso - pesoEntrada) / pesoEntrada) * 100 : 0;
                    console.log('Nuevo peso:', nuevoPeso, 'Peso entrada:', pesoEntrada, 'Porcentaje:', nuevoPorcentaje);

                    // Actualizar arrays
                    pesos[idx] = nuevoPeso;
                    porcentajes[idx] = parseFloat(nuevoPorcentaje.toFixed(2));

                    // Calcular peso total nuevo del inventario
                    const pesoTotalInv = pesos.reduce((acc, p) => acc + p, 0);

                    // Obtener total_peso_productos de la entrada de producción relacionada para calcular porcentaje_marinado_total
                    let totalPesoEntrada = 0;
                    const salidaId = itemData.produccion_salida_id;
                    if (salidaId) {
                        try {
                            // 1. Obtener la salida para conseguir produccion_entrada_id
                            const { data: salida, error: salError } = await window.supabaseClient
                                .from('produccion')
                                .select('produccion_entrada_id')
                                .eq('id', salidaId)
                                .single();
                            
                            if (!salError && salida && salida.produccion_entrada_id) {
                                // 2. Obtener la entrada para conseguir totales_produccion.total_peso_productos
                                const { data: entrada, error: entError } = await window.supabaseClient
                                    .from('produccion')
                                    .select('totales_produccion')
                                    .eq('id', salida.produccion_entrada_id)
                                    .single();
                                
                                if (!entError && entrada && entrada.totales_produccion) {
                                    totalPesoEntrada = parseFloat(entrada.totales_produccion.total_peso_productos) || 0;
                                }
                            }
                        } catch (e) {
                            console.error('Error obteniendo total_peso_productos para guardar:', e);
                        }
                    }

                    const porcentajeMarinadoTotalInv = totalPesoEntrada > 0 
                        ? ((pesoTotalInv - totalPesoEntrada) / totalPesoEntrada) * 100 
                        : 0;

                    // Actualizar en BD
                    const { error: updError } = await window.supabaseClient
                        .from('inventario')
                        .update({
                            peso: pesos,
                            porcentajes: porcentajes,
                            peso_total: parseFloat(pesoTotalInv.toFixed(2)),
                            porcentaje_marinado_total: parseFloat(porcentajeMarinadoTotalInv.toFixed(2))
                        })
                        .eq('id', id);

                    if (updError) throw updError;

                    // También actualizar la salida de producción asociada usando produccion_salida_id
                    try {
                        const salidaId = itemData.produccion_salida_id;
                        if (salidaId) {
                            const { data: salida, error: salError } = await window.supabaseClient
                                .from('produccion')
                                .select('id, producto, peso, totales_produccion, tipo, produccion_entrada_id')
                                .eq('id', salidaId)
                                .single();

                            if (!salError && salida) {
                                const prodsSalida = parseJSON(salida.producto);
                                const pesosSalida = parseJSON(salida.peso);
                                const idxProd = prodsSalida.indexOf(productos[idx]);
                                if (idxProd !== -1) {
                                    // Actualizar peso del producto en la salida
                                    pesosSalida[idxProd] = { nombre: productos[idx], valor: nuevoPeso };
                                    
                                    // Calcular peso total nuevo de la salida (suma de todos los productos)
                                    const pesoTotalNuevo = pesosSalida.reduce((acc, p) => acc + (parseFloat(p.valor) || 0), 0);
                                    
                                    // Obtener total_peso_productos de la entrada (ya guardado en totales_produccion de la entrada)
                                    let totalPesoEntrada = 0;
                                    if (salida.produccion_entrada_id) {
                                        const { data: entrada, error: entError } = await window.supabaseClient
                                            .from('produccion')
                                            .select('totales_produccion')
                                            .eq('id', salida.produccion_entrada_id)
                                            .single();
                                        if (!entError && entrada && entrada.totales_produccion) {
                                            totalPesoEntrada = parseFloat(entrada.totales_produccion.total_peso_productos) || 0;
                                        }
                                    }
                                    
                                    // Calcular porcentaje marinado total consistente: (peso total nuevo - total peso productos entrada) / total peso productos entrada
                                    const porcTotal = totalPesoEntrada > 0 
                                        ? ((pesoTotalNuevo - totalPesoEntrada) / totalPesoEntrada) * 100 
                                        : 0;
                                    
                                    // Para el porcentaje individual del producto, usar la misma base (total_peso_productos de entrada)
                                    // pero distribuir proporcionalmente o usar el cálculo por producto si se prefiere
                                    // Aquí usamos el cálculo por producto basado en su peso de entrada individual
                                    let porcProd = 0;
                                    if (salida.produccion_entrada_id) {
                                        const { data: entData } = await window.supabaseClient
                                            .from('produccion')
                                            .select('peso, producto')
                                            .eq('id', salida.produccion_entrada_id)
                                            .single();
                                        if (entData) {
                                            const pesosEnt = parseJSON(entData.peso);
                                            const prodsEnt = parseJSON(entData.producto);
                                            const idxEnt = prodsEnt.indexOf(productos[idx]);
                                            if (idxEnt !== -1) {
                                                const pesoEnt = parseFloat(pesosEnt[idxEnt]?.valor ?? pesosEnt[idxEnt] ?? 0) || 0;
                                                if (pesoEnt > 0) {
                                                    porcProd = ((nuevoPeso - pesoEnt) / pesoEnt) * 100;
                                                }
                                            }
                                        }
                                    }

                                    // Actualizar totales_produccion de la salida
                                    const totales = salida.totales_produccion || {};
                                    totales.porcentaje_marinado = totales.porcentaje_marinado || {};
                                    totales.porcentaje_marinado[productos[idx]] = parseFloat(porcProd.toFixed(2));
                                    totales.porcentaje_marinado_total = parseFloat(porcTotal.toFixed(2));
                                    totales.total_peso_productos = parseFloat(pesoTotalNuevo.toFixed(2));

                                    const { error: updSalError } = await window.supabaseClient
                                        .from('produccion')
                                        .update({
                                            peso: pesosSalida,
                                            totales_produccion: totales
                                        })
                                        .eq('id', salidaId);

                                    if (updSalError) throw updSalError;
                                }
                            }
                        }
                    } catch (e) {
                        console.error('Error actualizando salida asociada:', e);
                    }

                    mostrarExito('Peso y porcentaje actualizados');
                    await cargarInventario();
                });
            });

            // Bind events para editar peso
            tbodyInventario.querySelectorAll('.btn-editar-peso').forEach(btn => {
                btn.addEventListener('click', async function () {
                    const id = this.dataset.id;
                    const idx = parseInt(this.dataset.idx);
                    const tdPeso = document.querySelector(`td[data-id="${id}"][data-idx="${idx}"]`);
                    if (!tdPeso) return;
                    const valorActual = pesosPorFila[`${id}-${idx}`] || 0;
                    
                    // Cargar peso de entrada para cálculo en tiempo real
                    let pesoEntrada = 0;
                    const itemData = itemDataMap[id];
                    if (itemData) {
                        const { data: prodData, error: prodError } = await window.supabaseClient
                            .from('produccion')
                            .select('peso, producto')
                            .eq('proveedor', itemData.proveedor)
                            .eq('fecha_produccion', itemData.fecha)
                            .eq('tipo', 'entrada')
                            .order('fecha_produccion', { ascending: false })
                            .limit(1);
                        if (!prodError && prodData && prodData.length > 0) {
                            const pesosEnt = parseJSON(prodData[0].peso);
                            const prodsEnt = parseJSON(prodData[0].producto);
                            const productosItem = parseJSON(itemData.producto);
                            const productoNombre = productosItem[idx];
                            const idxEnt = prodsEnt.indexOf(productoNombre);
                            if (idxEnt !== -1) {
                                pesoEntrada = parseFloat(pesosEnt[idxEnt]?.valor ?? pesosEnt[idxEnt] ?? 0) || 0;
                            }
                        }
                    }

                    tdPeso.innerHTML = `<input type="number" class="inp-peso-edit" data-id="${id}" data-idx="${idx}" step="0.01" min="0" value="${valorActual.toFixed(2)}"> <span class="porc-tiempo-real" style="font-size:0.75rem;color:var(--text-muted);"></span>`;
                    this.style.display = 'none';
                    const btnGuardar = tdPeso.parentElement.querySelector('.btn-guardar-peso');
                    if (btnGuardar) btnGuardar.style.display = '';
                    const input = tdPeso.querySelector('.inp-peso-edit');
                    const spanPorc = tdPeso.querySelector('.porc-tiempo-real');
                    input.focus();
                    
                    function actualizarPorcTiempoReal() {
                        const np = parseFloat(input.value) || 0;
                        if (pesoEntrada > 0) {
                            const pct = ((np - pesoEntrada) / pesoEntrada) * 100;
                            spanPorc.textContent = `(${pct.toFixed(2)}%)`;
                        } else {
                            spanPorc.textContent = '(sin entrada)';
                        }
                        actualizarPesoTotalYPorcTotal();
                    }
                    input.addEventListener('input', actualizarPorcTiempoReal);
                    actualizarPorcTiempoReal();
                });
            });

            // Bind events para guardar peso
            tbodyInventario.querySelectorAll('.btn-guardar-peso').forEach(btn => {
                btn.addEventListener('click', async function () {
                    const id = this.dataset.id;
                    const idx = parseInt(this.dataset.idx);
                    const input = document.querySelector(`.inp-peso-edit[data-id="${id}"][data-idx="${idx}"]`);
                    if (!input) return;
                    const nuevoPeso = parseFloat(input.value) || 0;

                    // Obtener datos actuales del item
                    const { data: itemData, error: itemError } = await window.supabaseClient
                        .from('inventario')
                        .select('producto, peso, porcentajes, proveedor, fecha, porcentaje_marinado_total, produccion_salida_id')
                        .eq('id', id)
                        .single();
                    if (itemError) throw itemError;

                    const productos = parseJSON(itemData.producto);
                    const pesos = parseJSON(itemData.peso);
                    const porcentajes = parseJSON(itemData.porcentajes);

                    // Obtener peso de entrada para calcular porcentaje
                    let pesoEntrada = 0;
                    // Buscar la entrada más reciente para este proveedor (sin filtro de fecha estricto)
                    const { data: prodData, error: prodError } = await window.supabaseClient
                        .from('produccion')
                        .select('peso, producto, fecha_produccion')
                        .eq('proveedor', itemData.proveedor)
                        .eq('tipo', 'entrada')
                        .order('fecha_produccion', { ascending: false })
                        .limit(1);
                    console.log('Buscando entrada para proveedor', itemData.proveedor, ':', prodData, prodError);
                    if (!prodError && prodData && prodData.length > 0) {
                        const pesosEnt = parseJSON(prodData[0].peso);
                        const prodsEnt = parseJSON(prodData[0].producto);
                        console.log('Pesos entrada:', pesosEnt, 'Productos entrada:', prodsEnt, 'Producto buscado:', productos[idx]);
                        const idxEnt = prodsEnt.indexOf(productos[idx]);
                        if (idxEnt !== -1) {
                            pesoEntrada = parseFloat(pesosEnt[idxEnt]?.valor ?? pesosEnt[idxEnt] ?? 0) || 0;
                            console.log('Peso entrada encontrado:', pesoEntrada, 'en índice', idxEnt);
                        } else {
                            console.log('Producto no encontrado en entrada, prodsEnt:', prodsEnt);
                        }
                    }

                    // Calcular nuevo porcentaje
                    const nuevoPorcentaje = pesoEntrada > 0 ? ((nuevoPeso - pesoEntrada) / pesoEntrada) * 100 : 0;
                    console.log('Nuevo peso:', nuevoPeso, 'Peso entrada:', pesoEntrada, 'Porcentaje:', nuevoPorcentaje);

                    // Actualizar arrays
                    pesos[idx] = nuevoPeso;
                    porcentajes[idx] = parseFloat(nuevoPorcentaje.toFixed(2));

                    // Calcular peso total nuevo del inventario
                    const pesoTotalInv = pesos.reduce((acc, p) => acc + p, 0);

                    // Obtener total_peso_productos de la entrada de producción relacionada para calcular porcentaje_marinado_total
                    let totalPesoEntrada = 0;
                    const salidaId = itemData.produccion_salida_id;
                    if (salidaId) {
                        try {
                            // 1. Obtener la salida para conseguir produccion_entrada_id
                            const { data: salida, error: salError } = await window.supabaseClient
                                .from('produccion')
                                .select('produccion_entrada_id')
                                .eq('id', salidaId)
                                .single();
                            
                            if (!salError && salida && salida.produccion_entrada_id) {
                                // 2. Obtener la entrada para conseguir totales_produccion.total_peso_productos
                                const { data: entrada, error: entError } = await window.supabaseClient
                                    .from('produccion')
                                    .select('totales_produccion')
                                    .eq('id', salida.produccion_entrada_id)
                                    .single();
                                
                                if (!entError && entrada && entrada.totales_produccion) {
                                    totalPesoEntrada = parseFloat(entrada.totales_produccion.total_peso_productos) || 0;
                                }
                            }
                        } catch (e) {
                            console.error('Error obteniendo total_peso_productos para guardar:', e);
                        }
                    }

                    const porcentajeMarinadoTotalInv = totalPesoEntrada > 0 
                        ? ((pesoTotalInv - totalPesoEntrada) / totalPesoEntrada) * 100 
                        : 0;

                    // Actualizar en BD
                    const { error: updError } = await window.supabaseClient
                        .from('inventario')
                        .update({
                            peso: pesos,
                            porcentajes: porcentajes,
                            peso_total: parseFloat(pesoTotalInv.toFixed(2)),
                            porcentaje_marinado_total: parseFloat(porcentajeMarinadoTotalInv.toFixed(2))
                        })
                        .eq('id', id);

                    if (updError) throw updError;

                    // También actualizar la salida de producción asociada usando produccion_salida_id
                    try {
                        const salidaId = itemData.produccion_salida_id;
                        if (salidaId) {
                            const { data: salida, error: salError } = await window.supabaseClient
                                .from('produccion')
                                .select('id, producto, peso, totales_produccion, tipo, produccion_entrada_id')
                                .eq('id', salidaId)
                                .single();

                            if (!salError && salida) {
                                const prodsSalida = parseJSON(salida.producto);
                                const pesosSalida = parseJSON(salida.peso);
                                const idxProd = prodsSalida.indexOf(productos[idx]);
                                if (idxProd !== -1) {
                                    // Actualizar peso del producto en la salida
                                    pesosSalida[idxProd] = { nombre: productos[idx], valor: nuevoPeso };
                                    
                                    // Calcular peso total nuevo de la salida (suma de todos los productos)
                                    const pesoTotalNuevo = pesosSalida.reduce((acc, p) => acc + (parseFloat(p.valor) || 0), 0);
                                    
                                    // Obtener total_peso_productos de la entrada (ya guardado en totales_produccion de la entrada)
                                    let totalPesoEntrada = 0;
                                    if (salida.produccion_entrada_id) {
                                        const { data: entrada, error: entError } = await window.supabaseClient
                                            .from('produccion')
                                            .select('totales_produccion')
                                            .eq('id', salida.produccion_entrada_id)
                                            .single();
                                        if (!entError && entrada && entrada.totales_produccion) {
                                            totalPesoEntrada = parseFloat(entrada.totales_produccion.total_peso_productos) || 0;
                                        }
                                    }
                                    
                                    // Calcular porcentaje marinado total consistente: (peso total nuevo - total peso productos entrada) / total peso productos entrada
                                    const porcTotal = totalPesoEntrada > 0 
                                        ? ((pesoTotalNuevo - totalPesoEntrada) / totalPesoEntrada) * 100 
                                        : 0;
                                    
                                    // Para el porcentaje individual del producto, usar la misma base (total_peso_productos de entrada)
                                    // pero distribuir proporcionalmente o usar el cálculo por producto si se prefiere
                                    // Aquí usamos el cálculo por producto basado en su peso de entrada individual
                                    let porcProd = 0;
                                    if (salida.produccion_entrada_id) {
                                        const { data: entData } = await window.supabaseClient
                                            .from('produccion')
                                            .select('peso, producto')
                                            .eq('id', salida.produccion_entrada_id)
                                            .single();
                                        if (entData) {
                                            const pesosEnt = parseJSON(entData.peso);
                                            const prodsEnt = parseJSON(entData.producto);
                                            const idxEnt = prodsEnt.indexOf(productos[idx]);
                                            if (idxEnt !== -1) {
                                                const pesoEnt = parseFloat(pesosEnt[idxEnt]?.valor ?? pesosEnt[idxEnt] ?? 0) || 0;
                                                if (pesoEnt > 0) {
                                                    porcProd = ((nuevoPeso - pesoEnt) / pesoEnt) * 100;
                                                }
                                            }
                                        }
                                    }

                                    // Actualizar totales_produccion de la salida
                                    const totales = salida.totales_produccion || {};
                                    totales.porcentaje_marinado = totales.porcentaje_marinado || {};
                                    totales.porcentaje_marinado[productos[idx]] = parseFloat(porcProd.toFixed(2));
                                    totales.porcentaje_marinado_total = parseFloat(porcTotal.toFixed(2));
                                    totales.total_peso_productos = parseFloat(pesoTotalNuevo.toFixed(2));

                                    const { error: updSalError } = await window.supabaseClient
                                        .from('produccion')
                                        .update({
                                            peso: pesosSalida,
                                            totales_produccion: totales
                                        })
                                        .eq('id', salidaId);

                                    if (updSalError) throw updSalError;
                                }
                            }
                        }
                    } catch (e) {
                        console.error('Error actualizando salida asociada:', e);
                    }

                    mostrarExito('Peso y porcentaje actualizados');
                    await cargarInventario();
                });
            });

            // Mostrar peso total y porcentaje total inicial
            actualizarPesoTotalYPorcTotal();
        } catch (error) {
            console.error('Error cargando inventario:', error);
            mostrarError('Error al cargar inventario');
        }
    }

    // Exponer globalmente
    window.cerrarModalInventario = cerrarModalInventario;
});

// Utilidades locales
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function formatearMoneda(valor) {
    return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(valor || 0);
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

// ===== ELIMINAR INVENTARIO EN CASCADA =====
// Inventario -> Salida produccion (via produccion_salida_id) -> Entrada produccion (via produccion_entrada_id)
window.eliminarInventario = async function(id) {
    if (!confirm('¿Eliminar este registro de inventario? Se eliminará en cascada: Inventario → Salida de producción → Entrada de producción.')) return;
    
    try {
        // 1. Obtener el inventario para conseguir produccion_salida_id
        const { data: inventario, error: invError } = await window.supabaseClient
            .from('inventario')
            .select('produccion_salida_id')
            .eq('id', id)
            .single();
        
        if (invError) throw invError;
        
        // 2. Eliminar el inventario
        const { error: delInvError } = await window.supabaseClient
            .from('inventario')
            .delete()
            .eq('id', id);
        
        if (delInvError) throw delInvError;
        
        // 3. Si tiene salida asociada, eliminarla y su entrada
        if (inventario?.produccion_salida_id) {
            const salidaId = inventario.produccion_salida_id;
            
            // 3a. Obtener la salida para conseguir produccion_entrada_id
            const { data: salida, error: salError } = await window.supabaseClient
                .from('produccion')
                .select('produccion_entrada_id')
                .eq('id', salidaId)
                .single();
            
            if (!salError && salida) {
                // 3b. Eliminar la salida
                const { error: delSalError } = await window.supabaseClient
                    .from('produccion')
                    .delete()
                    .eq('id', salidaId);
                
                if (delSalError) throw delSalError;
                
                // 3c. Si tiene entrada asociada, eliminarla también
                if (salida.produccion_entrada_id) {
                    const { error: delEntError } = await window.supabaseClient
                        .from('produccion')
                        .delete()
                        .eq('id', salida.produccion_entrada_id);
                    
                    if (delEntError) throw delEntError;
                }
            }
        }
        
        mostrarExito('Inventario y registros asociados eliminados correctamente');
        await cargarInventario();
    } catch (error) {
        console.error('Error eliminando inventario:', error);
        mostrarError('Error al eliminar inventario');
    }
};

// ===== ELIMINAR TODO EL INVENTARIO EN CASCADA =====
window.eliminarTodoInventario = async function() {
    if (!confirm('¿Estás seguro de que deseas borrar TODO el inventario? Esta acción eliminará todos los registros de inventario, salidas de producción y entradas de producción asociadas. No se puede deshacer.')) return;
    
    try {
        // 1. Obtener todos los registros de inventario para obtener sus produccion_salida_id
        const { data: inventario, error: invError } = await window.supabaseClient
            .from('inventario')
            .select('id, produccion_salida_id');
        
        if (invError) throw invError;
        
        if (!inventario || inventario.length === 0) {
            mostrarExito('No hay inventario que eliminar');
            await cargarInventario();
            return;
        }
        
        // 2. Recopilar IDs de salidas y entradas a eliminar (cascada)
        const salidasIds = [];
        const entradasIds = new Set();
        
        for (const item of inventario) {
            if (item.produccion_salida_id) {
                salidasIds.push(item.produccion_salida_id);
                
                // Obtener la salida para conseguir produccion_entrada_id
                const { data: salida, error: salError } = await window.supabaseClient
                    .from('produccion')
                    .select('produccion_entrada_id')
                    .eq('id', item.produccion_salida_id)
                    .single();
                
                if (!salError && salida && salida.produccion_entrada_id) {
                    entradasIds.add(salida.produccion_entrada_id);
                }
            }
        }
        
        // 3. Eliminar todo el inventario PRIMERO (para liberar las FK)
        const { error: delInvError } = await window.supabaseClient
            .from('inventario')
            .delete()
            .neq('id', 0); // Eliminar todos (id > 0)
        
        if (delInvError) throw delInvError;
        
        // 4. Eliminar salidas de producción
        for (const salidaId of salidasIds) {
            const { error: delSalError } = await window.supabaseClient
                .from('produccion')
                .delete()
                .eq('id', salidaId);
            
            if (delSalError) throw delSalError;
        }
        
        // 5. Eliminar entradas de producción
        for (const entradaId of entradasIds) {
            const { error: delEntError } = await window.supabaseClient
                .from('produccion')
                .delete()
                .eq('id', entradaId);
            
            if (delEntError) throw delEntError;
        }
        
        mostrarExito('Todo el inventario y sus registros asociados han sido eliminados correctamente');
        await cargarInventario();
    } catch (error) {
        console.error('Error eliminando todo el inventario:', error);
        mostrarError('Error al eliminar todo el inventario');
    }
};
