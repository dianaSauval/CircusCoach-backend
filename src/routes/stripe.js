// routes/stripe.js
const express = require("express");
const Stripe = require("stripe");
const router = express.Router();
const { authMiddleware } = require("../middlewares/authMiddleware");
const registrarCompraUsuario = require("../utils/registrarCompraUsuario");
const User = require("../models/User");
const sendPurchaseEmail = require("../utils/sendPurchaseEmail");
const Course = require("../models/Course");
const Formation = require("../models/Formation");
const Book = require("../models/Book");
const calculateOrderPricing = require("../utils/calculateOrderPricing");
const PurchaseOrder = require("../models/PurchaseOrder");
const confirmPurchaseOrder = require("../utils/confirmPurchaseOrder");

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

// =========================
// CALCULAR PRECIO DEL CARRITO
// =========================

router.post("/calcular-carrito", async (req, res) => {
  try {
    const { items, language } = req.body;

    const pricing = await calculateOrderPricing(items, language);

    return res.json({
      success: true,
      ...pricing,
    });
  } catch (error) {
    console.error("❌ Error al calcular el carrito:", error);

    return res.status(error.statusCode || 500).json({
      success: false,
      error: error.statusCode ? error.message : "Error al calcular el carrito",
    });
  }
});
// Crear sesión de Checkout

// =========================
// CREAR SESIÓN DE CHECKOUT
// =========================

router.post("/crear-sesion", authMiddleware, async (req, res) => {
  try {
    const { items, language } = req.body;

    const pricing = await calculateOrderPricing(items, language);

    // Verificar precios mostrados al comprador
    const preciosCoinciden = pricing.items.every((product, index) => {
      const receivedPrice = items[index]?.price;

      return (
        typeof receivedPrice === "number" &&
        Number.isFinite(receivedPrice) &&
        Math.round(receivedPrice * 100) === product.unitAmount
      );
    });

    if (!preciosCoinciden) {
      return res.status(409).json({
        success: false,
        code: "PRICE_CHANGED",
        error: "Los precios del carrito se actualizaron.",
        pricing,
      });
    }

    if (pricing.totalCents === 0) {
      return res.status(400).json({
        success: false,
        code: "FREE_ORDER",
        error: "Este pedido requiere el proceso de compra gratuita.",
      });
    }

    if (pricing.totalCents < 50) {
      return res.status(400).json({
        success: false,
        error: "El importe mínimo de pago es de 0,50 €.",
      });
    }

    const lang = ["es", "en", "fr"].includes(language) ? language : "es";

    // Guardar pedido
    const order = await PurchaseOrder.create({
      userId: req.user.id,

      items: pricing.items,

      subtotalCents: pricing.subtotalCents,
      savingsCents: pricing.savingsCents,
      totalCents: pricing.totalCents,

      currency: pricing.currency,
      language: lang,
      status: "pending",
    });

    const lineItems = pricing.items.map((item) => ({
      price_data: {
        currency: pricing.currency,

        product_data: {
          name: item.title,
        },

        unit_amount: item.unitAmount,
      },

      quantity: 1,
    }));

    const minimalItems = pricing.items.map((item) => ({
      id: item.id,
      type: item.type,
    }));

    const serializedItems = JSON.stringify(minimalItems);

    if (serializedItems.length > 500) {
      await PurchaseOrder.findByIdAndUpdate(order._id, {
        status: "cancelled",
      });

      return res.status(400).json({
        success: false,
        error: "El carrito contiene demasiados productos.",
      });
    }

    const metadata = {
      userId: String(req.user.id),
      orderId: String(order._id),
      items: serializedItems,
    };

    // Crear sesión de Stripe
    const session = await stripe.checkout.sessions.create(
      {
        payment_method_types: ["card"],

        line_items: lineItems,

        mode: "payment",

        success_url:
          `${process.env.CLIENT_URL}/pago-exitoso` +
          "?session_id={CHECKOUT_SESSION_ID}",

        cancel_url: `${process.env.CLIENT_URL}/carrito`,

        payment_intent_data: {
          statement_descriptor_suffix: "DIGITAL",
          metadata,
        },

        payment_method_options: {
          card: {
            request_three_d_secure: "automatic",
          },
        },

        metadata,
      },
      {
        idempotencyKey: `checkout-${order._id}`,
      }
    );

    // Asociar sesión al pedido
    await PurchaseOrder.findByIdAndUpdate(order._id, {
      checkoutSessionId: session.id,
      paymentIntentId: session.payment_intent || null,
    });

    return res.json({
      success: true,
      id: session.id,
      orderId: String(order._id),
      pricing,
    });
  } catch (error) {
    console.error("❌ Error al crear sesión de Stripe:", error);

    return res.status(error.statusCode || 500).json({
      success: false,
      error: error.statusCode ? error.message : "Error al crear sesión de pago",
    });
  }
});

