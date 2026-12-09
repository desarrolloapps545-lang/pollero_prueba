// Kardex functionality for Pollero app
document.addEventListener('DOMContentLoaded', async () => {
    // Verificar sesión y permisos
    const usuario = await window.protegerPagina('kardex');
    
    if (!usuario) return;
    
    // Mostrar nombre del usuario
    document.getElementById('userName').textContent = usuario.nombre;
    if (document.getElementById('sidebarUserName')) {
        document.getElementById('sidebarUserName').textContent = usuario.nombre;
        document.getElementById('sidebarUserRol').textContent = usuario.rol;
    }
    
    const esAdmin = window.esAdministrador(usuario);
    
    // Cargar kardex
    await cargarKardex();
    await cargarProductosFiltro();
    
    // Event listeners
    const logoutBtn = document.getElementById('logoutBtn');
    const sidebarLogoutBtn = document.getElementById('sidebarLogoutBtn');
    
    const handleLogout = async () => {
        await window.supabaseClient.auth.signOut();
        window.location.href = 'index.html';
    };
    
    if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);
    if (sidebarLogoutBtn) sidebarLogoutBtn.addEventListener('click', handleLogout);
    
    // Botón exportar - solo administradores
    const btnExportar = document.getElementById('btnExportarKardex');
    if (esAdmin && btnExportar) {
        btnExportar.addEventListener('click', exportarKardex);
    } else if (btnExportar) {
        btnExportar.style.display = 'none';
    }
    
    // Filtros
    document.getElementById('searchKardex').addEventListener('input', debounce(() => {
        paginaActual = 1;
        cargarKardex();
    }, 300));
    
    document.getElementById('filterItemKardex').addEventListener('change', () => {
        paginaActual = 1;
        cargarKardex();
    });
    
    document.getElementById('filterTipoKardex').addEventListener('change', () => {
        paginaActual = 1;
        cargarKardex();
    });
    
    document.getElementById('filterFechaInicioKardex').addEventListener('change', () => {
        paginaActual = 1;
        cargarKardex();
    });
    
    document.getElementById('filterFechaFinKardex').addEventListener('change', () => {
        paginaActual = 1;
        cargarKardex();
    });
    
    // Marcar item activo en navegación
    document.querySelectorAll('.nav-item, .sidebar-nav-item').forEach(item => {
        if (item.dataset.page === 'kardex') {
            item.classList.add('active');
        } else {
            item.classList.remove('active');
        }
    });
});

// Variables globales
let paginaActual = 1;
const movimientosPorPagina = 20;
let totalMovimientos = 0;

// Cargar productos para filtro
async function cargarProductosFiltro() {
    try {
        const { data, error } = await window.supabaseClient
            .from('inventario')
            .select('id, codigo, nombre')
            .order('nombre');
        
        if (error) throw error;
        
        const select = document.getElementById('filterItemKardex');
        if (select) {
            data?.forEach(item => {
                const option = document.createElement('option');
                option.value = item.id;
                option.textContent = `${item.codigo} - ${item.nombre}`;
                select.appendChild(option);
            });
        }
        
    } catch (error) {
        console.error('Error cargando productos:', error);
    }
}

// Cargar kardex
async function cargarKardex() {
    const search = document.getElementById('searchKardex').value;
    const itemId = document.getElementById('filterItemKardex').value;
    const tipo = document.getElementById('filterTipoKardex').value;
    const fechaInicio = document.getElementById('filterFechaInicioKardex').value;
    const fechaFin = document.getElementById('filterFechaFinKardex').value;
    
    try {
        let query = window.supabaseClient
            .from('kardex')
            .select(`
                id, fecha, tipo, cantidad, motivo, observaciones, stock_anterior, stock_nuevo,
                inventario:codigo, inventario:nombre, inventario:unidad_medida,
                usuarios:nombre
            `, { count: 'exact' })
            .order('fecha', { ascending: false })
            .range((paginaActual - 1) * movimientosPorPagina, paginaActual * movimientosPorPagina - 1);
        
        if (search) {
            query = query.or(`motivo.ilike.%${search}%,observaciones.ilike.%${search}%,inventario.codigo.ilike.%${search}%,inventario.nombre.ilike.%${search}%`);
        }
        
        if (itemId) {
            query = query.eq('item_id', itemId);
        }
        
        if (tipo) {
            query = query.eq('tipo', tipo);
        }
        
        if (fechaInicio) {
            query = query.gte('fecha', fechaInicio);
        }
        
        if (fechaFin) {
            const fin = new Date(fechaFin);
            fin.setHours(23, 59, 59);
            query = query.lte('fecha', fin.toISOString());
        }
        
        const { data, error, count } = await query;
        
        if (error) throw error;
        
        totalMovimientos = count || 0;
        renderCardsKardex(data || []);
        renderTableKardex(data || []);
        renderPaginacionKardex();
        
    } catch (error) {
        console.error('Error cargando kardex:', error);
        mostrarError('Error al cargar kardex');
    }
}

