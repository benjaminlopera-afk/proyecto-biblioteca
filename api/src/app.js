import express from 'express';
import { apiReference } from '@scalar/express-api-reference';
import { rutasAuth } from './auth.js';
import { rutasCoreGui } from './rutas/core-gui.js';
import { rutasGestion } from './rutas/gestion-rutas.js';
import { rutasReportes } from './rutas/reportes.js';
import { especificacion } from './openapi.js';
import { manejarError } from './errores.js';
import { verificarConexiones } from './db.js';

const app = express();
app.use(express.json());
app.use(express.static('public'));

app.get('/openapi.json', (req, res) => res.json(especificacion));
app.use('/docs', apiReference({ url: '/openapi.json' }));

app.use(rutasAuth);
app.use(rutasCoreGui);
app.use(rutasGestion);
app.use(rutasReportes);

app.use((req, res) => res.status(404).json({ error: `No existe ${req.method} ${req.path}` }));
app.use(manejarError);

const puerto = Number(process.env.PORT ?? 3000);

console.log('Verificando las conexiones a PostgreSQL...');
await verificarConexiones();
app.listen(puerto, () => {
  console.log(`API en http://localhost:${puerto}  ·  documentación en http://localhost:${puerto}/docs`);
});