// Confirmar compra (Checkout): SIN email aquí (lo maneja el webhook)
// La usamos para dar feedback rápido al frontend y, si querés, también registrar.
// Si preferís que SOLO el webhook registre, podés devolver 200 sin registrar aquí.
router.get("/confirmar-compra", authMiddleware, async (req, res) => {
  const { session_id } = req.query;

  try {
    const session = await stripe.checkout.sessions.retrieve(session_id);

    // Verificar que la compra pertenezca al usuario
    if (String(session.metadata?.userId) !== String(req.user.id)) {
      return res.status(403).json({
        success: false,
        error: "Esta compra no pertenece al usuario autenticado.",
      });
    }

    // Verificar que el pago esté completado
    if (session.payment_status !== "paid") {
      return res.status(400).json({
        success: false,
        error: "El pago todavía no se ha completado.",
      });
    }
    // Nuevo sistema de pedidos
    if (session.metadata?.orderId) {
      const intentId =
        typeof session.payment_intent === "string"
          ? session.payment_intent
          : session.payment_intent?.id;

      if (!intentId) {
        return res.status(400).json({
          success: false,
          error: "No se encontró el PaymentIntent.",
        });
      }

      const intent = await stripe.paymentIntents.retrieve(intentId);

      const result = await confirmPurchaseOrder(intent, req.user.id);

      return res.json(result);
    }
    const items = session.metadata?.items
      ? JSON.parse(session.metadata.items)
      : [];

    if (!items.length) {
      return res
        .status(400)
        .json({ success: false, error: "No hay productos para confirmar." });
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res
        .status(404)
        .json({ success: false, error: "Usuario no encontrado" });
    }

    // Opción A (recomendada): NO registrar aquí y dejar que el webhook sea la fuente de verdad.
    // return res.json({ success: true, message: "Compra recibida. En breve se confirmará." });

    // Opción B: Registrar aquí también para reflejar acceso inmediato (deduplicado por intent).
    // Usamos payment_intent para deduplicar exactamente igual que en el webhook.
    const paymentIntentId = session.payment_intent || session.id;

    const { agregados, yaTenia } = await registrarCompraUsuario(
      req.user.id,
      items,
      paymentIntentId
    );

    // No enviamos email aquí. El webhook lo hará.
    res.json({ success: true, agregados, yaTenia });
  } catch (error) {
    console.error("❌ Error al confirmar compra:", error);
    res
      .status(500)
      .json({ success: false, error: "Error al confirmar compra" });
  }
});

// Crear PaymentIntent (Elements)

// =========================
// CREAR PAYMENT INTENT
// =========================

router.post("/crear-payment-intent", authMiddleware, async (req, res) => {
  try {
    const { items, language } = req.body;

    // 1. Calcular precios reales desde MongoDB
    const pricing = await calculateOrderPricing(items, language);

    // 2. Verificar que coincidan con los precios
    // que está viendo el comprador
    const preciosCoinciden = pricing.items.every((product, index) => {
      const receivedPrice = items[index]?.price;

      return (
        typeof receivedPrice === "number" &&
        Number.isFinite(receivedPrice) &&
        Math.round(receivedPrice * 100) === product.unitAmount
      );
    });

    if (!preciosCoinciden) {
      return res.status(409).json({
        success: false,
        code: "PRICE_CHANGED",
        error: "Los precios del carrito se actualizaron.",
        pricing,
      });
    }

    // 3. Validar importe
    if (pricing.totalCents === 0) {
      return res.status(400).json({
        success: false,
        code: "FREE_ORDER",
        error: "Este pedido requiere el proceso de compra gratuita.",
      });
    }

    if (pricing.totalCents < 50) {
      return res.status(400).json({
        success: false,
        error: "El importe mínimo para realizar el pago es de 0,50 €.",
      });
    }

    const lang = ["es", "en", "fr"].includes(language) ? language : "es";

    // 4. Guardar pedido con los importes reales
    const order = await PurchaseOrder.create({
      userId: req.user.id,

      items: pricing.items,

      subtotalCents: pricing.subtotalCents,
      savingsCents: pricing.savingsCents,
      totalCents: pricing.totalCents,

      currency: pricing.currency,
      language: lang,
      status: "pending",
    });

    // 5. Crear metadata de la compra
    const minimalItems = pricing.items.map((item) => ({
      id: item.id,
      type: item.type,
    }));

    const metadata = {
      userId: String(req.user.id),
      orderId: String(order._id),
    };

    // Compatibilidad temporal con las rutas actuales
    const serializedItems = JSON.stringify(minimalItems);

    if (serializedItems.length > 500) {
      await PurchaseOrder.findByIdAndUpdate(order._id, {
        status: "cancelled",
      });

      return res.status(400).json({
        success: false,
        error: "El carrito contiene demasiados productos.",
      });
    }

    metadata.items = serializedItems;

    // 6. Crear pago en Stripe
    let paymentIntent;

    try {
      paymentIntent = await stripe.paymentIntents.create(
        {
          amount: pricing.totalCents,
          currency: pricing.currency,

          automatic_payment_methods: {
            enabled: true,
          },

          statement_descriptor_suffix: "DIGITAL",

          payment_method_options: {
            card: {
              request_three_d_secure: "automatic",
            },
          },

          metadata,
        },
        {
          idempotencyKey: `order-${order._id}`,
        }
      );
    } catch (stripeError) {
      console.error(
        "Error al generar pago del pedido:",
        order._id,
        stripeError
      );

      throw stripeError;
    }

    // 7. Asociar el pago con el pedido
    await PurchaseOrder.findByIdAndUpdate(order._id, {
      paymentIntentId: paymentIntent.id,
    });

    // 8. Devolver información al frontend
    return res.json({
      success: true,
      clientSecret: paymentIntent.client_secret,
      orderId: String(order._id),
      pricing,
    });
  } catch (error) {
    console.error("❌ Error creando PaymentIntent:", error);

    return res.status(error.statusCode || 500).json({
      success: false,
      error: error.statusCode ? error.message : "Error al preparar el pago",
    });
  }
});

