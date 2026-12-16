// Puente bascula - Web Serial API (Chrome/Edge only)
// Uso: window.basculaManager = new BasculaManager()

class BasculaManager {
    constructor() {
        this.port = null;
        this.reader = null;
        this.conectada = false;
        this.campoObjetivo = null;
        this.pesoCapturado = null;
        this.esperandoConfirmacion = false;
        
        // UI Elements
        this.selectorBascula = null;
        this.btnConectar = null;
        this.estadoBascula = null;
        this.modalConfirmacion = null;
        this.botonesBascula = null;
    }

    // Inicializar UI - llamar al cargar la página
    inicializarUI() {
        this.crearSelectorBascula();
        this.crearModalConfirmacion();
        this.agregarBotonesBascula();
        this.listarPuertos();
    }

    // Crear selector de báscula (barra superior)
    crearSelectorBascula() {
        const form = document.getElementById('formProduccion');
        if (!form) return;

        const barraBascula = document.createElement('div');
        barraBascula.id = 'barraBascula';
        barraBascula.className = 'bascula-bar';
        barraBascula.innerHTML = `
            <div class="bascula-bar-content">
                <label class="bascula-label">⚖️ Báscula:</label>
                <select id="selectorBascula" class="bascula-select filter-select">
                    <option value="">-- Seleccionar báscula --</option>
                </select>
                <button type="button" id="btnConectarBascula" class="btn btn-primary btn-sm bascula-btn" disabled>Conectar</button>
                <button type="button" id="btnDesconectarBascula" class="btn btn-secondary btn-sm bascula-btn" style="display:none;">Desconectar</button>
                <span id="estadoBascula" class="bascula-status disconnected">Desconectada</span>
            </div>
        `;

        form.insertBefore(barraBascula, form.firstChild);

        this.selectorBascula = document.getElementById('selectorBascula');
        this.btnConectar = document.getElementById('btnConectarBascula');
        this.estadoBascula = document.getElementById('estadoBascula');
        this.btnDesconectar = document.getElementById('btnDesconectarBascula');

        this.btnConectar.addEventListener('click', () => this.conectar());
        this.btnDesconectar.addEventListener('click', () => this.desconectar());
        this.selectorBascula.addEventListener('change', () => {
            this.btnConectar.disabled = !this.selectorBascula.value;
        });
    }

    // Listar puertos serie disponibles (Web Serial API)
    async listarPuertos() {
        if (!('serial' in navigator)) {
            this.estadoBascula.textContent = 'Web Serial API no soportada (use Chrome/Edge)';
            this.estadoBascula.style.color = '#ffc107';
            return;
        }

        try {
            const ports = await navigator.serial.getPorts();
            this.actualizarSelectorPuertos(ports);
            
            navigator.serial.addEventListener('connect', (e) => this.actualizarSelectorPuertos([e.target]));
            navigator.serial.addEventListener('disconnect', (e) => this.actualizarSelectorPuertos());
        } catch (error) {
            console.error('Error listando puertos:', error);
        }
    }

    actualizarSelectorPuertos(ports = null) {
        if (ports === null) {
            navigator.serial.getPorts().then(p => this.actualizarSelectorPuertos(p));
            return;
        }

        const valorActual = this.selectorBascula?.value;
        if (!this.selectorBascula) return;
        
        this.selectorBascula.innerHTML = '<option value="">-- Seleccionar báscula --</option>';
        
        ports.forEach(port => {
            const info = port.getInfo();
            const option = document.createElement('option');
            option.value = info.usbProductId + ':' + info.usbVendorId;
            option.textContent = `Puerto USB (VID: ${info.usbVendorId}, PID: ${info.usbProductId})`;
            if (option.value === valorActual) option.selected = true;
            this.selectorBascula.appendChild(option);
        });

        if (this.btnConectar) this.btnConectar.disabled = !this.selectorBascula.value;
    }

