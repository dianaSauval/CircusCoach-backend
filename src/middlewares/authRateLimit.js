const { rateLimit } = require("express-rate-limit");

const createLimiter = (windowMs, max, skipSuccessfulRequests = false) => {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests,

    message: {
      code: "TOO_MANY_ATTEMPTS",
      error: "Demasiados intentos. Intentá más tarde.",
    },
  });
};

// 10 intentos fallidos cada 15 minutos
const loginLimiter = createLimiter(15 * 60 * 1000, 10, true);

// 5 solicitudes de registro por hora
const registerLimiter = createLimiter(60 * 60 * 1000, 5);

// 5 solicitudes de recuperación cada 15 minutos
const forgotPasswordLimiter = createLimiter(15 * 60 * 1000, 5);

// 10 intentos de restablecimiento cada 15 minutos
const resetPasswordLimiter = createLimiter(15 * 60 * 1000, 10);

module.exports = {
  loginLimiter,
  registerLimiter,
  forgotPasswordLimiter,
  resetPasswordLimiter,
};
