// Verificación de usuario y permisos para Pollero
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
            usuario: {
                id: data.id,
                correo: data.correo,
                nombre: data.nombre,
                rol: data.rol
            } 
        };
    } catch (error) {
        console.error('Error verificando usuario:', error);
        return { existe: false, error: 'Error al verificar usuario en el sistema' };
    }
}

// Verificar si el usuario es Administrador
function esAdministrador(usuario) {
    return usuario && usuario.rol === 'Administrador';
}

// Verificar si el usuario es Usuario normal
function esUsuario(usuario) {
    return usuario && usuario.rol === 'Usuario';
}

// Verificar permiso para acceder a módulo específico
// Por ahora todos acceden a todo, luego definiremos permisos específicos
function tienePermisoModulo(usuario, modulo) {
    if (!usuario) return false;
    
    // Por defecto: ambos roles acceden a todo
    // Los permisos específicos se definirán luego
    const modulosPermitidos = ['dashboard', 'usuarios', 'inventario', 'facturacion', 'kardex'];
    return modulosPermitidos.includes(modulo);
}

// Verificar permiso para acción específica
// Por ahora solo Administrador puede gestionar usuarios
function tienePermisoAccion(usuario, accion) {
    if (!usuario) return false;
    
    // Por defecto: Administrador puede todo
    if (esAdministrador(usuario)) return true;
    
    // Usuario normal: permisos básicos (se definirán luego)
    const permisosUsuario = [
        'ver_inventario',
        'ver_facturacion', 
        'ver_kardex',
        'crear_factura'
    ];
    
    return permisosUsuario.includes(accion);
}

// Obtener usuario actual de la sesión
async function obtenerUsuarioActual() {
    const { data: { session } } = await window.supabaseClient.auth.getSession();
    
    if (!session) return null;
    
    const verificacion = await verificarUsuarioEnSistema(session.user.id);
    return verificacion.existe ? verificacion.usuario : null;
}

// Proteger página - redirige si no tiene permiso
async function protegerPagina(moduloRequerido) {
    const usuario = await obtenerUsuarioActual();
    
    if (!usuario) {
        window.location.href = 'index.html';
        return false;
    }
    
    if (!tienePermisoModulo(usuario, moduloRequerido)) {
        alert('No tienes permisos para acceder a esta sección');
        window.location.href = 'dashboard.html';
        return false;
    }
    
    return usuario;
}

// Exportar funciones globalmente
window.verificarUsuarioEnSistema = verificarUsuarioEnSistema;
window.esAdministrador = esAdministrador;
window.esUsuario = esUsuario;
window.tienePermisoModulo = tienePermisoModulo;
window.tienePermisoAccion = tienePermisoAccion;
window.obtenerUsuarioActual = obtenerUsuarioActual;
window.protegerPagina = protegerPagina;