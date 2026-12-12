import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { requiere } from '../auth.js';

export const rutasGestion = Router();

/**
 * @openapi
 * /api/libros:
 *   post:
 *     tags: [Gestión - Catálogo]
 *     summary: Registrar un nuevo libro en el catálogo
 *     description: Solo bibliotecario.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [isbn, titulo, id_categoria]
 *             properties:
 *               isbn: { type: string, example: "9788420471839" }
 *               titulo: { type: string, example: "Cien años de soledad" }
 *               ano_publicacion: { type: integer, example: 1967 }
 *               editorial: { type: string, example: "Sudamericana" }
 *               id_categoria: { type: string, example: "CAT-01" }
 *               autores:
 *                 type: array
 *                 items: { type: string }
 *                 description: IDs opcionales de autores existentes para asociar en libro_autor
 *     responses:
 *       201: { description: Libro creado }
 *       400: { description: Datos inválidos }
 *       403: { description: Prohibido }
 *       409: { description: ISBN ya existe }
 */
rutasGestion.post('/api/libros', requiere('bibliotecario'), async (req, res) => {
  const { isbn, titulo, ano_publicacion, editorial, id_categoria, autores } = req.body ?? {};

  if (!isbn || !titulo || !id_categoria) {
    return res.status(400).json({ error: 'isbn, titulo e id_categoria son obligatorios' });
  }

  const { rows } = await req.db.query(
    `INSERT INTO biblioteca.libro ("ISBN", "titulo", "ano_publicacion", "editorial", "id_categoria")
     VALUES ($1, $2, $3, $4, $5)
     RETURNING "ISBN" AS isbn, "titulo", "ano_publicacion", "editorial", "id_categoria"`,
    [isbn, titulo, ano_publicacion ?? null, editorial ?? null, id_categoria]
  );

  if (Array.isArray(autores) && autores.length > 0) {
    for (const idAutor of autores) {
      await req.db.query(
        `INSERT INTO biblioteca.libro_autor ("ISBN", "id_autor")
         VALUES ($1, $2)
         ON CONFLICT DO NOTHING`,
        [isbn, idAutor]
      );
    }
  }

  res.status(201).location(`/api/libros/${rows[0].isbn}`).json(rows[0]);
});

/**
 * @openapi
 * /api/ejemplares:
 *   post:
 *     tags: [Gestión - Catálogo]
 *     summary: Agregar un ejemplar físico a un libro existente
 *     description: Solo bibliotecario. Si no se envía num_ejemplar, calcula el siguiente consecutivo como texto.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [isbn]
 *             properties:
 *               isbn: { type: string, example: "9788420471839" }
 *               num_ejemplar: { type: string, example: "1" }
 *               estado: { type: string, enum: [bueno, regular, dañado, en reparación], example: "bueno" }
 *               ubicacion: { type: string, example: "Estante A-12" }
 *     responses:
 *       201: { description: Ejemplar creado }
 *       400: { description: Datos inválidos }
 *       403: { description: Prohibido }
 *       409: { description: Ejemplar duplicado o ISBN inexistente }
 */
rutasGestion.post('/api/ejemplares', requiere('bibliotecario'), async (req, res) => {
  const { isbn, num_ejemplar, estado, ubicacion } = req.body ?? {};

  if (!isbn) {
    return res.status(400).json({ error: 'El campo isbn es obligatorio' });
  }

  const estadosValidos = ['bueno', 'regular', 'dañado', 'en reparación'];
  const estadoFinal = estado ?? 'bueno';
  if (!estadosValidos.includes(estadoFinal)) {
    return res.status(400).json({
      error: `Estado inválido. Valores permitidos: ${estadosValidos.join(', ')}`
    });
  }

  let numero = num_ejemplar ? String(num_ejemplar) : null;
  if (!numero) {
    const sig = await req.db.query(
      `SELECT (COALESCE(MAX(CASE WHEN "num_ejemplar" ~ '^[0-9]+$' THEN "num_ejemplar"::integer END), 0) + 1)::varchar AS siguiente
       FROM biblioteca.ejemplar
       WHERE "ISBN" = $1`,
      [isbn]
    );
    numero = sig.rows[0].siguiente;
  }

  const { rows } = await req.db.query(
    `INSERT INTO biblioteca.ejemplar ("ISBN", "num_ejemplar", "estado", "ubicacion")
     VALUES ($1, $2, $3, $4)
     RETURNING "ISBN" AS isbn, "num_ejemplar", "estado", "ubicacion"`,
    [isbn, numero, estadoFinal, ubicacion ?? null]
  );

  res.status(201).json(rows[0]);
});

