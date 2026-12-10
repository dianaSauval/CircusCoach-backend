const express = require("express");

const {
  register,
  login,
  forgotPassword,
  resetPassword,
  getUserProfile,
} = require("../controllers/authController");

const { authMiddleware } = require("../middlewares/authMiddleware");

const {
  loginLimiter,
  registerLimiter,
  forgotPasswordLimiter,
  resetPasswordLimiter,
} = require("../middlewares/authRateLimit");

const router = express.Router();

// Rutas públicas con límite de intentos
router.post("/register", registerLimiter, register);

router.post("/login", loginLimiter, login);

router.post("/forgot-password", forgotPasswordLimiter, forgotPassword);

router.post("/reset-password/:token", resetPasswordLimiter, resetPassword);

// Ruta protegida
router.get("/perfil", authMiddleware, getUserProfile);

module.exports = router;
