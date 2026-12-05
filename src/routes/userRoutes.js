const express = require("express");

const {
  getUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
  getComprasDelUsuario,

  // Cursos
  marcarClaseCurso,
  desmarcarClaseCurso,
  obtenerProgresoCurso,

  // Formaciones
  marcarClaseFormacion,
  desmarcarClaseFormacion,
  obtenerProgresoFormacion,
} = require("../controllers/userController");

const {
  authMiddleware,
  isAdminMiddleware,
  isOwnerOrAdminMiddleware,
} = require("../middlewares/authMiddleware");

const router = express.Router();

// =========================
// MIS COMPRAS
// =========================

router.get("/mis-compras", authMiddleware, getComprasDelUsuario);

// =========================
// USUARIOS
// =========================

router.get("/", authMiddleware, isAdminMiddleware, getUsers);

router.get("/:id", authMiddleware, isOwnerOrAdminMiddleware, getUserById);

router.post("/", authMiddleware, isAdminMiddleware, createUser);

router.put("/:id", authMiddleware, isOwnerOrAdminMiddleware, updateUser);

router.delete("/:id", authMiddleware, isAdminMiddleware, deleteUser);

// =========================
// PROGRESO EN CURSOS
// =========================

router.post(
  "/:id/progreso-curso/:courseId",
  authMiddleware,
  isOwnerOrAdminMiddleware,
  marcarClaseCurso
);

router.delete(
  "/:id/progreso-curso/:courseId/:classId",
  authMiddleware,
  isOwnerOrAdminMiddleware,
  desmarcarClaseCurso
);

router.get(
  "/:id/progreso-curso/:courseId",
  authMiddleware,
  isOwnerOrAdminMiddleware,
  obtenerProgresoCurso
);

// =========================
// PROGRESO EN FORMACIONES
// =========================

router.post(
  "/:id/progreso-formacion/:formationId",
  authMiddleware,
  isOwnerOrAdminMiddleware,
  marcarClaseFormacion
);

router.delete(
  "/:id/progreso-formacion/:formationId/:classId",
  authMiddleware,
  isOwnerOrAdminMiddleware,
  desmarcarClaseFormacion
);

router.get(
  "/:id/progreso-formacion/:formationId",
  authMiddleware,
  isOwnerOrAdminMiddleware,
  obtenerProgresoFormacion
);

module.exports = router;
