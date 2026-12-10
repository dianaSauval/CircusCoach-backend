const User = require("../models/User");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const { sendRecoveryEmail } = require("../utils/sendRecoveryEmail");

// =========================
// VALIDACIONES DE AUTENTICACIÓN
// =========================

const isValidEmail = (email) => {
  return (
    typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
  );
};

const isValidPassword = (password) => {
  return (
    typeof password === "string" &&
    password.length >= 8 &&
    /[A-Z]/.test(password) &&
    /[a-z]/.test(password) &&
    /\d/.test(password) &&
    Buffer.byteLength(password, "utf8") <= 72
  );
};

const isNonEmptyString = (value) => {
  return typeof value === "string" && value.trim().length > 0;
};

// =========================
// REGISTRAR USUARIO
// =========================

const register = async (req, res) => {
  try {
    const { name, surname, email, password } = req.body || {};

    // Validar campos obligatorios
    if (
      !isNonEmptyString(name) ||
      !isNonEmptyString(surname) ||
      !isNonEmptyString(email) ||
      typeof password !== "string" ||
      !password
    ) {
      return res.status(400).json({
        code: "REQUIRED_FIELDS",
        error: "Todos los campos son obligatorios",
      });
    }

    // Validar correo electrónico
    if (!isValidEmail(email)) {
      return res.status(400).json({
        code: "INVALID_EMAIL",
        error: "El correo electrónico no es válido",
      });
    }

    // Validar contraseña
    if (!isValidPassword(password)) {
      return res.status(400).json({
        code: "INVALID_PASSWORD",
        error: "La contraseña no cumple los requisitos",
      });
    }

    // Limpiar espacios accidentales
    const cleanName = name.trim();
    const cleanSurname = surname.trim();
    const cleanEmail = email.trim();

    // Verificar si el usuario ya existe
    const existingUser = await User.findOne({
      email: cleanEmail,
    });

    if (existingUser) {
      return res.status(409).json({
        code: "ACCOUNT_CONFLICT",
        error: "No se pudo registrar esta cuenta",
      });
    }

    // Hashear la contraseña
    const hashedPassword = await bcrypt.hash(password, 10);

    // Crear usuario sin permitir elegir el rol
    const user = new User({
      name: cleanName,
      surname: cleanSurname,
      email: cleanEmail,
      password: hashedPassword,
      role: "user",
    });

    await user.save();

    return res.status(201).json({
      code: "REGISTER_SUCCESS",
      message: "Usuario creado con éxito",
    });
  } catch (error) {
    // Evitar duplicados ante solicitudes simultáneas
    if (error.code === 11000) {
      return res.status(409).json({
        code: "ACCOUNT_CONFLICT",
        error: "No se pudo registrar esta cuenta",
      });
    }

    // Errores de validación de Mongoose
    if (error.name === "ValidationError") {
      return res.status(400).json({
        code: "INVALID_DATA",
        error: "Los datos ingresados no son válidos",
      });
    }

    console.error("ERROR en /register:", error.name);

    return res.status(500).json({
      code: "SERVER_ERROR",
      error: "Error en el servidor",
    });
  }
};

// =========================
// INICIAR SESIÓN
// =========================

const login = async (req, res) => {
  try {
    const { email, password } = req.body || {};

    // Validar campos obligatorios
    if (!isNonEmptyString(email) || typeof password !== "string" || !password) {
      return res.status(400).json({
        code: "REQUIRED_FIELDS",
        error: "El correo y la contraseña son obligatorios",
      });
    }

    // Validar formato del correo
    if (!isValidEmail(email)) {
      return res.status(400).json({
        code: "INVALID_EMAIL",
        error: "El correo electrónico no es válido",
      });
    }

    const cleanEmail = email.trim();

    const user = await User.findOne({
      email: cleanEmail,
    });

    // No revelar si existe o no el usuario
    if (!user) {
      return res.status(401).json({
        code: "INVALID_CREDENTIALS",
        error: "Correo electrónico o contraseña incorrectos",
      });
    }

    // Comprobar contraseña
    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
      return res.status(401).json({
        code: "INVALID_CREDENTIALS",
        error: "Correo electrónico o contraseña incorrectos",
      });
    }

    // Generar JWT
    const token = jwt.sign(
      {
        id: user._id,
        role: user.role,
      },
      process.env.JWT_SECRET,
      {
        expiresIn: "30d",
      }
    );

    return res.status(200).json({
      code: "LOGIN_SUCCESS",
      message: "Login exitoso",
      token,
    });
  } catch (error) {
    console.error("ERROR en /login:", error.name);

    return res.status(500).json({
      code: "SERVER_ERROR",
      error: "Error en el servidor",
    });
  }
};