// Confirmar PaymentIntent (Elements): SIN email aquí (puedes enviarlo aquí si quieres).
router.post(
  "/confirmar-compra-payment-intent",
  authMiddleware,
  async (req, res) => {
    console.log("📩 Se recibió una solicitud para confirmar un PaymentIntent");
    try {
      const { paymentIntentId } = req.body;

      const intent = await stripe.paymentIntents.retrieve(paymentIntentId);

      // Comprobar propietario antes de devolver información
      if (!intent || String(intent.metadata?.userId) !== String(req.user.id)) {
        return res.status(403).json({
          success: false,
          error: "Este pago no pertenece al usuario autenticado.",
        });
      }

      // El banco todavía está procesando el pago
      if (intent.status === "processing") {
        return res.status(202).json({
          success: false,
          pending: true,
          message: "El pago todavía está siendo procesado.",
        });
      }

      // Comprobar pago exitoso
      if (intent.status !== "succeeded") {
        return res.status(400).json({
          success: false,
          error: "El pago no se completó correctamente.",
        });
      }
      // Nuevo sistema de pedidos
      if (intent.metadata?.orderId) {
        const result = await confirmPurchaseOrder(intent, req.user.id);

        return res.json(result);
      }
      const items = intent.metadata?.items
        ? JSON.parse(intent.metadata.items)
        : [];
      if (!items.length) {
        return res.status(400).json({
          success: false,
          error: "No se encontraron productos en la metadata.",
        });
      }

      // 1) Registrar compra (con deduplicación por paymentIntentId)
      // ✅ Usa el ID real del intent para deduplicar
      const { agregados, yaTenia, yaProcesado } = await registrarCompraUsuario(
        req.user.id,
        items,
        intent.id
      );

      if (yaProcesado) {
        console.log("⚠️ Este PaymentIntent ya fue procesado anteriormente");
        return res.status(200).json({
          success: true,
          message: "Este pago ya fue confirmado antes",
          agregados: [],
          yaTenia: [],
        });
      }

      // 2) Construir "order" consultando la DB (no hay lineItems en PI)
      const orderItems = [];
      for (const it of items) {
        let title = "Contenido digital",
          price = 0,
          type = it.type || "digital";
        if (it.type === "course") {
          const c = await Course.findById(it.id);
          title = c?.title?.es || c?.title?.en || "Curso";
          price = c?.price || 0;
        } else if (it.type === "formation") {
          const f = await Formation.findById(it.id);
          title = f?.title?.es || f?.title?.en || "Formación";
          price = f?.price || 0;
        } else if (it.type === "book") {
          const b = await Book.findById(it.id);
          title = b?.title || "Libro";
          price = b?.price || 0;
        }

        orderItems.push({ title, type, price, qty: 1 });
      }

      const subtotal = orderItems.reduce(
        (s, i) => s + i.price * (i.qty || 1),
        0
      );
      const shipping = 0;
      const taxes = 0;
      const total = subtotal + shipping + taxes;

      // 3) Enviar email al comprador (NO BLOQUEANTE)
      const user = await User.findById(req.user.id);

      let emailSent = false;
      try {
        await sendPurchaseEmail({
          to: user.email,
          buyer: { name: user.name, surname: user.surname },
          order: {
            items: orderItems,
            subtotal,
            shipping,
            taxes,
            total,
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
        emailSent = true;
        console.log(`✅ Email de confirmación (PI) enviado a ${user.email}`);
      } catch (e) {
        // ⚠️ Importante: NO hacemos return 500
        console.error(
          "⚠️ Falló el envío de email (PI):",
          e.code,
          e.response?.body || e.message
        );
      }

      // Respondemos éxito igual; si falló el mail, avisamos al front
      return res.json({ success: true, agregados, yaTenia, emailSent });
    } catch (error) {
      console.error("❌ Error al confirmar PaymentIntent:", error);

      return res.status(error.statusCode || 500).json({
        success: false,
        error: error.statusCode
          ? error.message
          : "Error interno al confirmar la compra",
      });
    }
  }
);

module.exports = router;
