import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { requiere } from '../auth.js';

export const rutasCoreGui = Router();

// --- LECTOR / BIBLIOTECARIO / AUDITOR ---

/**
 * @openapi
 * /catalogo:
 *   get:
 *     tags: [Catálogo]
 *     summary: Consultar catálogo con ejemplares disponibles
 *     responses:
 *       200: { description: Lista de libros del catálogo }
 */
rutasCoreGui.get('/catalogo', requiere('lector', 'bibliotecario', 'auditor'), async (req, res) => {
  const q = (req.query.q ?? '').toString().trim();
  if (q) {
    const { rows } = await req.db.query(
      `SELECT * FROM biblioteca.vista_catalogo
       WHERE titulo ILIKE $1 OR autores ILIKE $1 OR categoria ILIKE $1 OR "ISBN" ILIKE $1`,
      [`%${q}%`]
    );
    return res.json(rows);
  }
  const { rows } = await req.db.query('SELECT * FROM biblioteca.vista_catalogo');
  res.json(rows);
});

/**
 * @openapi
 * /mis-prestamos:
 *   get:
 *     tags: [Préstamos]
 *     summary: Consultar historial de préstamos del lector autenticado
 *     responses:
 *       200: { description: Préstamos propios }
 */
rutasCoreGui.get('/mis-prestamos', requiere('lector'), async (req, res) => {
  const { rows } = await req.db.query(
    'SELECT * FROM biblioteca.mis_prestamos($1)',
    [req.sesion.id_usuario]
  );
  res.json(rows);
});

// --- BIBLIOTECARIO / AUDITOR ---

/**
 * @openapi
 * /prestamos:
 *   get:
 *     tags: [Préstamos]
 *     summary: Listar todos los préstamos con cálculo de mora
 *     responses:
 *       200: { description: Listado de préstamos }
 */
rutasCoreGui.get('/prestamos', requiere('bibliotecario', 'auditor'), async (req, res) => {
  const soloAbiertos = req.query.abiertos === 'true';
  const sql = soloAbiertos
    ? 'SELECT * FROM biblioteca.vista_prestamo WHERE "fecha_real" IS NULL ORDER BY "fecha_pactada"'
    : 'SELECT * FROM biblioteca.vista_prestamo ORDER BY "fecha_prestamo" DESC';
  const { rows } = await req.db.query(sql);
  res.json(rows);
});

/**
 * @openapi
 * /prestamos:
 *   post:
 *     tags: [Préstamos]
 *     summary: Registrar préstamo mediante procedimiento almacenado
 *     responses:
 *       201: { description: Préstamo creado }
 *       422: { $ref: '#/components/responses/ReglaNegocio' }
 */
rutasCoreGui.post('/prestamos', requiere('bibliotecario'), async (req, res) => {
  const {
    id_prestamo,
    ISBN,
    num_ejemplar,
    id_usuario,
    fecha_prestamo,
    fecha_pactada,
  } = req.body ?? {};

  await req.db.query(
    'CALL biblioteca.registrar_prestamo($1, $2, $3, $4, $5, COALESCE($6::date, CURRENT_DATE), $7)',
    [
      id_prestamo,
      ISBN,
      num_ejemplar,
      id_usuario,
      req.sesion.id_usuario,
      fecha_prestamo || null,
      fecha_pactada,
    ]
  );

  res.status(201).json({ mensaje: `Préstamo ${id_prestamo} registrado correctamente` });
});

/**
 * @openapi
 * /prestamos/{id}/devolucion:
 *   patch:
 *     tags: [Préstamos]
 *     summary: Registrar devolución de un préstamo abierto
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       200: { description: Devolución registrada }
 *       422: { $ref: '#/components/responses/ReglaNegocio' }
 */
rutasCoreGui.patch('/prestamos/:id/devolucion', requiere('bibliotecario'), async (req, res) => {
  const { fecha_real } = req.body ?? {};
  await req.db.query(
    'CALL biblioteca.registrar_devolucion($1, COALESCE($2::date, CURRENT_DATE))',
    [req.params.id, fecha_real || null]
  );
  res.json({ mensaje: `Devolución del préstamo ${req.params.id} registrada` });
});

// --- ADMINISTRADOR ---

rutasCoreGui.get('/roles', requiere('administrador', 'bibliotecario'), async (req, res) => {
  const { rows } = await req.db.query('SELECT "id_rol", "nombre_rol" FROM biblioteca.rol');
  res.json(rows);
});

rutasCoreGui.get('/usuarios', requiere('administrador'), async (req, res) => {
  const { rows } = await req.db.query(
    'SELECT "id_usuario", "id_rol", "nombre", "correo", "telefono" FROM biblioteca.usuario ORDER BY "nombre"'
  );
  res.json(rows);
});

rutasCoreGui.post('/usuarios', requiere('administrador'), async (req, res) => {
  const { id_usuario, id_rol, nombre, correo, telefono, contrasena } = req.body ?? {};
  if (!id_usuario || !id_rol || !nombre || !correo || !contrasena) {
    return res.status(400).json({ error: 'Faltan datos obligatorios del usuario' });
  }
  const hash = await bcrypt.hash(contrasena, 10);
  await req.db.query(
    `INSERT INTO biblioteca.usuario ("id_usuario", "id_rol", "nombre", "correo", "telefono", "contrasena")
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [id_usuario, id_rol, nombre, correo, telefono || null, hash]
  );
  res.status(201).json({ mensaje: `Usuario ${id_usuario} creado correctamente` });
});

rutasCoreGui.patch('/usuarios/:id/rol', requiere('administrador'), async (req, res) => {
  const { id_rol } = req.body ?? {};
  const { rowCount } = await req.db.query(
    'UPDATE biblioteca.usuario SET "id_rol" = $1 WHERE "id_usuario" = $2',
    [id_rol, req.params.id]
  );
  if (rowCount === 0) {
    return res.status(404).json({ error: 'Usuario no encontrado' });
  }
  res.json({ mensaje: `Rol de ${req.params.id} actualizado a ${id_rol}` });
});

// --- AUDITOR ---

rutasCoreGui.get('/auditoria', requiere('auditor'), async (req, res) => {
  const { rows } = await req.db.query(
    'SELECT * FROM biblioteca.auditoria_prestamo ORDER BY id_auditoria DESC LIMIT 100'
  );
  res.json(rows);
});

rutasCoreGui.get('/reportes/libros-mas-prestados', requiere('auditor'), async (req, res) => {
  const { rows } = await req.db.query(
    'SELECT * FROM biblioteca.vista_reporte_libros_mas_prestados'
  );
  res.json(rows);
});