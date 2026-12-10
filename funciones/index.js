// Login functionality for Pollero app
document.addEventListener('DOMContentLoaded', async () => {
    // Si ya hay sesión activa, redirigir al dashboard
    const { data: { session } } = await window.supabaseClient.auth.getSession();
    if (session) {
        window.location.href = 'dashboard.html';
        return;
    }

    const loginForm = document.getElementById('loginForm');
    const loginBtn = document.getElementById('loginBtn');
    const btnText = loginBtn.querySelector('.btn-text');
    const btnLoading = loginBtn.querySelector('.btn-loading');
    const messageContainer = document.getElementById('messageContainer');

    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        
        const email = document.getElementById('email').value;
        const password = document.getElementById('password').value;
        
        // Show loading state
        loginBtn.disabled = true;
        btnText.style.display = 'none';
        btnLoading.style.display = 'inline';
        clearMessages();
        
        try {
            // Attempt to sign in with Supabase Auth
            const { data, error } = await window.supabaseClient.auth.signInWithPassword({
                email: email,
                password: password
            });
            
            if (error) {
                throw error;
            }
            
            // Verificar si el usuario existe en la tabla usuarios
            const verification = await window.verificarUsuarioEnSistema(data.user.id);
            
            if (!verification.existe) {
                // Cerrar sesión si no está registrado en el sistema
                await window.supabaseClient.auth.signOut();
                window.limpiarCacheUsuario ? window.limpiarCacheUsuario() : null;
                throw new Error(verification.error);
            }
            
            // Success - redirect to dashboard
            window.location.href = 'dashboard.html';
            
        } catch (error) {
            showErrorMessage(error.message);
        } finally {
            // Reset button state
            loginBtn.disabled = false;
            btnText.style.display = 'inline';
            btnLoading.style.display = 'none';
        }
    });
    
    function showSuccessDialog(usuario) {
        // Create and show success dialog
        const dialog = document.createElement('div');
        dialog.className = 'dialog-overlay';
        dialog.innerHTML = `
            <div class="dialog success-dialog">
                <div class="dialog-icon">✅</div>
                <h3>¡Inicio de sesión correcto!</h3>
                <p>Bienvenido, ${usuario.nombre}</p>
                <button class="btn btn-primary" onclick="this.closest('.dialog-overlay').remove(); window.location.reload();">
                    Continuar
                </button>
            </div>
        `;
        document.body.appendChild(dialog);
        
        // Auto-focus the button for accessibility
        setTimeout(() => {
            dialog.querySelector('button').focus();
        }, 100);
    }
    
    function showErrorMessage(message) {
        const errorDiv = document.createElement('div');
        errorDiv.className = 'error-message';
        errorDiv.textContent = message;
        messageContainer.appendChild(errorDiv);
        
        // Auto-remove after 5 seconds
        setTimeout(() => {
            if (errorDiv.parentNode) {
                errorDiv.remove();
            }
        }, 5000);
    }
    
    function clearMessages() {
        messageContainer.innerHTML = '';
    }
});