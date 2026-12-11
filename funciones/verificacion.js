// Verificación de usuario y permisos para Pollero (versión simple)
async function verificarUsuarioEnSistema(userId) {
    try {
        const { data, error } = await window.supabaseClient
            .from('usuarios')
            .select('id, correo, nombre, rol')
            .eq('id', userId)
            .single();

        if (error) {
            if (error.code === 'PGRST116') {
                return { existe: false, error: 'Usuario no registrado en el sistema' };
            }
            throw error;
        }

        return {
            existe: true,
            usuario: { id: data.id, correo: data.correo, nombre: data.nombre, rol: data.rol }
        };
    } catch (error) {
        console.error('Error verificando usuario:', error);
        return { existe: false, error: 'Error al verificar usuario en el sistema' };
    }
}

async function obtenerUsuarioActual() {
    const { data: { session } } = await window.supabaseClient.auth.getSession();
    if (!session) throw new Error('No hay sesión activa');
    const verificacion = await verificarUsuarioEnSistema(session.user.id);
    if (!verificacion.existe) throw new Error(verificacion.error || 'Usuario no registrado');
    return verificacion.usuario;
}

function esAdministrador(usuario) {
    return usuario && String(usuario.rol).trim().toLowerCase() === 'administrador';
}

function esUsuario(usuario) {
    return usuario && String(usuario.rol).trim().toLowerCase() === 'usuario';
}

function tienePermisoModulo(usuario, modulo) {
    if (!usuario) return false;
    const rol = String(usuario.rol).trim().toLowerCase();
    if (modulo === 'usuarios' || modulo === 'facturacion') return rol === 'administrador';
    return true;
}

async function protegerPagina(moduloRequerido) {
    const usuario = await obtenerUsuarioActual();
    const rol = String(usuario.rol).trim().toLowerCase();

    // Los roles "usuario" van directo a Producción (evitar bucle si ya están en producción)
    if (rol === 'usuario' && moduloRequerido !== 'produccion') {
        window.location.href = 'produccion.html';
        return false;
    }

    if (!tienePermisoModulo(usuario, moduloRequerido)) {
        window.location.href = 'dashboard.html';
        return false;
    }
    return usuario;
}

function tienePermisoAccion(usuario, accion) {
    if (!usuario) return false;
    const rol = String(usuario.rol).trim().toLowerCase();
    if (rol === 'administrador') return true;
    const permisosUsuario = ['ver_inventario', 'ver_facturacion', 'ver_kardex', 'crear_factura'];
    const accionesSoloAdmin = ['gestionar_usuarios', 'gestionar_productos', 'editar_inventario', 'eliminar_inventario', 'eliminar_todo_inventario', 'eliminar_historial', 'eliminar_proveedor'];
    return permisosUsuario.includes(accion) && !accionesSoloAdmin.includes(accion);
}

window.verificarUsuarioEnSistema = verificarUsuarioEnSistema;
window.obtenerUsuarioActual = obtenerUsuarioActual;
window.esAdministrador = esAdministrador;
window.esUsuario = esUsuario;
window.tienePermisoModulo = tienePermisoModulo;
window.tienePermisoAccion = tienePermisoAccion;
window.protegerPagina = protegerPagina;
