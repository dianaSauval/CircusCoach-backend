const User = require("../models/User");
const bcrypt = require("bcrypt");

// Obtener todos los usuarios (solo admin)
const getUsers = async (req, res) => {
  try {
    const users = await User.find();
    res.status(200).json(users);
  } catch (error) {
    console.error("Error obteniendo usuarios:", error);
    res.status(500).json({ error: "Error en el servidor" });
  }
};

// Obtener usuario por ID
const getUserById = async (req, res) => {
  try {
    const user = await User.findById(req.params.id);
    if (!user) return res.status(404).json({ error: "Usuario no encontrado" });
    res.json(user);
  } catch (error) {
    console.error("Error obteniendo usuario:", error);
    res.status(500).json({ error: "Error en el servidor" });
  }
};

// Crear un usuario
const createUser = async (req, res) => {
  try {
    const { name, surname, email, password, role } = req.body;
    if (!name || !surname || !email || !password) {
      return res
        .status(400)
        .json({ error: "Todos los campos son obligatorios" });
    }
    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return res
        .status(400)
        .json({ error: "Ya existe una cuenta con ese correo electrónico" });
    }
    const hashedPassword = await bcrypt.hash(password, 10);
    const userRole = role || "user";
    const newUser = new User({
      name,
      surname,
      email,
      password: hashedPassword,
      role: userRole,
    });
    await newUser.save();
    res
      .status(201)
      .json({ message: "Usuario creado con éxito", user: newUser });
  } catch (error) {
    console.error("Error creando usuario:", error);
    res
      .status(500)
      .json({ error: "Error en el servidor", details: error.message });
  }
};

// Editar un usuario
const updateUser = async (req, res) => {
  try {
    const updatedUser = await User.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
    });
    if (!updatedUser)
      return res.status(404).json({ error: "Usuario no encontrado" });
    res.json(updatedUser);
  } catch (error) {
    console.error("Error actualizando usuario:", error);
    res.status(500).json({ error: "Error en el servidor" });
  }
};

// Eliminar un usuario (solo admin)
const deleteUser = async (req, res) => {
  try {
    const deletedUser = await User.findByIdAndDelete(req.params.id);
    if (!deletedUser)
      return res.status(404).json({ error: "Usuario no encontrado" });
    res.json({ message: "Usuario eliminado correctamente" });
  } catch (error) {
    console.error("Error eliminando usuario:", error);
    res.status(500).json({ error: "Error en el servidor" });
  }
};

// 🔹 CURSOS: Marcar clase como completada
const marcarClaseCurso = async (req, res) => {
  const { id, courseId } = req.params;
  const { classId } = req.body;

  try {
    const user = await User.findById(id);
    if (!user) return res.status(404).json({ error: "Usuario no encontrado" });

    let curso = user.progresoCursos.find(
      (p) => p.courseId.toString() === courseId
    );
    if (!curso) {
      user.progresoCursos.push({ courseId, clasesCompletadas: [classId] });
    } else {
      if (!curso.clasesCompletadas.includes(classId)) {
        curso.clasesCompletadas.push(classId);
      }
    }
    await user.save();
    res.json({
      message: "Clase marcada como completada en curso",
      progreso: user.progresoCursos,
    });
  } catch (error) {
    console.error("Error marcando clase en curso:", error);
    res.status(500).json({ error: "Error en el servidor" });
  }
};

// 🔹 CURSOS: Desmarcar clase
const desmarcarClaseCurso = async (req, res) => {
  const { id, courseId } = req.params;
  const { classId } = req.body;

  try {
    const user = await User.findById(id);
    if (!user) return res.status(404).json({ error: "Usuario no encontrado" });

    const progreso = user.progresoCursos.find(
      (p) => p.courseId.toString() === courseId
    );
    if (progreso) {
      progreso.clasesCompletadas = progreso.clasesCompletadas.filter(
        (cid) => cid.toString() !== classId
      );
    }
    await user.save();
    res.json({
      message: "Clase desmarcada del curso",
      progreso: user.progresoCursos,
    });
  } catch (error) {
    console.error("Error desmarcando clase de curso:", error);
    res.status(500).json({ error: "Error en el servidor" });
  }
};

// 🔹 FORMACIONES: Marcar clase
const marcarClaseFormacion = async (req, res) => {
  const { id, formationId } = req.params;
  const { classId } = req.body;

  try {
    const user = await User.findById(id);
    if (!user) return res.status(404).json({ error: "Usuario no encontrado" });

    let formacion = user.progresoFormaciones.find(
      (p) => p.formationId.toString() === formationId
    );
    if (!formacion) {
      user.progresoFormaciones.push({
        formationId,
        clasesCompletadas: [classId],
      });
    } else {
      if (!formacion.clasesCompletadas.includes(classId)) {
        formacion.clasesCompletadas.push(classId);
      }
    }
    await user.save();
    res.json({
      message: "Clase marcada como hecha en formación",
      progreso: user.progresoFormaciones,
    });
  } catch (error) {
    console.error("Error marcando clase en formación:", error);
    res.status(500).json({ error: "Error en el servidor" });
  }
};

