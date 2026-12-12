import { Router } from 'express';
import { requiere } from '../auth.js';

export const rutasReportes = Router();

/**
 * @openapi
 * /api/reportes/usuarios-mora:
 *   get:
 *     tags: [Reportes - Auditoría]
 *     summary: Usuarios con préstamos en mora
 *     description: Solo auditor. Consulta la vista vista_reporte_usuarios_mora.
 *     responses:
 *       200: { description: Lista de usuarios morosos y días de atraso }
 *       403: { description: Prohibido }
 */
rutasReportes.get('/api/reportes/usuarios-mora', requiere('auditor'), async (req, res) => {
  const { rows } = await req.db.query('SELECT * FROM biblioteca.vista_reporte_usuarios_mora');
  res.json(rows);
});

/**
 * @openapi
 * /api/reportes/ocupacion-categoria:
 *   get:
 *     tags: [Reportes - Auditoría]
 *     summary: Ocupación y demanda por categoría
 *     description: Solo auditor. Consulta la vista vista_reporte_ocupacion_categoria.
 *     responses:
 *       200: { description: Conteo de libros y préstamos por categoría }
 *       403: { description: Prohibido }
 */
rutasReportes.get('/api/reportes/ocupacion-categoria', requiere('auditor'), async (req, res) => {
  const { rows } = await req.db.query('SELECT * FROM biblioteca.vista_reporte_ocupacion_categoria');
  res.json(rows);
});

/**
 * @openapi
 * /api/reportes/actividad-bibliotecarios:
 *   get:
 *     tags: [Reportes - Auditoría]
 *     summary: Actividad operativa de bibliotecarios
 *     description: Solo auditor. Consulta la vista vista_reporte_actividad_bibliotecarios.
 *     responses:
 *       200: { description: Resumen de préstamos gestionados por bibliotecario }
 *       403: { description: Prohibido }
 */
rutasReportes.get('/api/reportes/actividad-bibliotecarios', requiere('auditor'), async (req, res) => {
  const { rows } = await req.db.query('SELECT * FROM biblioteca.vista_reporte_actividad_bibliotecarios');
  res.json(rows);
});