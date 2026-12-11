// Usuarios functionality for Pollero app
document.addEventListener('DOMContentLoaded', async () => {
    // Verificar sesión y permisos - Solo Administradores
    const usuario = await window.protegerPagina('usuarios');
    
    if (!usuario) return;
    
    // Verificar si es Administrador
    if (!window.esAdministrador(usuario)) {
        alert('Solo los administradores pueden acceder a esta sección');
        window.location.href = 'dashboard.html';
        return;
    }

    // Ocultar módulos restringidos para rol Usuario (mantener navegación visible)
    const esAdmin = window.esAdministrador(usuario);
    if (!esAdmin) {
        document.querySelectorAll('[data-page="usuarios"], [data-page="facturacion"], [data-page="kardex"], [data-page="finanzas"], [data-page="dashboard"]').forEach(el => {
            el.style.display = 'none';
        });
    }
    
    // Mostrar nombre del usuario
    const userNameEl = document.getElementById('userName');
    if (userNameEl) userNameEl.textContent = usuario.nombre;
    const sidebarUserName = document.getElementById('sidebarUserName');
    const sidebarUserRol = document.getElementById('sidebarUserRol');
    if (sidebarUserName) sidebarUserName.textContent = usuario.nombre;
    if (sidebarUserRol) sidebarUserRol.textContent = usuario.rol;
    
    // Cargar usuarios
    await cargarUsuarios();
    
    // Event listeners
    const logoutBtn = document.getElementById('logoutBtn');
    const sidebarLogoutBtn = document.getElementById('sidebarLogoutBtn');
    
    const handleLogout = async () => {
        await window.supabaseClient.auth.signOut();
        window.location.href = 'index.html';
    };
    
    if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);
    if (sidebarLogoutBtn) sidebarLogoutBtn.addEventListener('click', handleLogout);
    
    document.getElementById('btnNuevoUsuario').addEventListener('click', () => {
        abrirModalUsuario();
    });
    
    document.getElementById('formUsuario').addEventListener('submit', async (e) => {
        e.preventDefault();
        await guardarUsuario();
    });
    
    document.getElementById('searchUsuarios').addEventListener('input', debounce(() => {
        paginaActual = 1;
        cargarUsuarios();
    }, 300));
    
    // Marcar item activo en navegación
    document.querySelectorAll('.nav-item, .sidebar-nav-item').forEach(item => {
        if (item.dataset.page === 'usuarios') {
            item.classList.add('active');
        } else {
            item.classList.remove('active');
        }
    });
});

// Variables globales
let paginaActual = 1;
const usuariosPorPagina = 10;
let totalUsuarios = 0;

// Cargar usuarios
async function cargarUsuarios() {
    const search = document.getElementById('searchUsuarios').value;

    try {
        let query = window.supabaseClient
            .from('usuarios')
            .select('id, nombre, correo, rol, created_at', { count: 'exact' })
            .order('created_at', { ascending: false });

        if (search) {
            query = query.or(`nombre.ilike.%${search}%,correo.ilike.%${search}%`);
        }

        const { data, error } = await query;
        if (error) throw error;

        const usuariosSolo = (data || []).filter(u => String(u.rol || '').trim().toLowerCase() !== 'administrador');

        totalUsuarios = usuariosSolo.length;
        const inicio = (paginaActual - 1) * usuariosPorPagina;
        const pagina = usuariosSolo.slice(inicio, inicio + usuariosPorPagina);

        renderCardsUsuarios(pagina);
        renderTableUsuarios(pagina);
        renderPaginacionUsuarios();

    } catch (error) {
        console.error('Error cargando usuarios:', error);
        mostrarError('Error al cargar usuarios');
    }
}

