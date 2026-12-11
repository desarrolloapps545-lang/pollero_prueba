// Producción: entrada o salida con columnas JSONB como arrays de objetos
const PRODUCTOS = ['PECHUGA', 'PERNIL', 'ALA ESP', 'ALA HUESO', 'HUESO'];

function formatearMonedaCOP(valor) {
    return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', minimumFractionDigits: 0 }).format(valor || 0);
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function parseJSON(val) {
    if (Array.isArray(val)) return val;
    if (typeof val === 'string') {
        try { return JSON.parse(val); } catch { return []; }
    }
    return [];
}

let produccionEntradaSeleccionada = null; // { id, proveedor, fecha, pesos: [] }
let inventarioSeleccionado = null; // { id, proveedor, fecha, productos: [], pesos: [], bultos: [], cantidades: [] }

document.addEventListener('DOMContentLoaded', async () => {
    const form = document.getElementById('formProduccion');
    const pollosContainer = document.getElementById('pollosContainer');
    const totalPesoProductos = document.getElementById('totalPesoProductos');
    const merma = document.getElementById('merma');
    const totalBultos = document.getElementById('totalBultos');
    const grupoTotalBultos = document.getElementById('grupoTotalBultos');
    const selectTipo = document.getElementById('selectTipoProduccion');
    const selectProveedor = document.getElementById('selectProveedor');
    const grupoSeleccionarEntrada = document.getElementById('grupoSeleccionarEntrada');
    const btnSeleccionarEntrada = document.getElementById('btnSeleccionarEntrada');

    // Historial
    const btnHistorialProduccion = document.getElementById('btnHistorialProduccion');
    const modalHistorialProduccion = document.getElementById('modalHistorialProduccion');
    const btnCerrarHistorial = document.getElementById('cerrarModalHistorialProduccion');
    const btnCerrarHistorialBtn = document.getElementById('btnCerrarHistorial');
    const filtroTipoHistorial = document.getElementById('filtroTipoHistorial');
    const tbodyHistorialProduccion = document.getElementById('tbodyHistorialProduccion');

    if (!form) return;

    // Proteger página: redirige a index si no hay sesión activa
    const usuario = await window.protegerPagina('produccion');
    if (!usuario) return;

    // Nombre de usuario y logout (igual que dashboard)
    const userNameEl = document.getElementById('userName');
    if (userNameEl) userNameEl.textContent = usuario.nombre;
    const sidebarUserName = document.getElementById('sidebarUserName');
    if (sidebarUserName) sidebarUserName.textContent = usuario.nombre;
    const sidebarUserRol = document.getElementById('sidebarUserRol');
    if (sidebarUserRol) sidebarUserRol.textContent = usuario.rol;
    const handleLogout = async () => {
        await window.supabaseClient.auth.signOut();
        window.location.href = 'index.html';
    };
    const logoutBtn = document.getElementById('logoutBtn');
    const sidebarLogoutBtn = document.getElementById('sidebarLogoutBtn');
    if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);
    if (sidebarLogoutBtn) sidebarLogoutBtn.addEventListener('click', handleLogout);

    let esAdmin = false;
    try {
        const { data: { session } } = await window.supabaseClient.auth.getSession();
        if (session) {
            const { data } = await window.supabaseClient.from('usuarios').select('rol').eq('id', session.user.id).single();
            esAdmin = data && String(data.rol).trim().toLowerCase() === 'administrador';
        }
    } catch (e) {
        console.error('Error verificando rol produccion:', e);
    }

    // Ocultar módulos restringidos para rol Usuario (mantener navegación visible)
    if (!esAdmin) {
        document.querySelectorAll('[data-page="usuarios"], [data-page="facturacion"], [data-page="kardex"], [data-page="finanzas"], [data-page="dashboard"]').forEach(el => {
            el.style.display = 'none';
        });
    }

    const precioPollo = document.getElementById('precioPollo');
    const pesoTotalPollo = document.getElementById('pesoTotalPollo');
    const cantPollo = document.getElementById('cantPollo');
    const totalPollo = document.getElementById('totalPollo');

    const constantes = {};

    async function cargarConstantes() {
        try {
            const { data, error } = await window.supabaseClient
                .from('precios')
                .select('producto, constante');
            if (error) throw error;
            (data || []).forEach(p => { constantes[p.producto] = parseFloat(p.constante) || 0; });
        } catch (error) {
            console.error('Error cargando constantes:', error);
        }
    }

    async function cargarProveedoresSelect() {
        try {
            const select = document.getElementById('selectProveedor');
            const { data, error } = await window.supabaseClient
                .from('proveedores')
                .select('id, proveedor')
                .order('proveedor', { ascending: true });
            if (error) throw error;

            select.innerHTML = '<option value="">Seleccionar proveedor</option>';
            (data || []).forEach(p => {
                const option = document.createElement('option');
                option.value = p.proveedor;
                option.textContent = p.proveedor;
                select.appendChild(option);
            });
        } catch (error) {
            console.error('Error cargando proveedores:', error);
        }
    }

    function actualizarEtiquetasPeso(tipo) {
        const esSalidaOModificar = tipo === 'salida' || tipo === 'modificar_inventario';
        const etiqueta = esSalidaOModificar ? 'Peso Marinado en KG' : 'Peso en KG';
        const etiquetaTotal = esSalidaOModificar ? 'Total marinado en KG' : 'Total producción en KG ';
        PRODUCTOS.forEach(p => {
            const label = document.querySelector(`label[for="peso${p}"]`);
            if (label) label.textContent = etiqueta;
        });
        const labelTotal = document.getElementById('labelTotalPeso');
        if (labelTotal) labelTotal.textContent = etiquetaTotal;
    }

    function configurarModo(tipo) {
        const esSalida = tipo === 'salida';
        const esModificarInventario = tipo === 'modificar_inventario';

        // Mostrar/ocultar proveedor
        if (selectProveedor) {
            selectProveedor.parentElement.style.display = esSalida || esModificarInventario ? 'none' : '';
            selectProveedor.required = !esSalida && !esModificarInventario;
        }

        // Mostrar/ocultar botón seleccionar entrada / inventario
        if (grupoSeleccionarEntrada) {
            grupoSeleccionarEntrada.style.display = esSalida || esModificarInventario ? '' : 'none';
        }

        // Cambiar texto del botón seleccionar según el modo
        const btnSeleccionar = document.getElementById('btnSeleccionarEntrada');
        if (btnSeleccionar) {
            btnSeleccionar.textContent = esModificarInventario ? 'Seleccionar salida' : 'Seleccione producción';
        }
        const labelSeleccionar = document.querySelector('#grupoSeleccionarEntrada label');
        if (labelSeleccionar) {
            labelSeleccionar.textContent = esModificarInventario ? 'Seleccionar Salida' : 'Seleccionar Entrada';
        }

        // Cambiar texto del botón principal según el modo
        const btnPrincipal = document.getElementById('btnRegistrarProduccion');
        if (btnPrincipal) {
            btnPrincipal.textContent = esModificarInventario ? 'Actualizar Inventario' : 'Registrar Producción';
        }

        // Mostrar/ocultar información de pollos
        if (pollosContainer) {
            pollosContainer.style.display = esSalida || esModificarInventario ? 'none' : '';
        }

        // Mostrar/ocultar merma
        if (merma) {
            merma.parentElement.style.display = esSalida || esModificarInventario ? 'none' : '';
        }

        // En salida, ocultar input cantidad y dejar bultos read-only; en entrada bultos read-only (cálculo automático)
        PRODUCTOS.forEach(p => {
            const cantidadGroup = document.getElementById(`cantidad${p}`)?.parentElement;
            const cantidadInput = document.getElementById(`cantidad${p}`);
            const bultoInput = document.getElementById(`bultos${p}`);
            const pesoInput = document.getElementById(`peso${p}`);
            if (cantidadGroup) cantidadGroup.style.display = esSalida ? 'none' : '';
            if (cantidadInput) cantidadInput.readOnly = esSalida;
            if (bultoInput) bultoInput.readOnly = true;

            // En salida, calcular peso estimado desde la entrada seleccionada
            if (esSalida && pesoInput && produccionEntradaSeleccionada) {
                const pesosEntrada = parseJSON(produccionEntradaSeleccionada.pesos);
                const idx = pesosEntrada.findIndex(x => (x.nombre || x) === p);
                const pesoEnt = idx !== -1 ? parseFloat(pesosEntrada[idx]?.valor ?? pesosEntrada[idx] ?? 0) : 0;
                let pesoSalida = 0;
                if (p === 'PECHUGA' || p === 'PERNIL') {
                    pesoSalida = (pesoEnt * 0.53) + pesoEnt;
                } else if (p === 'ALA HUESO' || p === 'ALA ESP') {
                    pesoSalida = (pesoEnt * 0.40) + pesoEnt;
                } else {
                    pesoSalida = pesoEnt;
                }
                pesoInput.value = pesoSalida.toFixed(2);
            }
        });
        calcResumen();

        // Actualizar etiquetas de peso
        actualizarEtiquetasPeso(tipo);

        // Mostrar/ocultar porcentaje total marinado solo en salida y modificar inventario
        const grupoPorcTotal = document.getElementById('grupoPorcTotal');
        if (grupoPorcTotal) grupoPorcTotal.style.display = (esSalida || esModificarInventario) ? '' : 'none';

        // Mostrar/ocultar porcentaje marinado por producto solo en salida y modificar inventario
        PRODUCTOS.forEach(p => {
            const porcInput = document.getElementById(`porc${p}`);
            if (porcInput) porcInput.parentElement.style.display = (esSalida || esModificarInventario) ? '' : 'none';
        });

        // Reset selección de entrada
        produccionEntradaSeleccionada = null;
        inventarioSeleccionado = null;
        const infoDiv = document.getElementById('infoEntradaSeleccionada');
        if (infoDiv) infoDiv.style.display = 'none';

        // Limpiar todos los inputs al cambiar de modo
        PRODUCTOS.forEach(p => {
            const pesoInput = document.getElementById(`peso${p}`);
            const cantidadInput = document.getElementById(`cantidad${p}`);
            const bultoInput = document.getElementById(`bultos${p}`);
            const porcInput = document.getElementById(`porc${p}`);
            if (pesoInput) pesoInput.value = '';
            if (cantidadInput) cantidadInput.value = '';
            if (bultoInput) bultoInput.value = '';
            if (porcInput) porcInput.value = '';
        });
        if (precioPollo) precioPollo.value = '';
        if (pesoTotalPollo) pesoTotalPollo.value = '';
        if (cantPollo) cantPollo.value = '';
        if (totalPollo) { totalPollo.value = ''; totalPollo.removeAttribute('data-valor'); }
        if (totalPesoProductos) totalPesoProductos.value = '';
        if (merma) merma.value = '';
        if (totalBultos) totalBultos.value = '';
        if (document.getElementById('porcTotalMarinado')) document.getElementById('porcTotalMarinado').value = '';
        calcResumen();
    }

    function calcBultos(p) {
        if (document.getElementById(`cantidad${p}`)?.parentElement?.style.display === 'none') return;
        const cantidad = parseFloat(document.getElementById(`cantidad${p}`).value) || 0;
        const constante = constantes[p] || 0;
        const bultosInput = document.getElementById(`bultos${p}`);
        if (bultosInput) bultosInput.value = (cantidad / constante).toFixed(2);
    }

    function calcResumen() {
        let sumaPesos = 0;
        let sumaBultos = 0;
        PRODUCTOS.forEach(p => {
            sumaPesos += parseFloat(document.getElementById(`peso${p}`).value) || 0;
            sumaBultos += parseFloat(document.getElementById(`bultos${p}`).value) || 0;
        });
        if (totalPesoProductos) totalPesoProductos.value = sumaPesos.toFixed(2);
        const pesoPollo = parseFloat(pesoTotalPollo.value) || 0;
        if (merma) merma.value = (pesoPollo - sumaPesos).toFixed(2);
        if (totalBultos) totalBultos.value = sumaBultos.toFixed(2);
        calcularPorcentajeMarinado();
    }

    function calcularPorcentajeMarinado() {
        const tipo = document.getElementById('selectTipoProduccion').value;
        const esSalida = tipo === 'salida';
        const esModificarInventario = tipo === 'modificar_inventario';
        if (!(esSalida || esModificarInventario)) return;

        const referencia = esSalida ? produccionEntradaSeleccionada : inventarioSeleccionado;
        if (!referencia) return;

        // Para modificar_inventario la base de marinado es el peso de la ENTRADA asociada a la salida
        const pesosEntrada = esModificarInventario ? (referencia.pesosEntrada || []) : parseJSON(referencia.pesos);
        const porcentajesExistentes = esModificarInventario ? (referencia.porcentajes || []) : [];
        let sumaEntrada = 0;
        let sumaSalida = 0;

        PRODUCTOS.forEach((p, i) => {
            const pesoSalida = parseFloat(document.getElementById(`peso${p}`).value) || 0;
            const pesoEnt = i < pesosEntrada.length ? parseFloat(pesosEntrada[i]?.valor ?? pesosEntrada[i] ?? 0) : 0;
            sumaEntrada += pesoEnt;
            sumaSalida += pesoSalida;

            const porcInput = document.getElementById(`porc${p}`);
            if (porcInput) {
                let porcentaje = 0;
                if (pesoEnt > 0) {
                    const cambioPorc = ((pesoSalida - pesoEnt) / pesoEnt) * 100;
                    if (esModificarInventario) {
                        // Fórmula pura vs entrada: (peso_actualizacion - peso_entrada) / peso_entrada
                        porcentaje = cambioPorc;
                    } else {
                        porcentaje = cambioPorc;
                    }
                }
                porcInput.value = porcentaje.toFixed(2) + '%';
            }
        });

        const porcTotal = document.getElementById('porcTotalMarinado');
        if (porcTotal) {
            let porcentajeTotal = 0;
            if (sumaEntrada > 0) {
                const cambioTotal = ((sumaSalida - sumaEntrada) / sumaEntrada) * 100;
                if (esModificarInventario) {
                    // Fórmula pura vs entrada total
                    porcentajeTotal = cambioTotal;
                } else {
                    porcentajeTotal = cambioTotal;
                }
            }
            porcTotal.value = porcentajeTotal.toFixed(2) + '%';
        }
    }

    if (precioPollo && pesoTotalPollo && cantPollo && totalPollo) {
        const parseNumero = (s) => {
            const str = String(s ?? '').replace(/[^0-9.,]/g, '');
            // Formato colombiano: punto = miles, coma = decimal. Quitamos puntos, reemplazamos coma por punto.
            return parseFloat(str.replace(/\./g, '').replace(',', '.')) || 0;
        };
        const formatearInput = (el, valor) => { el.value = formatearMonedaCOP(valor); el.setAttribute('data-valor', valor); };
        const calc = () => {
            const precio = parseNumero(precioPollo.value);
            const peso = parseFloat(pesoTotalPollo.value) || 0;
            const valor = precio * peso;
            formatearInput(precioPollo, precio);
            formatearInput(totalPollo, valor);
            calcResumen();
        };
        precioPollo.addEventListener('input', calc);
        pesoTotalPollo.addEventListener('input', calc);
        precioPollo.addEventListener('blur', () => formatearInput(precioPollo, parseNumero(precioPollo.value)));
        totalPollo.addEventListener('blur', () => formatearInput(totalPollo, parseNumero(totalPollo.getAttribute('data-valor')) || 0));
    }

    PRODUCTOS.forEach(p => {
        const pesoInput = document.getElementById(`peso${p}`);
        if (pesoInput) pesoInput.addEventListener('input', calcResumen);
        const cantidadInput = document.getElementById(`cantidad${p}`);
        if (cantidadInput) cantidadInput.addEventListener('input', () => { calcBultos(p); calcResumen(); });
        const bultoInput = document.getElementById(`bultos${p}`);
        if (bultoInput) {
            bultoInput.readOnly = true;
            bultoInput.addEventListener('input', calcResumen);
        }
    });

    // Selector de tipo
    if (selectTipo) {
        selectTipo.addEventListener('change', (e) => configurarModo(e.target.value));
        configurarModo(selectTipo.value);
    }

    // Show all fields by default
    if (pollosContainer) pollosContainer.style.display = '';
    PRODUCTOS.forEach(p => {
        const bultos = document.getElementById(`bultos${p}Container`);
        if (bultos) bultos.style.display = 'block';
    });
    if (merma) merma.parentElement.style.display = '';
    if (grupoTotalBultos) grupoTotalBultos.style.display = 'block';

    await cargarConstantes();
    await cargarProveedoresSelect();
    PRODUCTOS.forEach(p => calcBultos(p));
    calcResumen();

    // ========================================
    // MODAL SELECCIONAR ENTRADA
    // ========================================
    const modalSeleccionarEntrada = document.getElementById('modalSeleccionarEntrada');
    const tbodySeleccionarEntrada = document.getElementById('tbodySeleccionarEntrada');
    const entradasVacio = document.getElementById('entradasVacio');

    window.abrirModalSeleccionarEntrada = async function abrirModalSeleccionarEntrada() {
        await cargarEntradasDisponibles();
        modalSeleccionarEntrada.classList.add('show');
        document.body.style.overflow = 'hidden';
    };

    window.abrirModalSeleccionar = async function abrirModalSeleccionar() {
        const tipo = selectTipo ? selectTipo.value : '';
        if (tipo === 'modificar_inventario') {
            await abrirModalSeleccionarInventario();
        } else {
            await abrirModalSeleccionarEntrada();
        }
    };

    window.cerrarModalSeleccionarEntrada = function cerrarModalSeleccionarEntrada() {
        modalSeleccionarEntrada.classList.remove('show');
        document.body.style.overflow = '';
    };

    modalSeleccionarEntrada.onclick = (e) => {
        if (e.target === modalSeleccionarEntrada) cerrarModalSeleccionarEntrada();
    };

    async function cargarEntradasDisponibles() {
        try {
            tbodySeleccionarEntrada.innerHTML = '';
            entradasVacio.style.display = 'none';

            const { data, error } = await window.supabaseClient
                .from('produccion')
                .select('id, proveedor, fecha_produccion, producto, peso, cantidad, bultos')
                .eq('tipo', 'entrada')
                .is('marinado', null)
                .order('fecha_produccion', { ascending: false });

            if (error) throw error;

            if (!data || data.length === 0) {
                entradasVacio.style.display = 'block';
                return;
            }

            entradasVacio.style.display = 'none';

            data.forEach(item => {
                const tr = document.createElement('tr');
                const fecha = item.fecha_produccion || '-';
                const proveedor = item.proveedor || '-';

                tr.innerHTML = `
                    <td>${fecha}</td>
                    <td>${proveedor}</td>
                    <td class="text-center">
                        <button class="btn btn-primary btn-sm" onclick="seleccionarEntrada('${item.id}')" title="Seleccionar">Seleccionar</button>
                    </td>
                `;
                tbodySeleccionarEntrada.appendChild(tr);
            });
        } catch (error) {
            console.error('Error cargando entradas:', error);
            mostrarError('Error al cargar producciones de entrada');
            entradasVacio.style.display = 'block';
        }
    }

    window.seleccionarEntrada = async function seleccionarEntrada(id) {
        try {
            const { data, error } = await window.supabaseClient
                .from('produccion')
                .select('id, proveedor, fecha_produccion, producto, peso, cantidad, bultos')
                .eq('id', id)
                .single();

            if (error) throw error;

            console.log('Datos entrada seleccionada:', data);
            console.log('producto:', data.producto, typeof data.producto);
            console.log('peso:', data.peso, typeof data.peso);
            console.log('cantidad:', data.cantidad, typeof data.cantidad);
            console.log('bultos:', data.bultos, typeof data.bultos);

            // Parsear columnas JSONB que vienen como string de Supabase
            const parseJSON = (val) => {
                if (Array.isArray(val)) return val;
                if (typeof val === 'string') {
                    try { return JSON.parse(val); } catch { return []; }
                }
                return [];
            };

            produccionEntradaSeleccionada = {
                id: data.id,
                proveedor: data.proveedor,
                fecha: data.fecha_produccion,
                productos: parseJSON(data.producto),
                pesos: parseJSON(data.peso),
                bultos: parseJSON(data.bultos),
                cantidades: parseJSON(data.cantidad)
            };

            console.log('Parseado:', produccionEntradaSeleccionada);

            // Llenar los inputs de bultos con los valores de la entrada
            produccionEntradaSeleccionada.bultos.forEach((bulto, index) => {
                const producto = produccionEntradaSeleccionada.productos[index];
                const bultoInput = document.getElementById(`bultos${producto}`);
                if (bultoInput) bultoInput.value = bulto.valor || bulto;
            });

            // Llenar los inputs de cantidad con los valores de la entrada
            produccionEntradaSeleccionada.cantidades.forEach((cantidad, index) => {
                const producto = produccionEntradaSeleccionada.productos[index];
                const cantidadInput = document.getElementById(`cantidad${producto}`);
                if (cantidadInput) {
                    cantidadInput.value = cantidad.valor || cantidad;
                    cantidadInput.readOnly = true;
                }
            });

            calcResumen();
            cerrarModalSeleccionarEntrada();

            // Mostrar info debajo del botón
            const infoDiv = document.getElementById('infoEntradaSeleccionada');
            if (infoDiv) {
                infoDiv.innerHTML = `<strong>Fecha:</strong> ${data.fecha_produccion} &nbsp;|&nbsp; <strong>Proveedor:</strong> ${data.proveedor || '-'}`;
                infoDiv.style.display = 'block';
            }

            // Si está en modo salida, calcular peso estimado de salida desde la entrada
            if (document.getElementById('selectTipoProduccion').value === 'salida') {
                PRODUCTOS.forEach(p => {
                    const pesoInput = document.getElementById(`peso${p}`);
                    if (!pesoInput) return;
                    const pesosEntrada = produccionEntradaSeleccionada.pesos;
                    const idx = pesosEntrada.findIndex(x => (x.nombre || x) === p);
                    const pesoEnt = idx !== -1 ? parseFloat(pesosEntrada[idx]?.valor ?? pesosEntrada[idx] ?? 0) : 0;
                    let pesoSalida = 0;
                    if (p === 'PECHUGA' || p === 'PERNIL') {
                        pesoSalida = (pesoEnt * 0.53) + pesoEnt;
                    } else if (p === 'ALA HUESO' || p === 'ALA ESP') {
                        pesoSalida = (pesoEnt * 0.40) + pesoEnt;
                    } else {
                        pesoSalida = pesoEnt;
                    }
                    pesoInput.value = pesoSalida.toFixed(2);
                });
            }
            calcResumen();

            mostrarExito(`Entrada seleccionada: ${data.proveedor} - ${data.fecha_produccion}`);
        } catch (error) {
            console.error('Error seleccionando entrada:', error);
            mostrarError(error.message || 'Error al seleccionar producción');
        }
    };

    // ========================================
    // MODAL SELECCIONAR INVENTARIO
    // ========================================
    const modalSeleccionarInventario = document.getElementById('modalSeleccionarInventario');
    const tbodySeleccionarInventario = document.getElementById('tbodySeleccionarInventario');
    const inventarioVacio = document.getElementById('inventarioVacio');

    window.abrirModalSeleccionarInventario = async function abrirModalSeleccionarInventario() {
        const tipo = selectTipo ? selectTipo.value : '';
        if (tipo === 'modificar_inventario') {
            await cargarSalidasDisponibles();
        } else {
            await cargarInventarioDisponible();
        }
        modalSeleccionarInventario.classList.add('show');
        document.body.style.overflow = 'hidden';
    };

    window.cerrarModalSeleccionarInventario = function cerrarModalSeleccionarInventario() {
        modalSeleccionarInventario.classList.remove('show');
        document.body.style.overflow = '';
    };

    async function cargarInventarioDisponible() {
        try {
            tbodySeleccionarInventario.innerHTML = '';
            if (inventarioVacio) inventarioVacio.style.display = 'none';

            const { data, error } = await window.supabaseClient
                .from('inventario')
                .select('id, proveedor, fecha')
                .order('fecha', { ascending: false });

            if (error) throw error;

            if (!data || data.length === 0) {
                if (inventarioVacio) inventarioVacio.style.display = 'block';
                return;
            }

            data.forEach(item => {
                const tr = document.createElement('tr');
                const fecha = item.fecha || '-';
                const proveedor = item.proveedor || '-';

                tr.innerHTML = `
                    <td>${fecha}</td>
                    <td>${proveedor}</td>
                    <td class="text-center">
                        <button class="btn btn-primary btn-sm" onclick="seleccionarInventario('${item.id}')" title="Seleccionar">Seleccionar</button>
                    </td>
                `;
                tbodySeleccionarInventario.appendChild(tr);
            });
        } catch (error) {
            console.error('Error cargando inventario:', error);
            mostrarError('Error al cargar inventario');
            if (inventarioVacio) inventarioVacio.style.display = 'block';
        }
    }

    // ===== CARGAR SALIDAS DE PRODUCCIÓN DISPONIBLES (para modificar inventario) =====
    async function cargarSalidasDisponibles() {
        try {
            tbodySeleccionarInventario.innerHTML = '';
            if (inventarioVacio) inventarioVacio.style.display = 'none';

            const { data, error } = await window.supabaseClient
                .from('produccion')
                .select('id, proveedor, fecha_produccion, producto, peso, cantidad, bultos, totales_produccion')
                .eq('tipo', 'salida')
                .order('fecha_produccion', { ascending: false });

            if (error) throw error;

            if (!data || data.length === 0) {
                if (inventarioVacio) inventarioVacio.style.display = 'block';
                return;
            }

            if (inventarioVacio) inventarioVacio.style.display = 'none';

            data.forEach(item => {
                const fecha = item.fecha_produccion || '-';
                const proveedor = item.proveedor || '-';

                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${fecha}</td>
                    <td>${proveedor}</td>
                    <td class="text-center">
                        <button class="btn btn-primary btn-sm" onclick="seleccionarSalida('${item.id}')" title="Seleccionar">Seleccionar</button>
                    </td>
                `;
                tbodySeleccionarInventario.appendChild(tr);
            });
        } catch (error) {
            console.error('Error cargando salidas:', error);
            mostrarError('Error al cargar salidas de producción');
            if (inventarioVacio) inventarioVacio.style.display = 'block';
        }
    }

    window.seleccionarSalida = async function seleccionarSalida(id) {
        try {
            const { data, error } = await window.supabaseClient
                .from('produccion')
                .select('id, proveedor, fecha_produccion, producto, peso, cantidad, bultos, totales_produccion, produccion_entrada_id')
                .eq('id', id)
                .eq('tipo', 'salida')
                .single();

            if (error) throw error;

            const parseJSON = (val) => {
                if (Array.isArray(val)) return val;
                if (typeof val === 'string') {
                    try { return JSON.parse(val); } catch { return []; }
                }
                return [];
            };

            const totales = data.totales_produccion || {};
            const porcentajesMap = totales.porcentaje_marinado || {};
            const porcTotalVal = parseFloat(totales.porcentaje_marinado_total || 0);

            // Cargar pesos de la ENTRADA asociada (base para la fórmula de marinado)
            let pesosEntrada = [];
            let productosEntrada = [];
            if (data.produccion_entrada_id) {
                const { data: entData, error: entError } = await window.supabaseClient
                    .from('produccion')
                    .select('producto, peso')
                    .eq('id', data.produccion_entrada_id)
                    .eq('tipo', 'entrada')
                    .single();
                if (!entError && entData) {
                    productosEntrada = parseJSON(entData.producto);
                    pesosEntrada = parseJSON(entData.peso);
                }
            }

            inventarioSeleccionado = {
                id: data.id,
                proveedor: data.proveedor,
                fecha: data.fecha_produccion,
                productos: parseJSON(data.producto),
                pesos: parseJSON(data.peso),
                bultos: parseJSON(data.bultos),
                cantidades: parseJSON(data.cantidad),
                porcentajes: parseJSON(data.producto).map((p, i) => {
                    const val = porcentajesMap[p] !== undefined ? porcentajesMap[p] : 0;
                    return { nombre: p, valor: parseFloat(val) || 0 };
                }),
                pesosBD: parseJSON(data.peso),
                pesosEntrada: pesosEntrada,
                productosEntrada: productosEntrada,
                porcTotalBase: porcTotalVal,
                esSalida: true
            };

            // Llenar los inputs de peso con los valores de la salida
            inventarioSeleccionado.pesos.forEach((pesoObj, index) => {
                const producto = inventarioSeleccionado.productos[index];
                const pesoInput = document.getElementById(`peso${producto}`);
                if (pesoInput) pesoInput.value = pesoObj.valor || pesoObj;
            });

            // Llenar los inputs de bultos con los valores de la salida
            inventarioSeleccionado.bultos.forEach((bultoObj, index) => {
                const producto = inventarioSeleccionado.productos[index];
                const bultoInput = document.getElementById(`bultos${producto}`);
                if (bultoInput) bultoInput.value = bultoObj.valor || bultoObj;
            });

            // Llenar los inputs de porcentaje marinado
            inventarioSeleccionado.porcentajes.forEach((porcObj, index) => {
                const producto = inventarioSeleccionado.productos[index];
                const porcInput = document.getElementById(`porc${producto}`);
                if (porcInput) {
                    const val = typeof porcObj === 'object' ? (porcObj.valor || porcObj) : porcObj;
                    porcInput.value = (parseFloat(val) || 0).toFixed(2) + '%';
                }
            });

            // Guardar marinado total existente como base para recalcular
            const porcTotalInput = document.getElementById('porcTotalMarinado');
            if (porcTotalInput) {
                porcTotalInput.setAttribute('data-base', inventarioSeleccionado.porcTotalBase);
                porcTotalInput.value = inventarioSeleccionado.porcTotalBase.toFixed(2) + '%';
            }

            // Llenar cantidades si existen
            inventarioSeleccionado.cantidades.forEach((cantObj, index) => {
                const producto = inventarioSeleccionado.productos[index];
                const cantInput = document.getElementById(`cantidad${producto}`);
                if (cantInput) cantInput.value = cantObj.valor || cantObj;
            });

            calcResumen();
            cerrarModalSeleccionarInventario();

            const infoDiv = document.getElementById('infoEntradaSeleccionada');
            if (infoDiv) {
                infoDiv.innerHTML = `<strong>Fecha:</strong> ${data.fecha_produccion} &nbsp;|&nbsp; <strong>Proveedor:</strong> ${data.proveedor || '-'}`;
                infoDiv.style.display = 'block';
            }

            mostrarExito(`Salida seleccionada: ${data.proveedor} - ${data.fecha_produccion}`);
        } catch (error) {
            console.error('Error seleccionando salida:', error);
            mostrarError(error.message || 'Error al seleccionar salida de producción');
        }
    };

    window.seleccionarInventario = async function seleccionarInventario(id) {
        try {
            const { data, error } = await window.supabaseClient
                .from('inventario')
                .select('id, proveedor, fecha, producto, peso, cantidad, bultos, porcentajes')
                .eq('id', id)
                .single();

            if (error) throw error;

            const parseJSON = (val) => {
                if (Array.isArray(val)) return val;
                if (typeof val === 'string') {
                    try { return JSON.parse(val); } catch { return []; }
                }
                return [];
            };

            inventarioSeleccionado = {
                id: data.id,
                proveedor: data.proveedor,
                fecha: data.fecha,
                productos: parseJSON(data.producto),
                pesos: parseJSON(data.peso),
                bultos: parseJSON(data.bultos),
                cantidades: parseJSON(data.cantidad),
                porcentajes: parseJSON(data.porcentajes),
                pesosBD: parseJSON(data.peso)
            };

            // Llenar los inputs de peso con los valores del inventario
            inventarioSeleccionado.pesos.forEach((pesoObj, index) => {
                const producto = inventarioSeleccionado.productos[index];
                const pesoInput = document.getElementById(`peso${producto}`);
                if (pesoInput) pesoInput.value = pesoObj.valor || pesoObj;
            });

            // Llenar los inputs de bultos con los valores del inventario
            inventarioSeleccionado.bultos.forEach((bultoObj, index) => {
                const producto = inventarioSeleccionado.productos[index];
                const bultoInput = document.getElementById(`bultos${producto}`);
                if (bultoInput) bultoInput.value = bultoObj.valor || bultoObj;
            });

            // Llenar los inputs de porcentaje marinado
            inventarioSeleccionado.porcentajes.forEach((porcObj, index) => {
                const producto = inventarioSeleccionado.productos[index];
                const porcInput = document.getElementById(`porc${producto}`);
                if (porcInput) {
                    const val = typeof porcObj === 'object' ? (porcObj.valor || porcObj) : porcObj;
                    porcInput.value = (parseFloat(val) || 0).toFixed(2) + '%';
                }
            });

            // Guardar marinado total existente como base para recalcular
            const porcTotalInput = document.getElementById('porcTotalMarinado');
            if (porcTotalInput) {
                const baseTotal = Array.isArray(inventarioSeleccionado.porcentajes)
                    ? inventarioSeleccionado.porcentajes.reduce((acc, p) => acc + (parseFloat(p?.valor ?? p) || 0), 0) / (inventarioSeleccionado.porcentajes.length || 1)
                    : 0;
                porcTotalInput.setAttribute('data-base', baseTotal);
                porcTotalInput.value = baseTotal.toFixed(2) + '%';
            }

            // Llenar cantidades si existen
            inventarioSeleccionado.cantidades.forEach((cantObj, index) => {
                const producto = inventarioSeleccionado.productos[index];
                const cantInput = document.getElementById(`cantidad${producto}`);
                if (cantInput) cantInput.value = cantObj.valor || cantObj;
            });

            calcResumen();
            cerrarModalSeleccionarInventario();

            const infoDiv = document.getElementById('infoEntradaSeleccionada');
            if (infoDiv) {
                infoDiv.innerHTML = `<strong>Fecha:</strong> ${data.fecha} &nbsp;|&nbsp; <strong>Proveedor:</strong> ${data.proveedor || '-'}`;
                infoDiv.style.display = 'block';
            }

            mostrarExito(`Inventario seleccionado: ${data.proveedor} - ${data.fecha}`);
        } catch (error) {
            console.error('Error seleccionando inventario:', error);
            mostrarError(error.message || 'Error al seleccionar inventario');
        }
    };

    // ========================================
    // FORM SUBMIT
    // ========================================
    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const tipo = selectTipo.value;

        // Validar campos requeridos
        const fechaProduccion = document.getElementById('fechaProduccion').value;
        if (!fechaProduccion) {
            mostrarError('Selecciona la fecha de producción');
            return;
        }

        if (tipo === 'entrada') {
            const proveedor = document.getElementById('selectProveedor').value;
            if (!proveedor) {
                mostrarError('Selecciona un proveedor');
                return;
            }
        }

        if (tipo === 'modificar_inventario' && !inventarioSeleccionado) {
            mostrarError('Seleccione un inventario para modificar');
            return;
        }

        const productos = [], pesos = [], cantidades = [], bultos = [];

        PRODUCTOS.forEach(p => {
            const peso = parseFloat(document.getElementById(`peso${p}`).value) || 0;
            const cantidad = parseFloat(document.getElementById(`cantidad${p}`).value) || 0;
            const bulto = parseFloat(document.getElementById(`bultos${p}`).value) || 0;
            const porc = parseFloat(document.getElementById(`porc${p}`)?.value?.replace('%','') || 0) || 0;

            productos.push({ nombre: p, peso, cantidad, porcentaje: porc });
            pesos.push({ nombre: p, valor: peso });
            cantidades.push({ nombre: p, valor: cantidad });
            bultos.push({ nombre: p, valor: bulto });
        });

        const pesoTotalPollo = parseFloat(document.getElementById('pesoTotalPollo').value) || 0;
        const proveedor = tipo === 'entrada' ? document.getElementById('selectProveedor').value : (tipo === 'modificar_inventario' ? inventarioSeleccionado?.proveedor : (produccionEntradaSeleccionada?.proveedor || null));

        const pollosObj = {
            precioUnitario: parseFloat(precioPollo.getAttribute('data-valor')) || 0,
            cantidad: parseFloat(cantPollo.value) || 0,
            pesoTotal: pesoTotalPollo,
            total: parseFloat(totalPollo.getAttribute('data-valor')) || 0
        };

        const totalPeso = parseFloat(totalPesoProductos.value) || 0;
        const mermaVal = tipo === 'entrada' ? (parseFloat(merma.value) || 0) : null;
        const totalBultosVal = parseFloat(totalBultos.value) || 0;

        // Porcentajes de marinado por producto
        const porcentajesMarinado = {};
        PRODUCTOS.forEach(p => {
            const val = document.getElementById(`porc${p}`)?.value || '0%';
            porcentajesMarinado[p] = parseFloat(val.replace('%','')) || 0;
        });
        const porcTotalMarinadoVal = parseFloat(document.getElementById('porcTotalMarinado')?.value?.replace('%','') || 0) || 0;

        const totalesProduccion = {
            total_peso_productos: totalPeso,
            total_bultos: totalBultosVal,
            porcentaje_marinado: porcentajesMarinado,
            porcentaje_marinado_total: porcTotalMarinadoVal
        };
        if (tipo === 'entrada') {
            totalesProduccion.merma = mermaVal;
        }

        try {
            console.log('Enviando a registrar:', { tipo, fecha: fechaProduccion, proveedor, produccion_entrada_id: produccionEntradaSeleccionada?.id || null });

            if (tipo === 'salida') {
                await registrarSalida({
                    productos,
                    pesos,
                    cantidades,
                    bultos,
                    totalesProduccion,
                    fecha: fechaProduccion,
                    proveedor: produccionEntradaSeleccionada?.proveedor || null,
                    produccion_entrada_id: produccionEntradaSeleccionada?.id || null
                });
                // Marcar la entrada seleccionada como marinada
                if (produccionEntradaSeleccionada?.id) {
                    await window.supabaseClient
                        .from('produccion')
                        .update({ marinado: 'si' })
                        .eq('id', produccionEntradaSeleccionada.id);
                }
                // No mostrar mensaje aquí (lo hace registrarSalida)
                // Limpiar form completamente al registrar salida
                form.reset();
                produccionEntradaSeleccionada = null;
                inventarioSeleccionado = null;
                const infoDiv = document.getElementById('infoEntradaSeleccionada');
                if (infoDiv) infoDiv.style.display = 'none';
                PRODUCTOS.forEach(p => {
                    const pesoInput = document.getElementById(`peso${p}`);
                    const cantidadInput = document.getElementById(`cantidad${p}`);
                    const bultoInput = document.getElementById(`bultos${p}`);
                    const porcInput = document.getElementById(`porc${p}`);
                    if (pesoInput) { pesoInput.readOnly = false; pesoInput.value = ''; }
                    if (cantidadInput) { cantidadInput.readOnly = false; cantidadInput.value = ''; }
                    if (bultoInput) bultoInput.value = '';
                    if (porcInput) porcInput.value = '';
                });
                if (precioPollo) precioPollo.value = '';
                if (pesoTotalPollo) pesoTotalPollo.value = '';
                if (cantPollo) cantPollo.value = '';
                if (totalPollo) { totalPollo.value = ''; totalPollo.removeAttribute('data-valor'); }
                if (totalPesoProductos) totalPesoProductos.value = '';
                if (merma) merma.value = '';
                if (totalBultos) totalBultos.value = '';
                if (document.getElementById('porcTotalMarinado')) document.getElementById('porcTotalMarinado').value = '';
                calcResumen();
            } else if (tipo === 'modificar_inventario') {
                await actualizarInventario({
                    productos,
                    pesos,
                    cantidades,
                    bultos,
                    totalesProduccion,
                    fecha: fechaProduccion,
                    proveedor: inventarioSeleccionado?.proveedor || null,
                    inventario_id: inventarioSeleccionado?.id || null
                });
                mostrarExito(`Inventario actualizado correctamente`);
                form.reset();
                produccionEntradaSeleccionada = null;
                inventarioSeleccionado = null;
                const infoDiv = document.getElementById('infoEntradaSeleccionada');
                if (infoDiv) infoDiv.style.display = 'none';
                PRODUCTOS.forEach(p => {
                    const pesoInput = document.getElementById(`peso${p}`);
                    if (pesoInput) pesoInput.readOnly = false;
                    const cantidadInput = document.getElementById(`cantidad${p}`);
                    if (cantidadInput) { cantidadInput.readOnly = false; cantidadInput.value = ''; }
                    const bultoInput = document.getElementById(`bultos${p}`);
                    if (bultoInput) bultoInput.value = '';
                    const porcInput = document.getElementById(`porc${p}`);
                    if (porcInput) porcInput.value = '';
                });
                if (precioPollo) precioPollo.value = '';
                if (pesoTotalPollo) pesoTotalPollo.value = '';
                if (cantPollo) cantPollo.value = '';
                if (totalPollo) { totalPollo.value = ''; totalPollo.removeAttribute('data-valor'); }
                if (totalPesoProductos) totalPesoProductos.value = '';
                if (merma) merma.value = '';
                if (totalBultos) totalBultos.value = '';
                if (document.getElementById('porcTotalMarinado')) document.getElementById('porcTotalMarinado').value = '';
                calcResumen();
            } else {
                await registrarEntrada({
                    productos,
                    pesos,
                    cantidades,
                    bultos,
                    pollos: pollosObj,
                    totalesProduccion,
                    fecha: fechaProduccion,
                    proveedor,
                    tipo,
                    produccion_entrada_id: produccionEntradaSeleccionada?.id || null
                });
                mostrarExito(`Entrada registrada correctamente`);
                form.reset();
                produccionEntradaSeleccionada = null;
                const infoDiv = document.getElementById('infoEntradaSeleccionada');
                if (infoDiv) infoDiv.style.display = 'none';
                PRODUCTOS.forEach(p => {
                    const pesoInput = document.getElementById(`peso${p}`);
                    if (pesoInput) pesoInput.readOnly = false;
                    const cantidadInput = document.getElementById(`cantidad${p}`);
                    if (cantidadInput) { cantidadInput.readOnly = false; cantidadInput.value = ''; }
                    const bultoInput = document.getElementById(`bultos${p}`);
                    if (bultoInput) bultoInput.value = '';
                });
                calcResumen();
            }
        } catch (error) {
            console.error('Error registrando producción:', error);
            mostrarError(error.message || 'Error al registrar producción');
        }
    });

    // ========================================
    // ACTUALIZAR INVENTARIO (modificar inventario desde salida de producción)
    // ========================================
    async function actualizarInventario(datos) {
        const { productos, pesos, cantidades, bultos, totalesProduccion, fecha, inventario_id } = datos;

        if (!inventarioSeleccionado || !inventarioSeleccionado.esSalida) {
            throw new Error('No hay salida de producción seleccionada para modificar el inventario');
        }

        const parseJSON = (val) => {
            if (Array.isArray(val)) return val;
            if (typeof val === 'string') {
                try { return JSON.parse(val); } catch { return []; }
            }
            return [];
        };

        // Pesos originales de la salida seleccionada (base)
        const pesosOriginales = inventarioSeleccionado.pesosBD || inventarioSeleccionado.pesos || [];

        // Calcular delta por producto (nuevo - original de la salida)
        const deltaPesos = pesos.map((p, i) => {
            const nuevo = parseFloat(p.valor) || 0;
            const original = pesosOriginales[i] ? parseFloat(pesosOriginales[i].valor || pesosOriginales[i] || 0) : 0;
            return nuevo - original;
        });

        // Buscar el registro de inventario por proveedor y fecha de la salida
        const proveedor = inventarioSeleccionado.proveedor;
        const fechaRegistro = inventarioSeleccionado.fecha || fecha;

        const { data: actualInventario, error: leerError } = await window.supabaseClient
            .from('inventario')
            .select('id, peso, cantidad, bultos, porcentajes')
            .eq('proveedor', proveedor)
            .eq('fecha', fechaRegistro)
            .maybeSingle();

        if (leerError) throw leerError;

        if (!actualInventario) {
            throw new Error(`No existe un registro de inventario para el proveedor "${proveedor}" y fecha "${fechaRegistro}"`);
        }

        const pesosActuales = parseJSON(actualInventario.peso) || [];
        const cantidadesActuales = parseJSON(actualInventario.cantidad) || [];
        const bultosActuales = parseJSON(actualInventario.bultos) || [];
        const porcentajesActuales = parseJSON(actualInventario.porcentajes) || [];

        // Aplicar solo el delta de peso a los pesos actuales del inventario
        const pesosActualizados = pesosActuales.map((p, i) => {
            const delta = deltaPesos[i] || 0;
            return parseFloat((parseFloat(p || 0) + delta).toFixed(2));
        });

        // Las cantidades y bultos se mantienen igual (solo varían los pesos por el delta)
        const cantidadesActualizados = cantidadesActuales.map((c, i) => parseFloat((parseFloat(c || 0)).toFixed(2)));
        const bultosActualizados = bultosActuales.map((b, i) => parseFloat((parseFloat(b || 0)).toFixed(2)));

        // Porcentajes de marinado: se guardan tal cual se recalcularon en la UI
        const porcentajesNuevos = productos.map((p, i) => {
            const val = document.getElementById(`porc${p.nombre}`)?.value || '0%';
            return parseFloat(val.replace('%', '')) || 0;
        });

        const pesoTotal = pesosActualizados.reduce((acc, p) => acc + (parseFloat(p) || 0), 0);
        const totalBultosVal = bultosActualizados.reduce((acc, b) => acc + (parseFloat(b) || 0), 0);
        const porcTotalMarinadoVal = parseFloat(totalesProduccion?.porcentaje_marinado_total || 0);

        const { error } = await window.supabaseClient
            .from('inventario')
            .update({
                producto: productos.map(p => p.nombre),
                peso: pesosActualizados,
                cantidad: cantidadesActualizados,
                bultos: bultosActualizados,
                porcentajes: porcentajesNuevos,
                peso_total: pesoTotal,
                porcentaje_marinado_total: porcTotalMarinadoVal,
                fecha: fechaRegistro,
                proveedor: proveedor
            })
            .eq('id', actualInventario.id);

        if (error) throw error;
    }

    // ===== HISTORIAL PRODUCCIÓN =====
    async function cargarHistorialProduccion() {
        try {
            const tipo = filtroTipoHistorial ? filtroTipoHistorial.value : 'todos';
            let query = window.supabaseClient
                .from('produccion')
                .select('id, fecha_produccion, tipo, proveedor, totales_produccion, producto, peso, cantidad, bultos, marinado, pollos')
                .order('fecha_produccion', { ascending: false });

            if (tipo === 'entrada' || tipo === 'salida') {
                query = query.eq('tipo', tipo);
            }

            const { data, error } = await query;
            if (error) throw error;

            if (!data || data.length === 0) {
                tbodyHistorialProduccion.innerHTML = `<tr><td colspan="8" class="text-center" style="color:var(--text-secondary);padding:1rem;">No hay registros</td></tr>`;
                return;
            }

            tbodyHistorialProduccion.innerHTML = '';
            data.forEach((r, idx) => {
                const totales = r.totales_produccion || {};
                const totalPeso = parseFloat(totales.total_peso_productos || 0);
                const totalBultos = parseFloat(totales.total_bultos || 0);
                const merma = parseFloat(totales.merma || 0);
                const marinado = r.tipo === 'salida' ? 'Sí' : 'No';
                const pollos = r.pollos || {};
                const productos = parseJSON(r.producto);
                const pesos = parseJSON(r.peso);
                const cantidades = parseJSON(r.cantidad);
                const bultosArr = parseJSON(r.bultos);

                const detalleRows = productos.map((p, i) => {
                    const pesoVal = parseFloat(pesos[i]?.valor ?? pesos[i] ?? 0) || 0;
                    const cantVal = parseFloat(cantidades[i]?.valor ?? cantidades[i] ?? 0) || 0;
                    const bultosVal = parseFloat(bultosArr[i]?.valor ?? bultosArr[i] ?? 0) || 0;
                    return `
                    <tr>
                        <td style="text-align:center">${i+1}</td>
                        <td>${escapeHtml(p.nombre || p)}</td>
                        <td class="text-center">${pesoVal.toFixed(2)} KG</td>
                        <td class="text-center">${cantVal.toFixed(2)}</td>
                        <td class="text-center">${bultosVal.toFixed(2)}</td>
                    </tr>
                    `;
                }).join('');

                const mostrarMerma = r.tipo === 'entrada' ? `<td class="text-center">${merma.toFixed(2)} KG</td>` : `<td class="text-center">-</td>`;

                const tr = document.createElement('tr');
                tr.innerHTML = `
                    <td>${r.fecha_produccion || '-'}</td>
                    <td><span class="badge badge-${r.tipo === 'entrada' ? 'entrada' : 'salida'}">${r.tipo || '-'}</span></td>
                    <td>${escapeHtml(r.proveedor || '-')}</td>
                    <td class="text-mono text-primary">${totalPeso.toFixed(2)} KG</td>
                    <td class="text-center">${totalBultos.toFixed(2)}</td>
                    <td class="text-center">${marinado}</td>
                    ${mostrarMerma}
                    <td style="text-align:center">
                        <button class="btn btn-secondary btn-sm" onclick="toggleDetalleHistorial(${idx})">Detalle ▾</button>
                        ${esAdmin ? `<button class="btn btn-danger btn-sm" onclick="eliminarProduccion('${r.id}', '${r.tipo}')" style="margin-left:0.25rem;" title="Eliminar">🗑️</button>` : ''}
                    </td>
                `;
                tbodyHistorialProduccion.appendChild(tr);

                // Fila de detalle (oculta por defecto)
                const trDetalle = document.createElement('tr');
                trDetalle.id = `detalleHistorial-${idx}`;
                trDetalle.style.display = 'none';
                trDetalle.innerHTML = `
                    <td colspan="8">
                        <div style="background:var(--background-color);padding:1rem;border-radius:var(--border-radius-sm);margin-top:0.5rem;">
                            <table style="width:100%;font-size:0.8rem;">
                                <thead>
                                    <tr><th>#</th><th>Producto</th><th style="text-align:center">Peso (KG)</th><th style="text-align:center">Cantidad</th><th style="text-align:center">Bultos</th></tr>
                                </thead>
                                <tbody>${detalleRows}</tbody>
                            </table>
                            ${r.tipo === 'entrada' && pollos.precioUnitario ? `<div style="margin-top:0.75rem;font-size:0.85rem;"><strong>Compra pollos:</strong> Precio/KG ${formatearMonedaCOP(parseFloat(pollos.precioUnitario) || 0)} | Total ${formatearMonedaCOP(parseFloat(pollos.total) || 0)}</div>` : ''}
                        </div>
                    </td>
                `;
                tbodyHistorialProduccion.appendChild(trDetalle);
            });
        } catch (error) {
            console.error('Error cargando historial:', error);
            mostrarError('Error al cargar historial');
        }
    }

    window.toggleDetalleHistorial = function (idx) {
        const tr = document.getElementById(`detalleHistorial-${idx}`);
        if (!tr) return;
        const mostrar = tr.style.display === 'none';
        tr.style.display = mostrar ? 'table-row' : 'none';
    };

    if (btnHistorialProduccion) {
        btnHistorialProduccion.addEventListener('click', () => {
            cargarHistorialProduccion();
            modalHistorialProduccion.classList.add('show');
            document.body.style.overflow = 'hidden';
        });
    }

    function cerrarHistorial() {
        modalHistorialProduccion.classList.remove('show');
        document.body.style.overflow = '';
    }

    if (btnCerrarHistorial) btnCerrarHistorial.addEventListener('click', cerrarHistorial);
    if (btnCerrarHistorialBtn) btnCerrarHistorialBtn.addEventListener('click', cerrarHistorial);
    modalHistorialProduccion.addEventListener('click', (e) => { if (e.target === modalHistorialProduccion) cerrarHistorial(); });
    if (filtroTipoHistorial) filtroTipoHistorial.addEventListener('change', cargarHistorialProduccion);
});

// ===== ELIMINAR PRODUCCIÓN EN CASCADA =====
window.eliminarProduccion = async function(id, tipo) {
    if (!confirm(`¿Eliminar este registro de ${tipo}? Se eliminará en cascada: ${tipo === 'salida' ? 'salida → entrada' : 'entrada → salidas asociadas'}.`)) return;
    
    try {
        if (tipo === 'salida') {
            // 1. Obtener la salida para conseguir produccion_entrada_id
            const { data: salida, error: salError } = await window.supabaseClient
                .from('produccion')
                .select('produccion_entrada_id')
                .eq('id', id)
                .single();
            
            if (salError) throw salError;
            
            // 2. Eliminar la salida
            const { error: delSalError } = await window.supabaseClient
                .from('produccion')
                .delete()
                .eq('id', id);
            
            if (delSalError) throw delSalError;
            
            // 3. Si tiene entrada asociada, eliminarla también
            if (salida?.produccion_entrada_id) {
                const { error: delEntError } = await window.supabaseClient
                    .from('produccion')
                    .delete()
                    .eq('id', salida.produccion_entrada_id);
                
                if (delEntError) throw delEntError;
            }
            
            mostrarExito('Salida y entrada asociada eliminadas correctamente');
        } else {
            // Es entrada: buscar salidas asociadas y eliminarlas primero
            const { data: salidas, error: findError } = await window.supabaseClient
                .from('produccion')
                .select('id')
                .eq('produccion_entrada_id', id)
                .eq('tipo', 'salida');
            
            if (findError) throw findError;
            
            // Eliminar salidas asociadas
            if (salidas && salidas.length > 0) {
                for (const s of salidas) {
                    const { error: delSalError } = await window.supabaseClient
                        .from('produccion')
                        .delete()
                        .eq('id', s.id);
                    if (delSalError) throw delSalError;
                }
            }
            
            // Eliminar la entrada
            const { error: delEntError } = await window.supabaseClient
                .from('produccion')
                .delete()
                .eq('id', id);
            
            if (delEntError) throw delEntError;
            
            mostrarExito('Entrada y salidas asociadas eliminadas correctamente');
        }
        
        // Recargar historial
        await cargarHistorialProduccion();
    } catch (error) {
        console.error('Error eliminando producción:', error);
        mostrarError('Error al eliminar producción');
    }
};
