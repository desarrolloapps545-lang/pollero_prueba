// Productos functionality for Pollero app
document.addEventListener('DOMContentLoaded', async () => {
    const btnProductos = document.getElementById('btnProductos');
    const modalProductos = document.getElementById('modalProductos');
    const tbodyProductos = document.getElementById('tbodyProductos');

    if (!btnProductos || !modalProductos || !tbodyProductos) return;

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
                               inputmode="decimal" placeholder="0.00">
                    </td>
                    <td>
                        <button class="btn btn-primary btn-sm" onclick="guardarPrecio('${p.id}')" title="Guardar">💾</button>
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
document.addEventListener('DOMContentLoaded', () => {
    const btnVerInventario = document.getElementById('btnVerInventario');
    const modalInventario = document.getElementById('modalInventario');
    const tbodyInventario = document.getElementById('tbodyInventario');
    const cardsInventario = document.getElementById('cardsInventario');
    const inventarioVacio = document.getElementById('inventarioVacio');

    if (!btnVerInventario || !modalInventario || !tbodyInventario) return;

    // Abrir modal y cargar inventario
    btnVerInventario.addEventListener('click', async () => {
        await cargarInventario();
        modalInventario.classList.add('show');
        document.body.style.overflow = 'hidden';
    });

    // Filtrar inventario por proveedor al cambiar el select
    const filtroSelect = document.getElementById('filtroProveedorInventario');
    if (filtroSelect) {
        filtroSelect.addEventListener('change', async () => {
            await cargarInventario();
        });
    }

    // Cerrar modal
    window.cerrarModalInventario = function cerrarModalInventario() {
        modalInventario.classList.remove('show');
        document.body.style.overflow = '';
    };

    // Cerrar al hacer click en overlay
    modalInventario.onclick = (e) => {
        if (e.target === modalInventario) cerrarModalInventario();
    };

    // Cargar inventario desde tabla inventario
    async function cargarInventario() {
        try {
            tbodyInventario.innerHTML = '';
            if (cardsInventario) cardsInventario.innerHTML = '';

            const filtroSelect = document.getElementById('filtroProveedorInventario');
            const filtroValor = filtroSelect ? filtroSelect.value : '';

            console.log('cargarInventario llamado, filtro:', filtroValor);

            // Cargar proveedores para el filtro (siempre refrescar desde ambas tablas)
            if (filtroSelect) {
                filtroSelect.innerHTML = '<option value="">Seleccione un proveedor</option>';
                const proveedoresSet = new Set();

                // Obtener de la tabla proveedores
                const { data: provs, error: provError } = await window.supabaseClient
                    .from('proveedores')
                    .select('proveedor');
                console.log('Proveedores de tabla proveedores:', provs, provError);
                if (!provError && provs) {
                    provs.forEach(p => { if (p.proveedor) proveedoresSet.add(p.proveedor); });
                }

                // Obtener de produccion (entradas registradas con proveedor)
                const { data: prods, error: prodError } = await window.supabaseClient
                    .from('produccion')
                    .select('proveedor')
                    .not('proveedor', 'is', null);
                console.log('Proveedores de tabla produccion:', prods, prodError);
                if (!prodError && prods) {
                    prods.forEach(p => { if (p.proveedor) proveedoresSet.add(p.proveedor); });
                }

                console.log('Proveedores únicos:', proveedoresSet);

                proveedoresSet.forEach(p => {
                    const option = document.createElement('option');
                    option.value = p;
                    option.textContent = p;
                    filtroSelect.appendChild(option);
                });
                // Mantener el proveedor seleccionado
                if (filtroValor) filtroSelect.value = filtroValor;
            }

            // Si no hay proveedor seleccionado, no mostrar inventario
            if (!filtroValor) {
                inventarioVacio.style.display = 'none';
                return;
            }

            // Obtener inventario filtrado por proveedor
            const { data, error } = await window.supabaseClient
                .from('inventario')
                .select('producto, peso, cantidad, bultos, proveedor')
                .eq('proveedor', filtroValor)
                .order('producto', { ascending: true });

            console.log('Inventario para proveedor', filtroValor, ':', data, error);

            if (error) throw error;

            if (!data || data.length === 0) {
                inventarioVacio.style.display = 'block';
                return;
            }

            inventarioVacio.style.display = 'none';

            data.forEach(item => {
                // Parsear arrays JSONB
                const parseJSON = (val) => {
                    if (Array.isArray(val)) return val;
                    if (typeof val === 'string') {
                        try { return JSON.parse(val); } catch { return []; }
                    }
                    return [];
                };
                const productos = parseJSON(item.producto);
                const pesos = parseJSON(item.peso);
                const cantidades = parseJSON(item.cantidad);
                const bultosArr = parseJSON(item.bultos);

                // Table row (desktop) - una fila por producto
                productos.forEach((nombre, idx) => {
                    const pesoKg = pesos[idx] !== null && pesos[idx] !== undefined
                        ? `${parseFloat(pesos[idx]).toFixed(2)} KG`
                        : '0.00 KG';
                    const cantidad = cantidades[idx] !== null && cantidades[idx] !== undefined
                        ? parseFloat(cantidades[idx]).toFixed(2)
                        : '0';
                    const bultos = bultosArr[idx] !== null && bultosArr[idx] !== undefined
                        ? parseFloat(bultosArr[idx]).toFixed(2)
                        : '0';

                    const tr = document.createElement('tr');
                    tr.innerHTML = `
                        <td><strong>${escapeHtml(nombre)}</strong></td>
                        <td class="text-mono text-primary">${pesoKg}</td>
                        <td class="text-center">${bultos}</td>
                        <td class="text-center">${escapeHtml(item.proveedor || '-')}</td>
                    `;
                    tbodyInventario.appendChild(tr);
                });

                // Card (mobile) - una card por producto
                if (cardsInventario) {
                    productos.forEach((nombre, idx) => {
                        const pesoKg = pesos[idx] !== null && pesos[idx] !== undefined
                            ? `${parseFloat(pesos[idx]).toFixed(2)} KG`
                            : '0.00 KG';
                        const cantidad = cantidades[idx] !== null && cantidades[idx] !== undefined
                            ? parseFloat(cantidades[idx]).toFixed(2)
                            : '0';
                        const bultos = bultosArr[idx] !== null && bultosArr[idx] !== undefined
                            ? parseFloat(bultosArr[idx]).toFixed(2)
                            : '0';

                        const card = document.createElement('div');
                        card.className = 'data-card';
                        card.setAttribute('role', 'listitem');
                        card.innerHTML = `
                            <div class="data-card-header">
                                <span class="data-card-title">${escapeHtml(nombre)}</span>
                            </div>
                            <div class="data-card-body">
                                <div class="data-card-field">
                                    <span class="data-card-field-label">Peso</span>
                                    <span class="data-card-field-value text-mono text-primary">${pesoKg}</span>
                                </div>
                                <div class="data-card-field">
                                    <span class="data-card-field-label">Bultos</span>
                                    <span class="data-card-field-value">${bultos}</span>
                                </div>
                                <div class="data-card-field">
                                    <span class="data-card-field-label">Proveedor</span>
                                    <span class="data-card-field-value">${escapeHtml(item.proveedor || '-')}</span>
                                </div>
                            </div>
                        `;
                        cardsInventario.appendChild(card);
                    });
                }
            });
        } catch (error) {
            console.error('Error cargando inventario:', error);
            mostrarError('Error al cargar inventario');
            inventarioVacio.style.display = 'block';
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
