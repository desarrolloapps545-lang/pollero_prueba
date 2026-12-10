// Proveedores functionality for Pollero app
document.addEventListener('DOMContentLoaded', async () => {
    const btnProveedores = document.getElementById('btnProveedores');
    const modalProveedores = document.getElementById('modalProveedores');
    const tbodyProveedores = document.getElementById('tbodyProveedores');
    const proveedoresVacio = document.getElementById('proveedoresVacio');
    const formProveedor = document.getElementById('formProveedor');
    const formProveedorContainer = document.getElementById('formProveedorContainer');
    const nombreProveedor = document.getElementById('nombreProveedor');

    if (!btnProveedores || !modalProveedores || !tbodyProveedores) return;

    // Verificar sesión y rol (centralizado en verificacion.js)
    let esAdmin = false;
    try {
        const { data: { session } } = await window.supabaseClient.auth.getSession();
        if (session) {
            const { data } = await window.supabaseClient.from('usuarios').select('rol').eq('id', session.user.id).single();
            esAdmin = data && String(data.rol).trim().toLowerCase() === 'administrador';
        }
    } catch (e) {
        console.error('No se pudo verificar sesión para proveedores:', e);
    }

    // Solo administradores ven el módulo de proveedores
    if (!esAdmin) {
        btnProveedores.style.display = 'none';
        return;
    }

    // Abrir modal y cargar proveedores
    btnProveedores.addEventListener('click', async () => {
        await cargarProveedores();
        modalProveedores.classList.add('show');
        document.body.style.overflow = 'hidden';
    });

    // Cerrar modal
    window.cerrarModalProveedores = function cerrarModalProveedores() {
        modalProveedores.classList.remove('show');
        document.body.style.overflow = '';
        cerrarFormProveedor();
    };

    // Cerrar al hacer click en overlay
    modalProveedores.onclick = (e) => {
        if (e.target === modalProveedores) cerrarModalProveedores();
    };

    // Abrir formulario de registro
    window.abrirFormProveedor = function abrirFormProveedor() {
        formProveedorContainer.classList.remove('hidden');
        nombreProveedor.value = '';
        nombreProveedor.focus();
    };

    // Cerrar formulario
    window.cerrarFormProveedor = function cerrarFormProveedor() {
        formProveedorContainer.classList.add('hidden');
        nombreProveedor.value = '';
    };

    // Cargar proveedores desde tabla proveedores
    async function cargarProveedores() {
        try {
            tbodyProveedores.innerHTML = '';
            proveedoresVacio.style.display = 'none';

            const { data, error } = await window.supabaseClient
                .from('proveedores')
                .select('id, proveedor, created_at')
                .order('proveedor', { ascending: true });

            if (error) throw error;

            if (!data || data.length === 0) {
                proveedoresVacio.style.display = 'block';
                return;
            }

            proveedoresVacio.style.display = 'none';

            data.forEach(item => {
                const tr = document.createElement('tr');
                const fecha = item.created_at
                    ? new Date(item.created_at).toLocaleDateString('es-CO')
                    : '-';

                tr.innerHTML = `
                    <td><strong>${escapeHtml(item.proveedor)}</strong></td>
                    <td class="text-center">${fecha}</td>
                    <td class="text-center">
                        <button class="btn btn-danger btn-sm" onclick="eliminarProveedor('${item.id}')" title="Eliminar">🗑️</button>
                    </td>
                `;
                tbodyProveedores.appendChild(tr);
            });
        } catch (error) {
            console.error('Error cargando proveedores:', error);
            mostrarError('Error al cargar proveedores');
            proveedoresVacio.style.display = 'block';
        }
    }

    // Registrar proveedor
    formProveedor.addEventListener('submit', async (e) => {
        e.preventDefault();

        const nombre = nombreProveedor.value.trim();

        if (!nombre) {
            mostrarError('Ingresa el nombre del proveedor');
            return;
        }

        try {
            const { error } = await window.supabaseClient
                .from('proveedores')
                .insert([{ proveedor: nombre }]);

            if (error) throw error;

            mostrarExito('Proveedor registrado correctamente');
            cerrarFormProveedor();
            await cargarProveedores();
        } catch (error) {
            console.error('Error registrando proveedor:', error);
            mostrarError(error.message || 'Error al registrar proveedor');
        }
    });

    // Eliminar proveedor
    window.eliminarProveedor = async function eliminarProveedor(id) {
        if (!confirm('¿Estás seguro de eliminar este proveedor?')) return;

        try {
            const { error } = await window.supabaseClient
                .from('proveedores')
                .delete()
                .eq('id', id);

            if (error) throw error;

            mostrarExito('Proveedor eliminado correctamente');
            await cargarProveedores();
        } catch (error) {
            console.error('Error eliminando proveedor:', error);
            mostrarError(error.message || 'Error al eliminar proveedor');
        }
    };

    // Exponer globalmente
    window.cerrarModalProveedores = cerrarModalProveedores;
    window.abrirFormProveedor = abrirFormProveedor;
    window.cerrarFormProveedor = cerrarFormProveedor;
    window.eliminarProveedor = eliminarProveedor;
});

// Utilidades locales (compartidas con productos.js)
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