// =========================
// RECUPERAR CONTRASEÑA
// =========================

const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body || {};

    if (!isNonEmptyString(email)) {
      return res.status(400).json({
        code: "REQUIRED_FIELDS",
        error: "El correo electrónico es obligatorio",
      });
    }

    if (!isValidEmail(email)) {
      return res.status(400).json({
        code: "INVALID_EMAIL",
        error: "El correo electrónico no es válido",
      });
    }

    const cleanEmail = email.trim();

    // Respuesta genérica para proteger la privacidad
    const successResponse = {
      code: "RECOVERY_REQUESTED",
      message:
        "Si existe una cuenta asociada a este correo, recibirás un enlace de recuperación.",
    };

    const user = await User.findOne({
      email: cleanEmail,
    });

    if (!user) {
      return res.status(200).json(successResponse);
    }

    // Generar token original
    const resetToken = crypto.randomBytes(32).toString("hex");

    // Generar hash para guardar en MongoDB
    const hashedToken = crypto
      .createHash("sha256")
      .update(resetToken)
      .digest("hex");

    // Guardar token con una duración de 30 minutos
    user.resetToken = hashedToken;
    user.resetTokenExpire = new Date(Date.now() + 30 * 60 * 1000);

    await user.save();

    try {
      // Enviar únicamente el token original al usuario
      await sendRecoveryEmail(user.email, resetToken);
    } catch (emailError) {
      console.error("Error enviando correo de recuperación:", emailError.name);

      // Eliminar únicamente el token de esta solicitud
      await User.updateOne(
        {
          _id: user._id,
          resetToken: hashedToken,
        },
        {
          $unset: {
            resetToken: 1,
            resetTokenExpire: 1,
          },
        }
      );
    }

    return res.status(200).json(successResponse);
  } catch (error) {
    console.error("ERROR en forgotPassword:", error.name);

    return res.status(500).json({
      code: "SERVER_ERROR",
      error: "Error en el servidor",
    });
  }
};

// =========================
// RESTABLECER CONTRASEÑA
// =========================

const resetPassword = async (req, res) => {
  try {
    const { token } = req.params;
    const { newPassword } = req.body || {};

    // Validar formato del token
    if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) {
      return res.status(400).json({
        code: "INVALID_RESET_TOKEN",
        error: "El enlace es inválido o ha expirado",
      });
    }

    // Validar nueva contraseña
    if (!isValidPassword(newPassword)) {
      return res.status(400).json({
        code: "INVALID_PASSWORD",
        error: "La contraseña no cumple los requisitos",
      });
    }

    // Calcular hash del token recibido
    const hashedToken = crypto.createHash("sha256").update(token).digest("hex");

    // Buscar token válido
    const user = await User.findOne({
      resetToken: hashedToken,
      resetTokenExpire: { $gt: new Date() },
    }).select("_id");

    if (!user) {
      return res.status(400).json({
        code: "INVALID_RESET_TOKEN",
        error: "El enlace es inválido o ha expirado",
      });
    }

    // Hashear nueva contraseña
    const hashedPassword = await bcrypt.hash(newPassword, 10);

    // Actualizar contraseña y consumir token
    // en una única operación
    const updatedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        resetToken: hashedToken,
        resetTokenExpire: { $gt: new Date() },
      },
      {
        $set: {
          password: hashedPassword,
        },
        $unset: {
          resetToken: 1,
          resetTokenExpire: 1,
        },
      },
      {
        new: true,
      }
    );

    if (!updatedUser) {
      return res.status(400).json({
        code: "INVALID_RESET_TOKEN",
        error: "El enlace es inválido o ha expirado",
      });
    }

    return res.status(200).json({
      code: "PASSWORD_RESET_SUCCESS",
      message: "Contraseña actualizada correctamente",
    });
  } catch (error) {
    console.error("ERROR en resetPassword:", error.name);

    return res.status(500).json({
      code: "SERVER_ERROR",
      error: "Error en el servidor",
    });
  }
};

const getUserProfile = async (req, res) => {
  try {
    const userId = req.user.id;

    const user = await User.findById(userId).select(
      "-password -resetToken -resetTokenExpire -intentsConfirmados"
    );
    if (!user) {
      return res.status(404).json({ error: "Usuario no encontrado" });
    }

    res.json(user);
  } catch (error) {
    console.error("Error en getUserProfile:", error);
    res.status(500).json({ error: "Error en el servidor" });
  }
};

// EXPORTAMOS AMBAS FUNCIONES
module.exports = {
  register,
  login,
  forgotPassword,
  resetPassword,
  getUserProfile,
};