// Renderizar CARDS (Mobile)
function renderCardsUsuarios(usuarios) {
    const container = document.getElementById('cardsUsuarios');
    if (!container) return;
    
    container.innerHTML = '';
    
    if (usuarios.length === 0) {
        container.innerHTML = `
            <div class="data-card" style="text-align: center; padding: 2rem; color: var(--text-secondary);">
                No hay usuarios registrados
            </div>
        `;
        return;
    }
    
    usuarios.forEach(u => {
        const card = document.createElement('div');
        card.className = 'data-card';
        card.setAttribute('role', 'listitem');
        
        card.innerHTML = `
            <div class="data-card-header">
                <div class="data-card-title">
                    <strong>${escapeHtml(u.nombre)}</strong>
                    <span class="badge badge-${u.rol.toLowerCase()}" style="margin-left: 0.5rem;">${u.rol}</span>
                </div>
                <div class="data-card-actions">
                    <button class="btn-action btn-edit" onclick="editarUsuario('${u.id}')" title="Editar" aria-label="Editar usuario">✏️</button>
                    <button class="btn-action btn-delete" onclick="eliminarUsuario('${u.id}')" title="Eliminar" aria-label="Eliminar usuario">🗑️</button>
                </div>
            </div>
            <div class="data-card-body">
                <div class="data-card-field">
                    <span class="data-card-field-label">Correo</span>
                    <span class="data-card-field-value">${escapeHtml(u.correo)}</span>
                </div>
                <div class="data-card-field">
                    <span class="data-card-field-label">Rol</span>
                    <span class="data-card-field-value"><span class="badge badge-${u.rol.toLowerCase()}">${u.rol}</span></span>
                </div>
                <div class="data-card-field">
                    <span class="data-card-field-label">Registrado</span>
                    <span class="data-card-field-value">${formatearFecha(u.created_at)}</span>
                </div>
            </div>
        `;
        container.appendChild(card);
    });
}