    // Conectar a la báscula seleccionada (Web Serial API)
    async conectar() {
        if (!this.selectorBascula?.value) return;

        try {
            const ports = await navigator.serial.getPorts();
            let port = ports.find(p => {
                const info = p.getInfo();
                return (info.usbProductId + ':' + info.usbVendorId) === this.selectorBascula.value;
            });
            
            if (!port) {
                port = await navigator.serial.requestPort();
            }

            await port.open({ 
                baudRate: 9600,
                dataBits: 8,
                stopBits: 1,
                parity: 'none',
                flowControl: 'none'
            });

            this.port = port;
            this.conectada = true;
            this.actualizarEstadoUI(true);
            this.leerDatosContinuo();
            
            if (window.mostrarExito) window.mostrarExito('Báscula conectada correctamente');
            else alert('Báscula conectada correctamente');
        } catch (error) {
            console.error('Error conectando báscula:', error);
            if (error.name !== 'NotFoundError') {
                if (window.mostrarError) window.mostrarError('Error conectando: ' + error.message);
                else alert('Error conectando: ' + error.message);
            }
        }
    }

    // Leer datos continuamente
    async leerDatosContinuo() {
        if (!this.port) return;

        const decoder = new TextDecoderStream();
        const readable = this.port.readable.pipeThrough(decoder);
        this.reader = readable.getReader();

        try {
            while (this.conectada) {
                const { value, done } = await this.reader.read();
                if (done) break;
                if (value) this.procesarDatoBascula(value);
            }
        } catch (error) {
            if (this.conectada) {
                console.error('Error lectura báscula:', error);
                this.desconectar();
                if (window.mostrarError) window.mostrarError('Conexión perdida con la báscula');
                else alert('Conexión perdida con la báscula');
            }
        }
    }

    // Procesar datos crudos de la báscula
    procesarDatoBascula(texto) {
        const matches = texto.match(/[+-]?[\d.,]+/g);
        if (!matches) return;

        for (let i = matches.length - 1; i >= 0; i--) {
            const numStr = matches[i].replace(',', '.');
            const peso = parseFloat(numStr);
            if (!isNaN(peso) && peso > 0) {
                this.mostrarConfirmacionPeso(peso);
                break;
            }
        }
    }