/**
 * @openapi
 * /api/ejemplares/{isbn}/{num}/estado:
 *   patch:
 *     tags: [Gestión - Catálogo]
 *     summary: Cambiar el estado físico de un ejemplar
 *     description: Solo bibliotecario. Valida los estados permitidos por chk_ejemplar_estado.
 *     parameters:
 *       - { in: path, name: isbn, required: true, schema: { type: string } }
 *       - { in: path, name: num, required: true, schema: { type: string } }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [estado]
 *             properties:
 *               estado:
 *                 type: string
 *                 enum: [bueno, regular, dañado, en reparación]
 *                 example: "dañado"
 *     responses:
 *       200: { description: Estado actualizado }
 *       400: { description: Estado inválido }
 *       403: { description: Prohibido }
 *       404: { description: Ejemplar no encontrado }
 */
rutasGestion.patch('/api/ejemplares/:isbn/:num/estado', requiere('bibliotecario'), async (req, res) => {
  const { isbn, num } = req.params;
  const { estado } = req.body ?? {};

  const estadosValidos = ['bueno', 'regular', 'dañado', 'en reparación'];
  if (!estado || !estadosValidos.includes(estado)) {
    return res.status(400).json({
      error: `Estado inválido. Valores permitidos: ${estadosValidos.join(', ')}`
    });
  }

  const { rows } = await req.db.query(
    `UPDATE biblioteca.ejemplar
     SET "estado" = $3
     WHERE "ISBN" = $1 AND "num_ejemplar" = $2
     RETURNING "ISBN" AS isbn, "num_ejemplar", "estado", "ubicacion"`,
    [isbn, String(num), estado]
  );

  if (rows.length === 0) {
    return res.status(404).json({ error: 'No existe ese ejemplar para el ISBN indicado' });
  }

  res.json(rows[0]);
});

/**
 * @openapi
 * /api/lectores:
 *   get:
 *     tags: [Gestión - Lectores]
 *     summary: Listar lectores registrados
 *     description: Solo bibliotecario. Nunca expone la columna contrasena.
 *     responses:
 *       200: { description: Lista de lectores }
 *       403: { description: Prohibido }
 *   post:
 *     tags: [Gestión - Lectores]
 *     summary: Registrar un nuevo lector con contraseña hasheada
 *     description: Solo bibliotecario. Hashea la contraseña con bcryptjs antes de insertarla en biblioteca.usuario.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [id_usuario, nombre, correo, contrasena]
 *             properties:
 *               id_usuario: { type: string, example: "1001009999" }
 *               nombre: { type: string, example: "Laura Ríos" }
 *               correo: { type: string, example: "laura.rios@correo-ejemplo.edu.co" }
 *               telefono: { type: string, example: "3009998877" }
 *               contrasena: { type: string, minLength: 8, example: "lector2026!" }
 *     responses:
 *       201: { description: Lector creado }
 *       400: { description: Datos inválidos o contraseña corta }
 *       403: { description: Prohibido }
 *       409: { description: Documento o correo duplicado }
 */
rutasGestion.get('/api/lectores', requiere('bibliotecario'), async (req, res) => {
  const { rows } = await req.db.query(
    `SELECT u."id_usuario",
            u."id_rol",
            u."nombre",
            u."correo",
            u."telefono",
            biblioteca.usuario_tiene_mora(u."id_usuario") AS en_mora
     FROM biblioteca.usuario u
     WHERE u."id_rol" = 'LECTOR'
     ORDER BY u."nombre"`
  );

  res.json(rows);
});

rutasGestion.post('/api/lectores', requiere('bibliotecario'), async (req, res) => {
  const { id_usuario, nombre, correo, telefono, contrasena } = req.body ?? {};

  if (!id_usuario || !nombre || !correo || !contrasena) {
    return res.status(400).json({
      error: 'id_usuario, nombre, correo y contrasena son obligatorios'
    });
  }

  if (typeof contrasena !== 'string' || contrasena.length < 8) {
    return res.status(400).json({
      error: 'La contraseña debe tener al menos 8 caracteres'
    });
  }

  const hash = await bcrypt.hash(contrasena, 10);

  const { rows } = await req.db.query(
    `INSERT INTO biblioteca.usuario
       ("id_usuario", "id_rol", "nombre", "correo", "telefono", "contrasena")
     VALUES ($1, 'LECTOR', $2, $3, $4, $5)
     RETURNING "id_usuario", "id_rol", "nombre", "correo", "telefono"`,
    [id_usuario, nombre, correo, telefono ?? null, hash]
  );

  res.status(201).location(`/api/lectores/${rows[0].id_usuario}`).json(rows[0]);
});