// Renderizar TABLA (Desktop)
function renderTableUsuarios(usuarios) {
    const tbody = document.getElementById('tbodyUsuarios');
    if (!tbody) return;
    
    tbody.innerHTML = '';
    
    if (usuarios.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="4" class="text-center" style="padding: 2rem; color: var(--text-secondary);">No hay usuarios registrados</td>
            </tr>
        `;
        return;
    }
    
    usuarios.forEach(u => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${escapeHtml(u.nombre)}</td>
            <td>${escapeHtml(u.correo)}</td>
            <td><span class="badge badge-${u.rol.toLowerCase()}">${u.rol}</span></td>
            <td>
                <button class="btn-action btn-edit" onclick="editarUsuario('${u.id}')" title="Editar" aria-label="Editar usuario">✏️</button>
                <button class="btn-action btn-delete" onclick="eliminarUsuario('${u.id}')" title="Eliminar" aria-label="Eliminar usuario">🗑️</button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

// Renderizar paginación
function renderPaginacionUsuarios() {
    const totalPaginas = Math.ceil(totalUsuarios / usuariosPorPagina);
    const pagination = document.getElementById('paginationUsuarios');
    if (!pagination) return;
    
    if (totalPaginas <= 1) {
        pagination.innerHTML = '';
        return;
    }
    
    let html = '';
    html += `<button ${paginaActual === 1 ? 'disabled' : ''} onclick="cambiarPaginaUsuarios(${paginaActual - 1})" aria-label="Página anterior">« Ant</button>`;
    
    for (let i = 1; i <= totalPaginas; i++) {
        if (i === 1 || i === totalPaginas || (i >= paginaActual - 1 && i <= paginaActual + 1)) {
            html += `<button class="${i === paginaActual ? 'active' : ''}" onclick="cambiarPaginaUsuarios(${i})" aria-label="Página ${i}" ${i === paginaActual ? 'aria-current="page"' : ''}>${i}</button>`;
        } else if (i === paginaActual - 2 || i === paginaActual + 2) {
            html += `<span class="page-ellipsis" aria-hidden="true">…</span>`;
        }
    }
    
    html += `<button ${paginaActual === totalPaginas ? 'disabled' : ''} onclick="cambiarPaginaUsuarios(${paginaActual + 1})" aria-label="Página siguiente">Sig »</button>`;
    pagination.innerHTML = html;
}

function cambiarPaginaUsuarios(pagina) {
    const totalPaginas = Math.ceil(totalUsuarios / usuariosPorPagina);
    if (pagina < 1 || pagina > totalPaginas) return;
    paginaActual = pagina;
    cargarUsuarios();
}

// Abrir modal nuevo usuario
function abrirModalUsuario(usuario = null) {
    const modal = document.getElementById('modalUsuario');
    const form = document.getElementById('formUsuario');
    const titulo = document.getElementById('modalTitulo');
    const passwordInput = document.getElementById('usuarioPassword');
    const passwordHelp = document.getElementById('passwordHelp');
    
    form.reset();
    document.getElementById('usuarioId').value = '';
    
    if (usuario) {
        titulo.textContent = 'Editar Usuario';
        document.getElementById('usuarioId').value = usuario.id;
        document.getElementById('usuarioNombre').value = usuario.nombre;
        document.getElementById('usuarioCorreo').value = usuario.correo;
        document.getElementById('usuarioRol').value = usuario.rol;
        passwordInput.required = false;
        passwordHelp.textContent = 'Dejar vacío para no cambiar la contraseña';
    } else {
        titulo.textContent = 'Nuevo Usuario';
        passwordInput.required = true;
        passwordHelp.textContent = 'Mínimo 6 caracteres';
    }
    
    modal.classList.add('show');
    document.body.style.overflow = 'hidden';
    document.getElementById('usuarioNombre').focus();
    
    modal.onclick = (e) => {
        if (e.target === modal) cerrarModalUsuario();
    };
}

function cerrarModalUsuario() {
    const modal = document.getElementById('modalUsuario');
    modal.classList.remove('show');
    document.body.style.overflow = '';
}

// Guardar usuario
async function guardarUsuario() {
    const id = document.getElementById('usuarioId').value;
    const nombre = document.getElementById('usuarioNombre').value.trim();
    const correo = document.getElementById('usuarioCorreo').value.trim();
    const password = document.getElementById('usuarioPassword').value;
    const rol = document.getElementById('usuarioRol').value;
    
    if (!nombre || !correo) {
        mostrarError('Nombre y correo son obligatorios');
        return;
    }
    
    if (!id && !password) {
        mostrarError('La contraseña es obligatoria para usuarios nuevos');
        return;
    }
    
    try {
        if (id) {
            const updateData = { nombre, correo, rol };
            
            if (password) {
                const { error: authError } = await fetch(`${window.SUPABASE_URL}/functions/v1/update-user-password`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${SUPABASE_PUBLISHABLE_KEY}` },
                    body: JSON.stringify({ id, password })
                }).then(async (r) => {
                    const json = await r.json();
                    if (!r.ok) throw new Error(json.error || 'Error actualizando contraseña');
                    return { error: null };
                });
                if (authError) throw authError;
            }
            
            const { error } = await window.supabaseClient
                .from('usuarios')
                .update(updateData)
                .eq('id', id);
            
            if (error) throw error;
            mostrarExito('Usuario actualizado correctamente');
        } else {
            const response = await fetch(`${window.SUPABASE_URL}/functions/v1/create-user`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${SUPABASE_PUBLISHABLE_KEY}` },
                body: JSON.stringify({ email: correo, password, nombre, rol })
            });
            const json = await response.json();
            if (!response.ok) throw new Error(json.error || 'Error creando usuario');
            // La Edge Function ya insertó en la tabla usuarios
            
            mostrarExito('Usuario creado correctamente');
        }
        
        cerrarModalUsuario();
        cargarUsuarios();
        
    } catch (error) {
        console.error('Error guardando usuario:', error);
        mostrarError(error.message);
    }
}

// Editar usuario
async function editarUsuario(id) {
    try {
        const { data, error } = await window.supabaseClient
            .from('usuarios')
            .select('*')
            .eq('id', id)
            .single();
        
        if (error) throw error;
        
        abrirModalUsuario(data);
    } catch (error) {
        console.error('Error cargando usuario:', error);
        mostrarError('Error al cargar usuario');
    }
}

// Eliminar usuario
async function eliminarUsuario(id) {
    if (!confirm('¿Estás seguro de eliminar este usuario?')) return;
    
    try {
        const { error } = await fetch(`${window.SUPABASE_URL}/functions/v1/delete-user`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${SUPABASE_PUBLISHABLE_KEY}` },
            body: JSON.stringify({ id })
        }).then(async (r) => {
            const json = await r.json();
            if (!r.ok) throw new Error(json.error || 'Error eliminando usuario');
            return { error: null };
        });
        if (error) throw error;
        
        mostrarExito('Usuario eliminado correctamente');
        cargarUsuarios();
    } catch (error) {
        console.error('Error eliminando usuario:', error);
        mostrarError('Error al eliminar usuario');
    }
}

// Utilidades
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function formatearFecha(fecha) {
    return new Date(fecha).toLocaleDateString('es-CO');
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
window.abrirModalUsuario = abrirModalUsuario;
window.cerrarModalUsuario = cerrarModalUsuario;
window.editarUsuario = editarUsuario;
window.eliminarUsuario = eliminarUsuario;
window.cambiarPaginaUsuarios = cambiarPaginaUsuarios;