// Renderizar CARDS (Mobile)
function renderCardsKardex(movimientos) {
    const container = document.getElementById('cardsKardex');
    if (!container) return;
    
    container.innerHTML = '';
    
    if (movimientos.length === 0) {
        container.innerHTML = `
            <div class="data-card" style="text-align: center; padding: 2rem; color: var(--text-secondary);">
                No hay movimientos registrados
            </div>
        `;
        return;
    }
    
    movimientos.forEach(mov => {
        const card = document.createElement('div');
        card.className = 'data-card';
        card.setAttribute('role', 'listitem');
        
        const item = mov.inventario;
        const usuario = mov.usuarios?.nombre || 'Sistema';
        let tipoClass = mov.tipo;
        let tipoIcon = '';
        
        switch (mov.tipo) {
            case 'entrada': tipoIcon = '⬆️'; break;
            case 'salida': tipoIcon = '⬇️'; break;
            case 'ajuste': tipoIcon = '🔄'; break;
            case 'merma': tipoIcon = '📉'; break;
        }
        
        card.innerHTML = `
            <div class="data-card-header">
                <div class="data-card-title">
                    <span class="badge badge-${tipoClass}">${tipoIcon} ${mov.tipo.charAt(0).toUpperCase() + mov.tipo.slice(1)}</span>
                    <strong style="margin-left: 0.5rem;">${escapeHtml(item?.codigo || 'N/A')}</strong> ${escapeHtml(item?.nombre || 'Producto eliminado')}
                </div>
            </div>
            <div class="data-card-body">
                <div class="data-card-field">
                    <span class="data-card-field-label">Fecha</span>
                    <span class="data-card-field-value">${formatearFechaHora(mov.fecha)}</span>
                </div>
                <div class="data-card-field">
                    <span class="data-card-field-label">Cantidad</span>
                    <span class="data-card-field-value ${mov.tipo === 'entrada' || mov.tipo === 'ajuste' ? 'text-success' : 'text-danger'}">
                        ${mov.tipo === 'salida' || mov.tipo === 'merma' ? '-' : '+'}${formatearNumero(mov.cantidad)} ${item?.unidad_medida || ''}
                    </span>
                </div>
                <div class="data-card-field">
                    <span class="data-card-field-label">Stock Anterior</span>
                    <span class="data-card-field-value">${formatearNumero(mov.stock_anterior)}</span>
                </div>
                <div class="data-card-field">
                    <span class="data-card-field-label">Stock Nuevo</span>
                    <span class="data-card-field-value"><strong>${formatearNumero(mov.stock_nuevo)}</strong></span>
                </div>
                <div class="data-card-field">
                    <span class="data-card-field-label">Motivo</span>
                    <span class="data-card-field-value">${escapeHtml(mov.motivo)}</span>
                </div>
                <div class="data-card-field">
                    <span class="data-card-field-label">Usuario</span>
                    <span class="data-card-field-value">${escapeHtml(usuario)}</span>
                </div>
            </div>
        `;
        
        card.style.cursor = 'pointer';
        card.addEventListener('click', () => verDetalleMovimiento(mov));
        container.appendChild(card);
    });
}

