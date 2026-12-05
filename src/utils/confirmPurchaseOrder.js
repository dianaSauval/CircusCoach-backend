// utils/confirmPurchaseOrder.js

const mongoose = require("mongoose");
const { randomUUID } = require("crypto");

const PurchaseOrder = require("../models/PurchaseOrder");
const User = require("../models/User");

const registrarCompraUsuario = require("./registrarCompraUsuario");

const sendPurchaseEmail = require("./sendPurchaseEmail");

// =========================
// ERRORES DE CONFIRMACIÓN
// =========================

const confirmationError = (message, statusCode = 400) => {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
};

// =========================
// ENVIAR EMAIL DEL PEDIDO
// =========================

const sendOrderEmail = async (orderId) => {
  const token = randomUUID();

  // Permite recuperar un envío interrumpido
  // después de cinco minutos.
  const expiredLock = new Date(Date.now() - 5 * 60 * 1000);

  const order = await PurchaseOrder.findOneAndUpdate(
    {
      _id: orderId,
      status: "paid",
      emailSentAt: null,
      $or: [{ emailSendingAt: null }, { emailSendingAt: { $lt: expiredLock } }],
    },
    {
      $set: {
        emailSendingAt: new Date(),
        emailSendingToken: token,
      },
    },
    { new: true }
  );

  // Otro proceso está enviando el email
  // o el email ya fue enviado.
  if (!order) {
    const existing = await PurchaseOrder.findById(orderId);

    return Boolean(existing?.emailSentAt);
  }

  try {
    const user = await User.findById(order.userId);

    if (!user) {
      throw new Error("Usuario no encontrado");
    }

    // Usar los precios guardados al crear el pedido.
    // NO volver a consultar el precio actual del producto.
    const orderItems = order.items.map((item) => ({
      title: item.title,
      type: item.type,

      price: item.price,
      originalPrice: item.originalPrice,
      savings: item.savings,

      discountName: item.discountName,
      discountPercentage: item.discountPercentage,

      qty: item.qty || 1,
    }));

    await sendPurchaseEmail({
      to: user.email,

      buyer: {
        name: user.name,
        surname: user.surname,
      },

      order: {
        items: orderItems,
        paidAt: order.paidAt,

        accessUrl: "https://mycircuscoach.com/mis-cursos",
        subtotal: order.totalCents / 100,
        originalSubtotal: order.subtotalCents / 100,
        savings: order.savingsCents / 100,

        shipping: 0,
        taxes: 0,

        total: order.totalCents / 100,

        deliveryOrAccessDate: "inmediata",
      },

      vendor: {
        tradeName: "CircusCoach / Productions associées asbl",

        vat: "BE 0896.755.397",

        address: "rue Coenraets 72, 1060 Bruselas, Bélgica",

        email: "circuscoachbyrociogarrote@gmail.com",

        claimsEmail: "circuscoachbyrociogarrote@gmail.com",
      },

      policyLinks: {
        termsUrl:
          process.env.TERMS_URL || "https://www.mycircuscoach.com/terminos",
      },
    });

    await PurchaseOrder.updateOne(
      {
        _id: orderId,
        emailSendingToken: token,
      },
      {
        $set: {
          emailSentAt: new Date(),
          emailSendingAt: null,
          emailSendingToken: null,
        },
      }
    );

    console.log("✅ Email del pedido enviado:", orderId);

    return true;
  } catch (error) {
    console.error("❌ Error enviando email del pedido:", error);

    // Liberar el bloqueo para permitir otro intento.
    await PurchaseOrder.updateOne(
      {
        _id: orderId,
        emailSendingToken: token,
      },
      {
        $set: {
          emailSendingAt: null,
          emailSendingToken: null,
        },
      }
    );

    return false;
  }
};

// =========================
// CONFIRMAR PEDIDO
// =========================

const confirmPurchaseOrder = async (intent, expectedUserId = null) => {
  // 1. Comprobar pago exitoso
  if (!intent || intent.status !== "succeeded") {
    throw confirmationError("El pago todavía no se ha completado.");
  }

  const orderId = intent.metadata?.orderId;
  const userId = intent.metadata?.userId;

  if (!orderId || !userId || !mongoose.Types.ObjectId.isValid(orderId)) {
    throw confirmationError("El pago no tiene un pedido asociado.");
  }

  // 2. Comprobar propietario
  if (expectedUserId && String(expectedUserId) !== String(userId)) {
    throw confirmationError(
      "Este pago no pertenece al usuario autenticado.",
      403
    );
  }

  const order = await PurchaseOrder.findById(orderId);

  if (!order) {
    throw confirmationError("Pedido no encontrado.", 404);
  }

  if (String(order.userId) !== String(userId)) {
    throw confirmationError("El propietario del pedido no coincide.", 403);
  }

  // 3. Comprobar importe y moneda
  if (
    intent.amount_received !== order.totalCents ||
    intent.currency !== order.currency
  ) {
    throw confirmationError("El importe abonado no coincide con el pedido.");
  }

  if (order.status === "cancelled") {
    throw confirmationError("El pedido está cancelado.");
  }

  // 4. Asociar el PaymentIntent al pedido.
  // Evitar que otro intento diferente pueda confirmarlo.
  const boundOrder = await PurchaseOrder.findOneAndUpdate(
    {
      _id: order._id,
      status: { $in: ["pending", "paid"] },
      $or: [{ paymentIntentId: null }, { paymentIntentId: intent.id }],
    },
    {
      $set: {
        paymentIntentId: intent.id,
      },
    },
    { new: true }
  );

  if (!boundOrder) {
    throw confirmationError("El pedido está asociado a otro pago.");
  }

  // 5. Registrar accesos del comprador.
  // La función ya comprueba pagos duplicados.
  const items = boundOrder.items.map((item) => ({
    id: String(item.id),
    type: item.type,
  }));

  const result = await registrarCompraUsuario(
    String(boundOrder.userId),
    items,
    intent.id
  );

  // 6. Marcar pedido como pagado.
  // No modificar paidAt si ya estaba confirmado.
  await PurchaseOrder.updateOne(
    {
      _id: boundOrder._id,
      status: "pending",
      paymentIntentId: intent.id,
    },
    {
      $set: {
        status: "paid",
        paidAt: new Date(),
        isTest: !intent.livemode,
      },
    }
  );

  // 7. Enviar correo usando los importes originales
  // de la operación.
  const emailSent = await sendOrderEmail(boundOrder._id);

  return {
    success: true,

    orderId: String(boundOrder._id),

    agregados: result.agregados,
    yaTenia: result.yaTenia,
    yaProcesado: result.yaProcesado,

    emailSent,

    total: boundOrder.totalCents / 100,
  };
};

module.exports = confirmPurchaseOrder;
module.exports.sendOrderEmail = sendOrderEmail;
