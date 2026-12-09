// Dashboard functionality for Pollero app
document.addEventListener('DOMContentLoaded', async () => {
    // Verificar sesión y permisos
    const usuario = await window.protegerPagina('dashboard');
    
    if (!usuario) return;
    
    // Mostrar nombre del usuario
    document.getElementById('userName').textContent = usuario.nombre;
    document.getElementById('welcomeMessage').textContent = `Bienvenido, ${usuario.nombre}`;
    
    // Ocultar acceso a Usuarios si no es Administrador
    const navUsuarios = document.querySelector('.nav-item[data-page="usuarios"]');
    if (navUsuarios && !window.esAdministrador(usuario)) {
        navUsuarios.style.display = 'none';
    }
    
    // Manejar cierre de sesión
    document.getElementById('logoutBtn').addEventListener('click', async () => {
        await window.supabaseClient.auth.signOut();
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