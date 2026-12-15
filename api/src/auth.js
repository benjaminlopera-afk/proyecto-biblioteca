// Login y control de acceso por perfil.
//
// Sesión simple (el proyecto no exige JWT ni OAuth): al iniciar sesión se
// entrega un token al azar, que se guarda en memoria junto con el perfil.
// El cliente lo manda en cada petición: "Authorization: Bearer <token>".
// Si el servidor se reinicia, las sesiones se pierden y hay que volver a
// entrar; para un proyecto de curso es suficiente.
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { pools } from './db.js';

const sesiones = new Map();

const mapaPerfil = {
  LECTOR: 'lector',
  BIBLIO: 'bibliotecario',
  ADMIN: 'administrador',
  AUDITOR: 'auditor',
};

export const rutasAuth = Router();

/**
 * @openapi
 * /login:
 *   post:
 *     tags: [Sesión]
 *     summary: Iniciar sesión
 *     description: Verifica correo y contraseña contra biblioteca.usuario_para_login y entrega un token Bearer.
 *     security: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [correo, contrasena]
 *             properties:
 *               correo: { type: string, example: biblioteca@gmail.com }
 *               contrasena: { type: string, example: biblio123 }
 *     responses:
 *       200:
 *         description: Sesión iniciada
 *       400: { $ref: '#/components/responses/Invalido' }
 *       401: { $ref: '#/components/responses/NoAutenticado' }
 */
rutasAuth.post('/login', async (req, res) => {
  const identificador = req.body?.correo ?? req.body?.usuario;
  const { contrasena } = req.body ?? {};

  if (typeof identificador !== 'string' || typeof contrasena !== 'string') {
    return res.status(400).json({ error: 'Se requieren correo y contrasena' });
  }

  const { rows } = await pools.autenticador.query(
    'SELECT "id_usuario", "id_rol", "nombre", "correo", "contrasena" FROM biblioteca.usuario_para_login($1)',
    [identificador]
  );

  const cuenta = rows[0];
  if (!cuenta || !(await bcrypt.compare(contrasena, cuenta.contrasena))) {
    return res.status(401).json({ error: 'Correo o contraseña incorrectos' });
  }

  const perfil = mapaPerfil[cuenta.id_rol];
  if (!perfil) {
    return res.status(403).json({ error: `Rol ${cuenta.id_rol} no habilitado` });
  }

  const usuario = {
    id_usuario: cuenta.id_usuario,
    id_rol: cuenta.id_rol,
    perfil,
    nombre: cuenta.nombre,
    correo: cuenta.correo,
  };

  const token = randomUUID();
  sesiones.set(token, usuario);
  res.json({ token, perfil, usuario });
});

/**
 * @openapi
 * /logout:
 *   post:
 *     tags: [Sesión]
 *     summary: Cerrar sesión
 *     responses:
 *       204: { description: Sesión cerrada }
 */
rutasAuth.post('/logout', (req, res) => {
  sesiones.delete(tokenDe(req));
  res.status(204).end();
});

rutasAuth.get('/me', (req, res) => {
  const sesion = sesiones.get(tokenDe(req));
  if (!sesion) {
    return res.status(401).json({ error: 'Debe iniciar sesión' });
  }
  res.json({ usuario: sesion });
});

function tokenDe(req) {
  const [tipo, token] = (req.get('Authorization') ?? '').split(' ');
  return tipo === 'Bearer' ? token : undefined;
}

export function requiere(...perfiles) {
  return (req, res, next) => {
    const sesion = sesiones.get(tokenDe(req));
    if (!sesion) {
      return res.status(401).json({ error: 'Debe iniciar sesión' });
    }
    if (!perfiles.includes(sesion.perfil)) {
      return res.status(403).json({ error: `El perfil ${sesion.perfil} no puede hacer esta operación` });
    }
    req.sesion = sesion;
    req.db = pools[sesion.perfil];
    next();
  };
}