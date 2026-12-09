// Salida de producción - registra salida y suma al inventario existente por proveedor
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
            fecha_produccion: fecha || new Date().toISOString().split('T')[0],
            proveedor: proveedor || null,
            produccion_entrada_id: produccion_entrada_id || null
        };

        const { error } = await window.supabaseClient
            .from('produccion')
            .insert(insertData);

        if (error) throw error;

        // Buscar si ya existe inventario para este proveedor
        const { data: existente, error: selectError } = await window.supabaseClient
            .from('inventario')
            .select('peso, cantidad, bultos, producto')
            .eq('proveedor', proveedor)
            .maybeSingle();

        let nuevoPeso, nuevaCantidad, nuevosBultos;

        if (selectError) {
            throw selectError;
        }

        if (existente) {
            // Sumar al existente
            const parseJSON = (val) => {
                if (Array.isArray(val)) return val;
                if (typeof val === 'string') {
                    try { return JSON.parse(val); } catch { return []; }
                }
                return [];
            };
            const pesosExistentes = parseJSON(existente.peso);
            const cantidadesExistentes = parseJSON(existente.cantidad);
            const bultosExistentes = parseJSON(existente.bultos);
            const productosExistentes = parseJSON(existente.producto);

            // Combinar: para cada producto de la salida, sumar o agregar
            const productosMap = {};
            productosExistentes.forEach((p, i) => {
                productosMap[p] = { peso: pesosExistentes[i] || 0, cantidad: cantidadesExistentes[i] || 0, bultos: bultosExistentes[i] || 0 };
            });

            productos.forEach((p, i) => {
                const nombre = p.nombre;
                const pesoNuevo = pesos[i]?.valor || 0;
                const cantidadNueva = cantidades[i]?.valor || 0;
                const bultosNuevo = bultos[i]?.valor || 0;

                if (productosMap[nombre]) {
                    productosMap[nombre].peso += pesoNuevo;
                    productosMap[nombre].cantidad += cantidadNueva;
                    productosMap[nombre].bultos += bultosNuevo;
                } else {
                    productosMap[nombre] = { peso: pesoNuevo, cantidad: cantidadNueva, bultos: bultosNuevo };
                }
            });

            const prodsFinales = Object.keys(productosMap);
            nuevoPeso = prodsFinales.map(p => productosMap[p].peso);
            nuevaCantidad = prodsFinales.map(p => productosMap[p].cantidad);
            nuevosBultos = prodsFinales.map(p => productosMap[p].bultos);

            // Actualizar el registro existente
            const { error: invError } = await window.supabaseClient
                .from('inventario')
                .update({
                    producto: prodsFinales,
                    peso: nuevoPeso,
                    cantidad: nuevaCantidad,
                    bultos: nuevosBultos,
                    proveedor: proveedor || null
                })
                .eq('proveedor', proveedor);

            if (invError) throw invError;
        } else {
            // Crear nuevo registro para este proveedor (upsert para evitar duplicados)
            const { error: invError } = await window.supabaseClient
                .from('inventario')
                .upsert({
                    producto: productos.map(p => p.nombre),
                    peso: pesos.map(p => p.valor),
                    cantidad: cantidades.map(p => p.valor),
                    bultos: bultos.map(p => p.valor),
                    proveedor: proveedor || null
                }, {
                    onConflict: 'proveedor',
                    ignoreDuplicates: false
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
