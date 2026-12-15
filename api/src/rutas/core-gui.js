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
 *     parameters:
 *       - in: query
 *         name: q
 *         schema: { type: string }
 *         description: Filtro opcional por título, autor, categoría o ISBN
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
 *       403: { $ref: '#/components/responses/Prohibido' }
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
 *     parameters:
 *       - in: query
 *         name: abiertos
 *         schema: { type: boolean }
 *         description: Si es true, filtra solo préstamos sin devolver
 *     responses:
 *       200: { description: Listado de préstamos }
 *   post:
 *     tags: [Préstamos]
 *     summary: Registrar préstamo mediante procedimiento almacenado
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [id_prestamo, ISBN, num_ejemplar, id_usuario, fecha_pactada]
 *             properties:
 *               id_prestamo: { type: string, example: "PREST-901" }
 *               ISBN: { type: string, example: "9788420471839" }
 *               num_ejemplar: { type: string, example: "1" }
 *               id_usuario: { type: string, example: "1000000001" }
 *               fecha_pactada: { type: string, format: date, example: "2026-12-29" }
 *     responses:
 *       201: { description: Préstamo creado }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       422: { $ref: '#/components/responses/ReglaNegocio' }
 */
rutasCoreGui.get('/prestamos', requiere('bibliotecario', 'auditor'), async (req, res) => {
  const soloAbiertos = req.query.abiertos === 'true';
  const sql = soloAbiertos
    ? 'SELECT * FROM biblioteca.vista_prestamo WHERE "fecha_real" IS NULL ORDER BY "fecha_pactada"'
    : 'SELECT * FROM biblioteca.vista_prestamo ORDER BY "fecha_prestamo" DESC';
  const { rows } = await req.db.query(sql);
  res.json(rows);
});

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
 *       403: { $ref: '#/components/responses/Prohibido' }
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

/**
 * @openapi
 * /roles:
 *   get:
 *     tags: [Administración]
 *     summary: Listar roles disponibles en el sistema
 *     responses:
 *       200: { description: Lista de roles }
 *       403: { $ref: '#/components/responses/Prohibido' }
 */
rutasCoreGui.get('/roles', requiere('administrador', 'bibliotecario'), async (req, res) => {
  const { rows } = await req.db.query('SELECT "id_rol", "nombre_rol" FROM biblioteca.rol');
  res.json(rows);
});

/**
 * @openapi
 * /usuarios:
 *   get:
 *     tags: [Administración]
 *     summary: Listar usuarios sin exponer contraseñas
 *     responses:
 *       200: { description: Lista de usuarios }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *   post:
 *     tags: [Administración]
 *     summary: Crear cuenta de usuario con contraseña hasheada
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [id_usuario, id_rol, nombre, correo, contrasena]
 *             properties:
 *               id_usuario: { type: string, example: "BIBLIO-002" }
 *               id_rol: { type: string, example: "BIBLIO" }
 *               nombre: { type: string, example: "Pedro Bibliotecario" }
 *               correo: { type: string, example: "pedro@biblioteca.edu.co" }
 *               telefono: { type: string, example: "3001112233" }
 *               contrasena: { type: string, example: "claveSegura2026" }
 *     responses:
 *       201: { description: Usuario creado }
 *       400: { $ref: '#/components/responses/Invalido' }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       409: { $ref: '#/components/responses/Conflicto' }
 */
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

/**
 * @openapi
 * /usuarios/{id}/rol:
 *   patch:
 *     tags: [Administración]
 *     summary: Cambiar el rol de un usuario existente
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [id_rol]
 *             properties:
 *               id_rol: { type: string, example: "AUDITOR" }
 *     responses:
 *       200: { description: Rol actualizado }
 *       403: { $ref: '#/components/responses/Prohibido' }
 *       404: { $ref: '#/components/responses/NoEncontrado' }
 */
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

/**
 * @openapi
 * /auditoria:
 *   get:
 *     tags: [Reportes - Auditoría]
 *     summary: Consultar últimos 100 registros de auditoría de préstamos
 *     responses:
 *       200: { description: Registros de auditoría }
 *       403: { $ref: '#/components/responses/Prohibido' }
 */
rutasCoreGui.get('/auditoria', requiere('auditor'), async (req, res) => {
  const { rows } = await req.db.query(
    'SELECT * FROM biblioteca.auditoria_prestamo ORDER BY id_auditoria DESC LIMIT 100'
  );
  res.json(rows);
});

/**
 * @openapi
 * /reportes/libros-mas-prestados:
 *   get:
 *     tags: [Reportes - Auditoría]
 *     summary: Ranking de libros más prestados
 *     responses:
 *       200: { description: Libros más prestados }
 *       403: { $ref: '#/components/responses/Prohibido' }
 */
rutasCoreGui.get('/reportes/libros-mas-prestados', requiere('auditor'), async (req, res) => {
  const { rows } = await req.db.query(
    'SELECT * FROM biblioteca.vista_reporte_libros_mas_prestados'
  );
  res.json(rows);
});