// 🔹 FORMACIONES: Desmarcar clase
const desmarcarClaseFormacion = async (req, res) => {
  const { id, formationId } = req.params;
  const { classId } = req.body;

  try {
    const user = await User.findById(id);
    if (!user) return res.status(404).json({ error: "Usuario no encontrado" });

    const progreso = user.progresoFormaciones.find(
      (p) => p.formationId.toString() === formationId
    );
    if (progreso) {
      progreso.clasesCompletadas = progreso.clasesCompletadas.filter(
        (cid) => cid.toString() !== classId
      );
    }
    await user.save();
    res.json({
      message: "Clase desmarcada de formación",
      progreso: user.progresoFormaciones,
    });
  } catch (error) {
    console.error("Error desmarcando clase en formación:", error);
    res.status(500).json({ error: "Error en el servidor" });
  }
};

// 🔹 FORMACIONES: Obtener progreso
const obtenerProgresoFormacion = async (req, res) => {
  const { id, formationId } = req.params;

  try {
    const user = await User.findById(id);
    if (!user) return res.status(404).json({ error: "Usuario no encontrado" });

    const progreso = user.progresoFormaciones.find(
      (p) => p.formationId.toString() === formationId
    );
    res.json(progreso || { formationId, clasesCompletadas: [] });
  } catch (error) {
    console.error("Error obteniendo progreso de formación:", error);
    res.status(500).json({ error: "Error en el servidor" });
  }
};

// 🔹 Obtener progreso del usuario en un curso
const obtenerProgresoCurso = async (req, res) => {
  const { id, courseId } = req.params;

  try {
    const user = await User.findById(id).populate(
      "progresoCursos.clasesCompletadas"
    );
    if (!user) return res.status(404).json({ error: "Usuario no encontrado" });

    const progreso = user.progresoCursos.find(
      (p) => p.courseId.toString() === courseId
    );
    res.json(progreso || { courseId, clasesCompletadas: [] });
  } catch (error) {
    console.error("Error obteniendo progreso del curso:", error);
    res.status(500).json({ error: "Error en el servidor" });
  }
};

// Agregar curso a cursosComprados (opcional)
const comprarCurso = async (req, res) => {
  const { id, courseId } = req.params;

  try {
    const user = await User.findById(id);
    if (!user) {
      return res.status(404).json({ error: "Usuario no encontrado" });
    }

    const yaComprado = user.cursosComprados.some(
      (item) => item.courseId?.toString() === courseId
    );

    const yaAceptado = user.aceptacionTerminos.some(
      (item) => item.itemId?.toString() === courseId && item.tipo === "curso"
    );

    if (!yaComprado) {
      const fechaExpiracion = new Date();
      fechaExpiracion.setFullYear(fechaExpiracion.getFullYear() + 1);

      user.cursosComprados.push({
        courseId,
        fechaExpiracion,
      });
    }

    if (!yaAceptado) {
      user.aceptacionTerminos.push({
        tipo: "curso",
        itemId: courseId,
        aceptado: true,
        fecha: new Date(),
      });
    }

    await user.save();

    res.json({
      message: "Curso agregado a cursos comprados",
      cursos: user.cursosComprados,
    });
  } catch (error) {
    console.error("Error comprando curso:", error);
    res.status(500).json({ error: "Error en el servidor" });
  }
};

// Obtener cursos y formaciones compradas
// Obtener cursos, formaciones y libros comprados
const getComprasDelUsuario = async (req, res) => {
  try {
    const userId = req.user.id;

    const user = await User.findById(userId)
      .populate("cursosComprados.courseId")
      .populate("formacionesCompradas.formationId")
      .populate("librosComprados.bookId");

    if (!user) {
      return res.status(404).json({
        error: "Usuario no encontrado",
      });
    }

    // Filtrar referencias a contenidos que ya no existen
    const cursos = (user.cursosComprados || []).filter((c) => c?.courseId?._id);

    const formaciones = (user.formacionesCompradas || []).filter(
      (f) => f?.formationId?._id
    );

    const libros = (user.librosComprados || []).filter((l) => l?.bookId?._id);

    // Detectar referencias inválidas sin eliminar compras
    console.log("📚 Compras del usuario:", {
      cursos: cursos.length,
      formaciones: formaciones.length,
      libros: libros.length,
    });

    console.log("⚠️ Referencias no encontradas:", {
      cursos: user.cursosComprados.length - cursos.length,
      formaciones: user.formacionesCompradas.length - formaciones.length,
      libros: user.librosComprados.length - libros.length,
    });

    res.json({
      cursos,
      formaciones,
      libros,
    });
  } catch (error) {
    console.error("❌ Error en getComprasDelUsuario:", error);

    res.status(500).json({
      error: "Error en el servidor",
      details: error.message,
    });
  }
};

module.exports = {
  getUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
  marcarClaseCurso,
  desmarcarClaseCurso,
  obtenerProgresoCurso,
  marcarClaseFormacion,
  desmarcarClaseFormacion,
  obtenerProgresoFormacion,
  comprarCurso,
  getComprasDelUsuario,
};
