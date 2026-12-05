const mongoose = require("mongoose");
const PurchaseOrder = require("../models/PurchaseOrder");
const { sendOrderEmail } = require("../utils/confirmPurchaseOrder");

// =========================
// FORMATEAR VENTA
// =========================

const formatSale = (order) => {
  const user = order.userId;

  return {
    _id: order._id,

    source: "purchase-order",

    customer: {
      _id: user?._id || null,
      name: user?.name || "",
      surname: user?.surname || "",
      email: user?.email || "",
      available: Boolean(user),
    },

    items: order.items.map((item) => ({
      id: item.id,
      type: item.type,
      title: item.title,
      qty: item.qty || 1,

      originalPrice: item.originalPrice,
      price: item.price,
      savings: item.savings,

      discountId: item.discountId,
      discountName: item.discountName,
      discountPercentage: item.discountPercentage,
    })),

    subtotalCents: order.subtotalCents,
    savingsCents: order.savingsCents,
    totalCents: order.totalCents,

    currency: order.currency,
    language: order.language,

    status: order.status,
    isTest: order.isTest ?? null,

    paymentIntentId: order.paymentIntentId,
    checkoutSessionId: order.checkoutSessionId,

    paidAt: order.paidAt,
    emailSentAt: order.emailSentAt,
    createdAt: order.createdAt,
  };
};

// =========================
// OBTENER TODAS LAS VENTAS
// =========================

const getSales = async (req, res) => {
  try {
    const { environment = "real" } = req.query;

    const allowedEnvironments = ["real", "test", "unknown", "all"];

    if (!allowedEnvironments.includes(environment)) {
      return res.status(400).json({
        error: "Entorno de ventas inválido",
      });
    }

    // Solo pedidos cuyo pago fue confirmado
    const filters = {
      status: "paid",
    };

    // Filtrar según entorno
    if (environment === "real") {
      filters.isTest = false;
    }

    if (environment === "test") {
      filters.isTest = true;
    }

    if (environment === "unknown") {
      filters.isTest = null;
    }

    // Obtener ventas y datos del comprador
    const orders = await PurchaseOrder.find(filters)
      .populate("userId", "name surname email")
      .sort({ paidAt: -1, createdAt: -1 })
      .lean();

    const sales = orders.map(formatSale);

    // =========================
    // ESTADÍSTICAS POR MONEDA
    // =========================

    const totalsByCurrency = {};

    for (const sale of sales) {
      const currency = sale.currency || "eur";

      if (!totalsByCurrency[currency]) {
        totalsByCurrency[currency] = {
          subtotalCents: 0,
          savingsCents: 0,
          totalCents: 0,
        };
      }

      totalsByCurrency[currency].subtotalCents += sale.subtotalCents || 0;

      totalsByCurrency[currency].savingsCents += sale.savingsCents || 0;

      totalsByCurrency[currency].totalCents += sale.totalCents || 0;
    }

    const totalItems = sales.reduce(
      (total, sale) =>
        total + sale.items.reduce((sum, item) => sum + item.qty, 0),
      0
    );

    return res.json({
      sales,

      summary: {
        totalSales: sales.length,
        totalItems,
        totalsByCurrency,
      },
    });
  } catch (error) {
    console.error("Error obteniendo ventas:", error);

    return res.status(500).json({
      error: "No se pudo obtener el historial de ventas",
    });
  }
};

// =========================
// OBTENER DETALLE DE UNA VENTA
// =========================

const getSaleById = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        error: "ID de venta inválido",
      });
    }

    const order = await PurchaseOrder.findOne({
      _id: id,
      status: "paid",
    })
      .populate("userId", "name surname email")
      .lean();

    if (!order) {
      return res.status(404).json({
        error: "Venta no encontrada",
      });
    }

    return res.json(formatSale(order));
  } catch (error) {
    console.error("Error obteniendo detalle de venta:", error);

    return res.status(500).json({
      error: "No se pudo obtener el detalle de la venta",
    });
  }
};

// =========================
// ENVIAR EMAIL DE CONFIRMACIÓN
// =========================

const sendSaleEmail = async (req, res) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        error: "ID de venta inválido",
      });
    }

    const order = await PurchaseOrder.findOne({
      _id: id,
      status: "paid",
    });

    if (!order) {
      return res.status(404).json({
        error: "Venta no encontrada",
      });
    }

    // Evitar enviar correos reales desde desarrollo.
    const isProduction = process.env.STRIPE_SECRET_KEY?.startsWith("sk_live_");

    if (!isProduction && order.isTest !== true) {
      return res.status(403).json({
        error:
          "No se pueden enviar correos de ventas reales desde el entorno de pruebas",
      });
    }

    if (isProduction && order.isTest !== false) {
      return res.status(403).json({
        error: "Solo se pueden enviar correos de ventas reales confirmadas",
      });
    }

    // Evitar duplicados.
    if (order.emailSentAt) {
      return res.status(409).json({
        error: "El correo ya fue enviado anteriormente",
      });
    }

    const emailSent = await sendOrderEmail(order._id);

    if (!emailSent) {
      return res.status(503).json({
        error: "No se pudo completar el envío o existe otro envío en curso",
      });
    }

    const updatedOrder = await PurchaseOrder.findById(order._id)
      .populate("userId", "name surname email")
      .lean();

    return res.json({
      success: true,
      message: "Correo de confirmación enviado correctamente",
      sale: formatSale(updatedOrder),
    });
  } catch (error) {
    console.error("Error enviando correo de venta:", error);

    return res.status(500).json({
      error: "Error al enviar el correo de confirmación",
    });
  }
};

module.exports = {
  getSales,
  getSaleById,
  sendSaleEmail,
};