// Renderizar TABLA (Desktop)
function renderTableKardex(movimientos) {
    const tbody = document.getElementById('tbodyKardex');
    if (!tbody) return;
    
    tbody.innerHTML = '';
    
    if (movimientos.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="text-center" style="padding: 2rem; color: var(--text-secondary);">No hay movimientos registrados</td>
            </tr>
        `;
        return;
    }
    
    movimientos.forEach(mov => {
        const tr = document.createElement('tr');
        const item = mov.inventario;
        const usuario = mov.usuarios?.nombre || 'Sistema';
        let tipoClass = mov.tipo;
        let tipoIcon = '';
        
        switch (mov.tipo) {
            case 'entrada': tipoIcon = '⬆️'; break;
            case 'salida': tipoIcon = '⬇️'; break;
            case 'ajuste': tipoIcon = '🔄'; break;
            case 'merma': tipoIcon = '📉'; break;
        }
        
        tr.innerHTML = `
            <td>${formatearFechaHora(mov.fecha)}</td>
            <td>
                <strong>${escapeHtml(item?.codigo || 'N/A')}</strong><br>
                <small>${escapeHtml(item?.nombre || 'Producto eliminado')}</small>
            </td>
            <td class="text-center">
                <span class="badge badge-${tipoClass}">${tipoIcon} ${mov.tipo.charAt(0).toUpperCase() + mov.tipo.slice(1)}</span>
            </td>
            <td class="text-center ${mov.tipo === 'entrada' || mov.tipo === 'ajuste' ? 'text-success' : 'text-danger'}">
                ${mov.tipo === 'salida' || mov.tipo === 'merma' ? '-' : '+'}${formatearNumero(mov.cantidad)} ${item?.unidad_medida || ''}
            </td>
            <td class="text-center">${formatearNumero(mov.stock_anterior)}</td>
            <td class="text-center"><strong>${formatearNumero(mov.stock_nuevo)}</strong></td>
            <td>${escapeHtml(mov.motivo)}${mov.observaciones ? '<br><small>' + escapeHtml(mov.observaciones) + '</small>' : ''}</td>
            <td>${escapeHtml(usuario)}</td>
        `;
        
        tr.style.cursor = 'pointer';
        tr.addEventListener('click', () => verDetalleMovimiento(mov));
        tbody.appendChild(tr);
    });
}

// Renderizar paginación
function renderPaginacionKardex() {
    const totalPaginas = Math.ceil(totalMovimientos / movimientosPorPagina);
    const pagination = document.getElementById('paginationKardex');
    if (!pagination) return;
    
    if (totalPaginas <= 1) {
        pagination.innerHTML = '';
        return;
    }
    
    let html = '';
    html += `<button ${paginaActual === 1 ? 'disabled' : ''} onclick="cambiarPaginaKardex(${paginaActual - 1})" aria-label="Página anterior">« Ant</button>`;
    
    for (let i = 1; i <= totalPaginas; i++) {
        if (i === 1 || i === totalPaginas || (i >= paginaActual - 1 && i <= paginaActual + 1)) {
            html += `<button class="${i === paginaActual ? 'active' : ''}" onclick="cambiarPaginaKardex(${i})" aria-label="Página ${i}" ${i === paginaActual ? 'aria-current="page"' : ''}>${i}</button>`;
        } else if (i === paginaActual - 2 || i === paginaActual + 2) {
            html += `<span class="page-ellipsis" aria-hidden="true">…</span>`;
        }
    }
    
    html += `<button ${paginaActual === totalPaginas ? 'disabled' : ''} onclick="cambiarPaginaKardex(${paginaActual + 1})" aria-label="Página siguiente">Sig »</button>`;
    pagination.innerHTML = html;
}

function cambiarPaginaKardex(pagina) {
    const totalPaginas = Math.ceil(totalMovimientos / movimientosPorPagina);
    if (pagina < 1 || pagina > totalPaginas) return;
    paginaActual = pagina;
    cargarKardex();
}

// Ver detalle de movimiento
function verDetalleMovimiento(mov) {
    const item = mov.inventario;
    const usuario = mov.usuarios?.nombre || 'Sistema';
    let tipoIcon = '', tipoText = '';
    
    switch (mov.tipo) {
        case 'entrada': tipoIcon = '⬆️'; tipoText = 'Entrada'; break;
        case 'salida': tipoIcon = '⬇️'; tipoText = 'Salida'; break;
        case 'ajuste': tipoIcon = '🔄'; tipoText = 'Ajuste'; break;
        case 'merma': tipoIcon = '📉'; tipoText = 'Merma'; break;
    }
    
    const container = document.getElementById('detalleKardex');
    container.innerHTML = `
        <div class="kardex-detalle-header">
            <h4>${tipoIcon} ${tipoText}</h4>
            <span class="badge badge-${mov.tipo}">${mov.tipo}</span>
        </div>
        <div class="kardex-detalle-grid">
            <div class="detalle-item">
                <label>Producto</label>
                <value>${escapeHtml(item?.codigo || 'N/A')} - ${escapeHtml(item?.nombre || 'Producto eliminado')}</value>
            </div>
            <div class="detalle-item">
                <label>Fecha</label>
                <value>${formatearFechaHora(mov.fecha)}</value>
            </div>
            <div class="detalle-item">
                <label>Cantidad</label>
                <value class="${mov.tipo === 'entrada' || mov.tipo === 'ajuste' ? 'text-success' : 'text-danger'}">
                    ${mov.tipo === 'salida' || mov.tipo === 'merma' ? '-' : '+'}${formatearNumero(mov.cantidad)} ${item?.unidad_medida || ''}
                </value>
            </div>
            <div class="detalle-item">
                <label>Stock Anterior</label>
                <value>${formatearNumero(mov.stock_anterior)}</value>
            </div>
            <div class="detalle-item">
                <label>Stock Nuevo</label>
                <value><strong>${formatearNumero(mov.stock_nuevo)}</strong></value>
            </div>
            <div class="detalle-item">
                <label>Motivo</label>
                <value>${escapeHtml(mov.motivo)}</value>
            </div>
            ${mov.observaciones ? `
                <div class="detalle-item full-width">
                    <label>Observaciones</label>
                    <value>${escapeHtml(mov.observaciones)}</value>
                </div>
            ` : ''}
            <div class="detalle-item">
                <label>Registrado por</label>
                <value>${escapeHtml(usuario)}</value>
            </div>
            <div class="detalle-item">
                <label>ID Movimiento</label>
                <value><small>${mov.id}</small></value>
            </div>
        </div>
    `;
    
    const modal = document.getElementById('modalDetalleKardex');
    modal.classList.add('show');
    document.body.style.overflow = 'hidden';
    
    modal.onclick = (e) => {
        if (e.target === modal) cerrarModalDetalleKardex();
    };
}

function cerrarModalDetalleKardex() {
    const modal = document.getElementById('modalDetalleKardex');
    modal.classList.remove('show');
    document.body.style.overflow = '';
}

// Exportar a CSV - Solo administradores
function exportarKardex() {
    const esAdmin = window.esAdministrador(window.obtenerUsuarioActual ? window.obtenerUsuarioActual() : null);
    if (!esAdmin) {
        mostrarError('Solo los administradores pueden exportar');
        return;
    }
    
    const search = document.getElementById('searchKardex').value;
    const itemId = document.getElementById('filterItemKardex').value;
    const tipo = document.getElementById('filterTipoKardex').value;
    const fechaInicio = document.getElementById('filterFechaInicioKardex').value;
    const fechaFin = document.getElementById('filterFechaFinKardex').value;
    
    const params = new URLSearchParams();
    if (search) params.append('search', search);
    if (itemId) params.append('item_id', itemId);
    if (tipo) params.append('tipo', tipo);
    if (fechaInicio) params.append('fecha_inicio', fechaInicio);
    if (fechaFin) params.append('fecha_fin', fechaFin);
    
    window.open(`/api/exportar-kardex?${params.toString()}`, '_blank');
    
    setTimeout(() => {
        mostrarError('Función de exportación en desarrollo. Use la vista actual para revisar movimientos.');
    }, 1000);
}

// Utilidades
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function formatearFechaHora(fecha) {
    return new Date(fecha).toLocaleString('es-CO');
}

function formatearNumero(num) {
    return new Intl.NumberFormat('es-CO').format(num);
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

function debounce(func, wait) {
    let timeout;
    return function(...args) {
        clearTimeout(timeout);
        timeout = setTimeout(() => func.apply(this, args), wait);
    };
}

// Exponer funciones globalmente
window.verDetalleMovimiento = verDetalleMovimiento;
window.cerrarModalDetalleKardex = cerrarModalDetalleKardex;
window.cambiarPaginaKardex = cambiarPaginaKardex;
window.exportarKardex = exportarKardex;