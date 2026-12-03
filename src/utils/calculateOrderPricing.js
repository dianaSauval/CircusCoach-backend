// utils/calculateOrderPricing.js

const mongoose = require("mongoose");

const Course = require("../models/Course");
const Formation = require("../models/Formation");
const Book = require("../models/Book");
const Discount = require("../models/Discount");

// =========================
// MODELOS DE PRODUCTOS
// =========================

const productModels = {
  course: Course,
  formation: Formation,
  book: Book,
};

// =========================
// TIPOS DE BONOS COMPATIBLES
// =========================

const compatibleTypes = {
  course: ["course", "both", "all"],
  formation: ["formation", "both", "all"],
  book: ["book", "all"],
};

// =========================
// ERRORES DE VALIDACIÓN
// =========================

const pricingError = (message) => {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
};

// =========================
// TEXTO MULTILENGUAJE
// =========================

const getLangText = (value, language = "es") => {
  if (typeof value === "string") {
    return value;
  }

  return value?.[language] || value?.es || value?.en || value?.fr || "";
};

// =========================
// BUSCAR BONO APLICABLE
// =========================

const findApplicableDiscount = (discounts, productId, productType) => {
  const allowedTypes = compatibleTypes[productType] || [];

  const id = String(productId);

  return (
    discounts.find((discount) => {
      if (!allowedTypes.includes(discount.type)) {
        return false;
      }

      const inItems =
        Array.isArray(discount.targetItems) &&
        discount.targetItems.some((item) => String(item?._id) === id);

      const inIds =
        Array.isArray(discount.targetIds) &&
        discount.targetIds.some((targetId) => String(targetId) === id);

      return inItems || inIds;
    }) || null
  );
};

// =========================
// CALCULAR PRECIO EN CÉNTIMOS
// =========================

const calculateItemPricing = (price, discount) => {
  const numericPrice = Number(price);

  if (!Number.isFinite(numericPrice) || numericPrice < 0) {
    throw pricingError("Precio de producto inválido");
  }

  const originalCents = Math.round(numericPrice * 100);

  const percentage = Number(discount?.percentage) || 0;

  const amount = Number(discount?.amount) || 0;

  let finalCents = originalCents;

  // Descuento porcentual
  if (percentage > 0 && percentage <= 100) {
    finalCents = Math.round(originalCents * (1 - percentage / 100));
  }

  // Descuento fijo
  else if (amount > 0 && Number.isFinite(amount)) {
    finalCents = originalCents - Math.round(amount * 100);
  }

  finalCents = Math.max(0, finalCents);

  return {
    originalCents,
    finalCents,
    savingsCents: originalCents - finalCents,
    hasDiscount: finalCents < originalCents,
  };
};

// =========================
// CALCULAR PEDIDO COMPLETO
// =========================

const calculateOrderPricing = async (items, language = "es") => {
  if (!Array.isArray(items) || items.length === 0) {
    throw pricingError("El carrito está vacío");
  }

  const allowedLanguages = ["es", "en", "fr"];

  const lang = allowedLanguages.includes(language) ? language : "es";

  const now = new Date();

  // Obtener únicamente bonos activos y vigentes
  const discounts = await Discount.find({
    active: true,
    startDate: { $lte: now },
    endDate: { $gte: now },
  })
    .sort({ startDate: -1, _id: -1 })
    .lean();

  const orderItems = [];
  const seenItems = new Set();

  let subtotalCents = 0;
  let totalCents = 0;

  for (const item of items) {
    if (!item || !["course", "formation", "book"].includes(item.type)) {
      throw pricingError("Tipo de producto inválido");
    }

    if (
      typeof item.id !== "string" ||
      !mongoose.Types.ObjectId.isValid(item.id)
    ) {
      throw pricingError("ID de producto inválido");
    }
    const itemKey = `${item.type}:${item.id.toLowerCase()}`;

    if (seenItems.has(itemKey)) {
      throw pricingError("El carrito contiene productos duplicados");
    }

    seenItems.add(itemKey);
    const Model = productModels[item.type];

    // Consultar producto directamente en MongoDB
    const product = await Model.findById(item.id).lean();

    if (!product) {
      throw pricingError("Producto no encontrado");
    }

    // Comprobar visibilidad
    const isVisible =
      item.type === "book"
        ? product.visible === true
        : Object.values(product.visible || {}).some((value) => value === true);

    if (!isVisible) {
      throw pricingError("Uno de los productos ya no está disponible");
    }

    // Buscar bono correspondiente
    const discount = findApplicableDiscount(discounts, product._id, item.type);

    // Calcular utilizando el precio real de MongoDB
    const pricing = calculateItemPricing(product.price, discount);

    const title = getLangText(product.title, lang) || "Contenido digital";

    orderItems.push({
      id: String(product._id),
      type: item.type,
      title,
      qty: 1,

      originalPrice: pricing.originalCents / 100,
      price: pricing.finalCents / 100,
      savings: pricing.savingsCents / 100,

      unitAmount: pricing.finalCents,

      discountId: pricing.hasDiscount ? String(discount._id) : null,

      discountName: pricing.hasDiscount ? getLangText(discount.name, lang) : "",

      discountPercentage: pricing.hasDiscount
        ? Number(discount.percentage) || 0
        : 0,
    });

    subtotalCents += pricing.originalCents;
    totalCents += pricing.finalCents;
  }

  return {
    items: orderItems,

    subtotalCents,
    totalCents,
    savingsCents: subtotalCents - totalCents,

    subtotal: subtotalCents / 100,
    total: totalCents / 100,
    savings: (subtotalCents - totalCents) / 100,

    currency: "eur",
  };
};

module.exports = calculateOrderPricing;
