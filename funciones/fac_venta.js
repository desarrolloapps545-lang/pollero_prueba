// Registro de facturas en la base de datos - Pollero

window.registrarFactura = async function (factura) {
    try {
        const { data, error } = await window.supabaseClient
            .from('facturas')
            .insert([{
                cliente: factura.cliente,
                fecha: factura.fecha,
                proveedor: factura.proveedor,
                producto: factura.producto,
                precio: factura.precio,
                cantidad: factura.cantidad,
                bultos: factura.bultos,
                total: factura.total,
                metodo_pago: factura.metodo_pago || null,
                id_pedido: factura.id_pedido || null
            }])
            .select();

        if (error) throw error;
        return { data, error: null };
    } catch (error) {
        console.error('Error en registrarFactura:', error);
        return { data: null, error };
    }
};
