// Kardex (en construcción) - solo sesión, nombre y logout
document.addEventListener('DOMContentLoaded', async () => {
    const usuario = await window.protegerPagina('kardex');
    if (!usuario) return;

    const userNameEl = document.getElementById('userName');
    if (userNameEl) userNameEl.textContent = usuario.nombre;
    const sidebarUserName = document.getElementById('sidebarUserName');
    if (sidebarUserName) sidebarUserName.textContent = usuario.nombre;
    const sidebarUserRol = document.getElementById('sidebarUserRol');
    if (sidebarUserRol) sidebarUserRol.textContent = usuario.rol;

    const esAdmin = usuario && String(usuario.rol).trim().toLowerCase() === 'administrador';
    if (!esAdmin) {
        document.querySelectorAll('[data-page="usuarios"], [data-page="facturacion"]').forEach(el => {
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
});