    // Crear modal de confirmación de peso
    crearModalConfirmacion() {
        const modal = document.createElement('div');
        modal.id = 'modalConfirmarPeso';
        modal.className = 'modal-overlay';
        modal.style.display = 'none';
        modal.innerHTML = `
            <div class="modal modal-small" style="max-width: 400px;">
                <div class="modal-header">
                    <h3>⚖️ Confirmar Peso</h3>
                </div>
                <div class="modal-body" style="text-align: center; padding: 2rem;">
                    <div style="font-size: 3rem; font-weight: bold; color: #2c3e50; margin: 1rem 0;">
                        <span id="pesoCapturado">0.00</span> KG
                    </div>
                    <p style="color: #666; margin-bottom: 1.5rem;">Campo: <strong id="campoNombre"></strong></p>
                    <div style="display: flex; gap: 1rem; justify-content: center;">
                        <button type="button" class="btn btn-secondary" onclick="window.basculaManager.cancelarPeso()">Cancelar</button>
                        <button type="button" class="btn btn-primary" onclick="window.basculaManager.confirmarPeso()">Confirmar</button>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(modal);
        this.modalConfirmacion = modal;
    }

    // Agregar botones ⚖️ junto a cada input de peso
    agregarBotonesBascula() {
        const camposPeso = [
            { id: 'pesoTotalPollo', label: 'Peso total pollos' },
            { id: 'pesoPECHUGA', label: 'Pechuga' },
            { id: 'pesoPERNIL', label: 'Pernil' },
            { id: 'pesoALA ESP', label: 'Ala Esp' },
            { id: 'pesoALA HUESO', label: 'Ala Hueso' },
            { id: 'pesoHUESO', label: 'Hueso' }
        ];

        camposPeso.forEach(campo => {
            const input = document.getElementById(campo.id);
            if (!input) return;

            const formGroup = input.closest('.form-group');
            if (!formGroup) return;

            // Agregar clase al contenedor para flex layout
            formGroup.classList.add('form-group--with-bascula');
            
            // Asegurar que el input tenga clase para flex
            input.classList.add('form-input--flex');

            // Crear botón báscula
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn btn-secondary btn-sm btn-bascula';
            btn.innerHTML = '⚖️';
            btn.title = `Pesar ${campo.label} con báscula`;
            btn.disabled = true;
            btn.dataset.campoId = campo.id;
            btn.dataset.campoLabel = campo.label;
            btn.setAttribute('aria-label', `Pesar ${campo.label} con báscula`);
            
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                this.iniciarPesada(campo.id, campo.label);
            });

            formGroup.appendChild(btn);
        });

        this.botonesBascula = document.querySelectorAll('.btn-bascula');
    }

    // Iniciar pesada para un campo específico
    iniciarPesada(campoId, campoLabel) {
        if (!this.conectada) {
            if (window.mostrarError) window.mostrarError('Primero conecte la báscula');
            else alert('Primero conecte la báscula');
            return;
        }
        if (this.esperandoConfirmacion) {
            if (window.mostrarError) window.mostrarError('Ya hay un pesaje pendiente de confirmar');
            else alert('Ya hay un pesaje pendiente de confirmar');
            return;
        }

        this.campoObjetivo = document.getElementById(campoId);
        this.campoLabel = campoLabel;
        this.esperandoConfirmacion = true;
        
        if (this.campoObjetivo) {
            this.campoObjetivo.classList.add('weighing-active');
        }
    }

    // Mostrar modal de confirmación
    mostrarConfirmacionPeso(peso) {
        this.pesoCapturado = peso;
        
        const pesoEl = document.getElementById('pesoCapturado');
        const campoEl = document.getElementById('campoNombre');
        if (pesoEl) pesoEl.textContent = peso.toFixed(2);
        if (campoEl) campoEl.textContent = this.campoLabel;
        if (this.modalConfirmacion) this.modalConfirmacion.style.display = 'flex';
    }

    // Confirmar peso - llenar el campo
    confirmarPeso() {
        if (this.campoObjetivo && this.pesoCapturado !== null) {
            this.campoObjetivo.value = this.pesoCapturado.toFixed(2);
            this.campoObjetivo.dispatchEvent(new Event('input', { bubbles: true }));
            this.campoObjetivo.classList.remove('weighing-active');
        }
        this.cerrarModal();
    }

    // Cancelar pesada
    cancelarPeso() {
        if (this.campoObjetivo) {
            this.campoObjetivo.classList.remove('weighing-active');
        }
        this.cerrarModal();
    }

    cerrarModal() {
        if (this.modalConfirmacion) this.modalConfirmacion.style.display = 'none';
        this.pesoCapturado = null;
        this.campoObjetivo = null;
        this.campoLabel = null;
        this.esperandoConfirmacion = false;
    }

    // Desconectar báscula
    async desconectar() {
        this.conectada = false;
        
        if (this.reader) {
            try { await this.reader.cancel(); } catch {}
            this.reader = null;
        }
        
        if (this.port) {
            try { await this.port.close(); } catch {}
            this.port = null;
        }
        
        this.actualizarEstadoUI(false);
        this.cerrarModal();
        if (window.mostrarExito) window.mostrarExito('Báscula desconectada');
        else alert('Báscula desconectada');
    }

    // Actualizar UI según estado
    actualizarEstadoUI(conectada) {
        this.conectada = conectada;
        
        if (!this.estadoBascula) return;
        
        if (conectada) {
            this.estadoBascula.textContent = 'Conectada ✓';
            this.estadoBascula.className = 'bascula-status connected';
            if (this.btnConectar) this.btnConectar.style.display = 'none';
            if (this.btnDesconectar) this.btnDesconectar.style.display = 'inline-block';
            if (this.selectorBascula) this.selectorBascula.disabled = true;
            
            this.botonesBascula?.forEach(btn => btn.disabled = false);
        } else {
            this.estadoBascula.textContent = 'Desconectada';
            this.estadoBascula.className = 'bascula-status disconnected';
            if (this.btnConectar) this.btnConectar.style.display = 'inline-block';
            if (this.btnDesconectar) this.btnDesconectar.style.display = 'none';
            if (this.selectorBascula) this.selectorBascula.disabled = false;
            
            this.botonesBascula?.forEach(btn => btn.disabled = true);
        }
    }
}

// Exportar globalmente
window.BasculaManager = BasculaManager;
window.basculaManager = new BasculaManager();

// Auto-inicializar cuando el DOM esté listo
document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        if (document.getElementById('formProduccion')) {
            window.basculaManager.inicializarUI();
        }
    }, 100);
});