//middlewares/authMiddleware.js
// middlewares/authMiddleware.js

const jwt = require("jsonwebtoken");
const User = require("../models/User");
const mongoose = require("mongoose");

// =========================
// VERIFICAR AUTENTICACIÓN
// =========================

const authMiddleware = (req, res, next) => {
  const authorization = req.header("Authorization");

  if (!authorization || !authorization.startsWith("Bearer ")) {
    return res.status(401).json({
      error: "Acceso denegado, se requiere un token",
    });
  }

  const token = authorization.split(" ")[1];

  if (!token) {
    return res.status(401).json({
      error: "Token no encontrado",
    });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    if (!decoded.id || !mongoose.Types.ObjectId.isValid(decoded.id)) {
      return res.status(401).json({
        error: "Token inválido",
      });
    }

    req.user = decoded;

    next();
  } catch (error) {
    return res.status(401).json({
      error: "Token inválido o expirado",
    });
  }
};

// =========================
// VERIFICAR ADMINISTRADOR
// =========================

const isAdminMiddleware = async (req, res, next) => {
  try {
    if (!req.user?.id) {
      return res.status(401).json({
        error: "Usuario no autenticado",
      });
    }

    // Consultar el rol actual directamente en MongoDB
    const user = await User.findById(req.user.id).select("role").lean();

    if (!user || user.role !== "admin") {
      return res.status(403).json({
        error: "No autorizado. Solo administradores pueden acceder.",
      });
    }

    req.user.role = user.role;

    next();
  } catch (error) {
    console.error("❌ Error verificando permisos de administrador:", error);

    return res.status(500).json({
      error: "Error al verificar permisos",
    });
  }
};

// =========================
// VERIFICAR PROPIETARIO O ADMIN
// =========================

const isOwnerOrAdminMiddleware = async (req, res, next) => {
  try {
    const authenticatedId = req.user?.id;
    const requestedId = req.params.id;

    if (!authenticatedId) {
      return res.status(401).json({
        error: "Usuario no autenticado",
      });
    }

    if (!mongoose.Types.ObjectId.isValid(requestedId)) {
      return res.status(400).json({
        error: "ID de usuario inválido",
      });
    }

    const user = await User.findById(authenticatedId).select("role").lean();

    if (!user) {
      return res.status(401).json({
        error: "Usuario no encontrado",
      });
    }

    const isOwner = String(user._id) === String(requestedId).toLowerCase();

    const isAdmin = user.role === "admin";

    if (!isOwner && !isAdmin) {
      return res.status(403).json({
        error: "No tenés permiso para acceder a estos datos",
      });
    }

    req.user.role = user.role;

    next();
  } catch (error) {
    console.error("Error verificando propietario:", error);

    return res.status(500).json({
      error: "Error al verificar permisos",
    });
  }
};

module.exports = {
  authMiddleware,
  isAdminMiddleware,
  isOwnerOrAdminMiddleware,
};
