// Registro de producción - entrada o salida
async function registrarEntrada(datos) {
    const { productos, pesos, cantidades, bultos, pollos, totalesProduccion, fecha, proveedor, tipo, produccion_entrada_id } = datos;

    if (!productos) {
        mostrarError('Productos no definidos');
        return;
    }

    try {
        console.log('Datos recibidos:', { fecha, proveedor, tipo, produccion_entrada_id });

        const insertData = {
            producto: productos.map(p => p.nombre),
            peso: pesos,
            cantidad: cantidades,
            bultos: bultos,
            pollos: pollos || null,
            totales_produccion: totalesProduccion || null,
            tipo: tipo || 'entrada',
            fecha_produccion: fecha || new Date().toISOString().split('T')[0],
            proveedor: proveedor || null,
            produccion_entrada_id: produccion_entrada_id || null
        };

        console.log('Insert data:', insertData);

        const { error } = await window.supabaseClient
            .from('produccion')
            .insert(insertData);

        if (error) throw error;

        const tipoTexto = tipo === 'salida' ? 'salida' : 'entrada';
        mostrarExito(`${tipoTexto} registrada en producción`);
    } catch (error) {
        console.error('Error registrando producción:', error);
        mostrarError(error.message || 'Error al registrar producción');
    }
}

window.registrarEntrada = registrarEntrada;
