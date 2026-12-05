const express = require("express");

const {
  getSales,
  getSaleById,
  sendSaleEmail,
} = require("../controllers/salesController");

const {
  authMiddleware,
  isAdminMiddleware,
} = require("../middlewares/authMiddleware");

const router = express.Router();

// Todas las rutas son exclusivas de administradores.
router.use(authMiddleware, isAdminMiddleware);

// Obtener historial de ventas
router.get("/", getSales);

// Obtener detalle de una venta
router.get("/:id", getSaleById);

// Enviar confirmación de compra
router.post("/:id/send-email", sendSaleEmail);

module.exports = router;
