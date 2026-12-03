// utils/registrarCompraUsuario.js

const mongoose = require("mongoose");

const User = require("../models/User");

const actualizarCompraConExpiracion = require("./actualizarCompraConExpiracion");

const registrarCompraUsuario = async (userId, items, paymentIntentId) => {
  if (
    !userId ||
    !paymentIntentId ||
    !Array.isArray(items) ||
    items.length === 0
  ) {
    throw new Error("Datos de compra inválidos");
  }

  return mongoose.connection.transaction(async (session) => {
    const agregados = [];
    const yaTenia = [];

    // Buscar usuario dentro de la transacción
    const usuario = await User.findById(userId).session(session);

    if (!usuario) {
      throw new Error("Usuario no encontrado");
    }

    // Comprobar si el pago ya fue registrado
    if (usuario.intentsConfirmados.includes(paymentIntentId)) {
      console.log("⚠️ PaymentIntent ya procesado");

      return {
        agregados: [],
        yaTenia: [],
        yaProcesado: true,
      };
    }

    // =========================
    // REGISTRAR PRODUCTOS
    // =========================

    const tipos = {
      course: "curso",
      formation: "formacion",
      book: "libro",
    };

    for (const item of items) {
      if (
        !item?.id ||
        !["course", "formation", "book"].includes(item.type) ||
        !mongoose.Types.ObjectId.isValid(item.id)
      ) {
        throw new Error("Producto inválido en la compra");
      }

      const itemId = String(item.id);

      const estado = actualizarCompraConExpiracion(usuario, item.type, itemId);

      if (estado === "agregado" || estado === "renovado") {
        agregados.push(item);
      } else if (estado === "ya_vigente") {
        yaTenia.push(item);
      } else {
        throw new Error("No se pudo registrar el acceso al producto");
      }

      const tipoTraducido = tipos[item.type];

      const yaAceptado = usuario.aceptacionTerminos.some(
        (registro) =>
          String(registro.itemId) === itemId &&
          registro.tipo === tipoTraducido &&
          registro.aceptado === true
      );

      if (!yaAceptado) {
        usuario.aceptacionTerminos.push({
          tipo: tipoTraducido,
          itemId: item.id,
          aceptado: true,
          fecha: new Date(),
        });
      }
    }

    // Marcar el pago como confirmado
    usuario.intentsConfirmados.push(paymentIntentId);

    // Guardar accesos y confirmación conjuntamente
    await usuario.save({ session });

    return {
      agregados,
      yaTenia,
      yaProcesado: false,
    };
  });
};

module.exports = registrarCompraUsuario;
