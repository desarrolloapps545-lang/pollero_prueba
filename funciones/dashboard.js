// Dashboard functionality for Pollero app
document.addEventListener('DOMContentLoaded', async () => {
    // Verificar sesión y permisos
    const usuario = await window.protegerPagina('dashboard');
    
    if (!usuario) return;
    
    // Mostrar nombre del usuario
    document.getElementById('userName').textContent = usuario.nombre;
    document.getElementById('welcomeMessage').textContent = `Bienvenido, ${usuario.nombre}`;
    
    // Ocultar módulos restringidos si no es Administrador (mantener barra de navegación)
    const esAdmin = usuario && String(usuario.rol).trim().toLowerCase() === 'administrador';
    if (!esAdmin) {
        document.querySelectorAll('[data-page="usuarios"], [data-page="facturacion"], [data-page="kardex"], [data-page="finanzas"]').forEach(el => {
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
});