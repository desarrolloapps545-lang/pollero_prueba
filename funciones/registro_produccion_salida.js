// Salida de producción - registra salida y suma al inventario existente por proveedor y fecha
async function registrarSalida(datos) {
    const { productos, pesos, cantidades, bultos, totalesProduccion, fecha, proveedor, produccion_entrada_id } = datos;

    if (!productos) {
        mostrarError('Productos no definidos');
        return;
    }

    if (!proveedor) {
        mostrarError('Selecciona un proveedor para registrar la salida');
        return;
    }

    const fechaRegistro = fecha || new Date().toISOString().split('T')[0];

    try {
        // Insertar en tabla produccion con tipo 'salida'
        const insertData = {
            producto: productos.map(p => p.nombre),
            peso: pesos,
            cantidad: cantidades,
            bultos: bultos,
            pollos: null,
            totales_produccion: totalesProduccion || null,
            tipo: 'salida',
            fecha_produccion: fechaRegistro,
            proveedor: proveedor || null,
            produccion_entrada_id: produccion_entrada_id || null
        };

        const { data: salidaInsertada, error } = await window.supabaseClient
            .from('produccion')
            .insert(insertData)
            .select();

        if (error) throw error;
        const salidaId = salidaInsertada?.[0]?.id || null;

        // Calcular porcentajes de marinado por producto para el inventario
        const parseJSON = (val) => {
            if (Array.isArray(val)) return val;
            if (typeof val === 'string') {
                try { return JSON.parse(val); } catch { return []; }
            }
            return [];
        };

        // Obtener pesos de entrada desde produccion_entrada_id para calcular porcentaje
        let pesosEntrada = [];
        let productosEntrada = [];
        if (produccion_entrada_id) {
            const { data: entradaData, error: entError } = await window.supabaseClient
                .from('produccion')
                .select('producto, peso')
                .eq('id', produccion_entrada_id)
                .single();
            if (!entError && entradaData) {
                productosEntrada = parseJSON(entradaData.producto);
                pesosEntrada = parseJSON(entradaData.peso);
            }
        }

        const porcentajes = productos.map((p, i) => {
            const pesoSalida = pesos[i]?.valor || 0;
            const pesoEnt = pesosEntrada[i] !== undefined ? parseFloat(pesosEntrada[i]?.valor ?? pesosEntrada[i] ?? 0) : 0;
            let porc = 0;
            if (pesoEnt > 0) {
                porc = ((pesoSalida - pesoEnt) / pesoEnt) * 100;
            }
            return parseFloat(porc.toFixed(2));
        });

        // Buscar si ya existe inventario para este proveedor y fecha
        const { data: existente, error: selectError } = await window.supabaseClient
            .from('inventario')
            .select('id, peso, cantidad, bultos, producto, porcentajes')
            .eq('proveedor', proveedor)
            .eq('fecha', fechaRegistro)
            .maybeSingle();

        if (selectError) {
            throw selectError;
        }

        let nuevoPeso, nuevaCantidad, nuevosBultos, nuevosPorcentajes;

        if (existente) {
            // Sumar al existente (actualizar solo el registro específico por id, no todos los del proveedor/fecha)
            const inventarioId = existente.id;
            const pesosExistentes = parseJSON(existente.peso);
            const cantidadesExistentes = parseJSON(existente.cantidad);
            const bultosExistentes = parseJSON(existente.bultos);
            const productosExistentes = parseJSON(existente.producto);
            const porcentajesExistentes = parseJSON(existente.porcentajes);

            const productosMap = {};
            productosExistentes.forEach((p, i) => {
                productosMap[p] = {
                    peso: pesosExistentes[i] || 0,
                    cantidad: cantidadesExistentes[i] || 0,
                    bultos: bultosExistentes[i] || 0,
                    porc: porcentajesExistentes[i] || 0
                };
            });

            productos.forEach((p, i) => {
                const nombre = p.nombre;
                const pesoNuevo = pesos[i]?.valor || 0;
                const cantidadNueva = cantidades[i]?.valor || 0;
                const bultosNuevo = bultos[i]?.valor || 0;
                const porcNuevo = porcentajes[i] || 0;

                if (productosMap[nombre]) {
                    productosMap[nombre].peso += pesoNuevo;
                    productosMap[nombre].cantidad += cantidadNueva;
                    productosMap[nombre].bultos += bultosNuevo;
                    productosMap[nombre].porc = porcNuevo;
                } else {
                    productosMap[nombre] = { peso: pesoNuevo, cantidad: cantidadNueva, bultos: bultosNuevo, porc: porcNuevo };
                }
            });

            const prodsFinales = Object.keys(productosMap);
            nuevoPeso = prodsFinales.map(p => productosMap[p].peso);
            nuevaCantidad = prodsFinales.map(p => productosMap[p].cantidad);
            nuevosBultos = prodsFinales.map(p => productosMap[p].bultos);
            nuevosPorcentajes = prodsFinales.map(p => productosMap[p].porc);
            const pesoTotalSalida = nuevoPeso.reduce((acc, p) => acc + p, 0);
            const porcentajeMarinadoTotal = totalesProduccion?.porcentaje_marinado_total ?? 0;

            const { error: invError } = await window.supabaseClient
                .from('inventario')
                .update({
                    producto: prodsFinales,
                    peso: nuevoPeso,
                    cantidad: nuevaCantidad,
                    bultos: nuevosBultos,
                    porcentajes: nuevosPorcentajes,
                    peso_total: pesoTotalSalida,
                    porcentaje_marinado_total: parseFloat(porcentajeMarinadoTotal.toFixed(2)),
                    produccion_salida_id: salidaId,
                    proveedor: proveedor || null,
                    fecha: fechaRegistro
                })
                .eq('id', inventarioId);

            if (invError) throw invError;
        } else {
            // Crear nuevo registro para este proveedor y fecha
            const pesoTotalSalida = pesos.reduce((acc, p) => acc + (parseFloat(p.valor) || 0), 0);
            const porcentajeMarinadoTotal = totalesProduccion?.porcentaje_marinado_total ?? 0;

            const { error: invError } = await window.supabaseClient
                .from('inventario')
                .insert({
                    producto: productos.map(p => p.nombre),
                    peso: pesos.map(p => p.valor),
                    cantidad: cantidades.map(p => p.valor),
                    bultos: bultos.map(p => p.valor),
                    porcentajes: porcentajes,
                    peso_total: pesoTotalSalida,
                    porcentaje_marinado_total: parseFloat(porcentajeMarinadoTotal.toFixed(2)),
                    produccion_salida_id: salidaId,
                    proveedor: proveedor || null,
                    fecha: fechaRegistro
                });

            if (invError) throw invError;
        }

        mostrarExito('Salida registrada en producción');
    } catch (error) {
        console.error('Error registrando salida:', error);
        mostrarError(error.message || 'Error al registrar salida');
    }
}

window.registrarSalida = registrarSalida;
