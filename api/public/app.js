// Interfaz del Proyecto Biblioteca. Solo habla con la API (fetch); no tiene credenciales de la base.
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nombrePerfil = { lector: 'Lector', bibliotecario: 'Bibliotecario', administrador: 'Administrador', auditor: 'Auditor' };
let sesion = JSON.parse(sessionStorage.getItem('sesion') || 'null');
let actual = 'inicio';

// ---------- API y avisos ----------
async function api(ruta, metodo = 'GET', cuerpo) {
  const r = await fetch(ruta, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(sesion && { Authorization: `Bearer ${sesion.token}` }) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  if (r.status === 401 && sesion && ruta !== '/login') { salir('La sesión expiró. Inicia sesión de nuevo.'); throw new Error('La sesión expiró'); }
  const datos = r.status === 204 ? null : await r.json().catch(() => null);
  if (!r.ok) throw new Error(datos?.error ?? `Error ${r.status}`);
  return datos;
}
function aviso(texto, ok = true) {
  const c = $('#aviso');
  c.textContent = texto; c.className = ok ? 'ok' : 'err'; c.hidden = false;
  clearTimeout(aviso.t); aviso.t = setTimeout(() => (c.hidden = true), 6000);
}

// ---------- tablas con filtro, orden y exportación ----------
const tablas = {}; let nTabla = 0;
const enMora = (f) => f.estado_mora === 'Con mora';
const cmp = (a, b) => (a == null) - (b == null) || (isNaN(a) || isNaN(b) ? String(a).localeCompare(String(b), 'es') : a - b);
const insignias = { 'Con mora': 'mal', 'Sin mora': 'bien', bueno: 'bien', regular: 'aviso', 'dañado': 'mal', 'en reparación': 'aviso' };
const etiquetas = { ano_publicacion: 'Año publicación', anio_publicacion: 'Año publicación' };

function formato(v, c) {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  if (typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v)) return c === 'fecha_hora' ? v.slice(0, 16).replace('T', ' ') : v.slice(0, 10);
  return v;
}
function celda(v, c) {
  if (c === 'en_mora') return `<span class="ins ${v ? 'mal' : 'bien'}">${v ? 'En mora' : 'Al día'}</span>`;
  const t = formato(v, c);
  return insignias[t] ? `<span class="ins ${insignias[t]}">${esc(t)}</span>` : esc(t);
}
function tabla(filas, { accion, nombre = 'datos', buscar = true } = {}) {
  const id = 't' + ++nTabla;
  tablas[id] = { filas, accion, nombre, orden: null, dir: 1, q: '' };
  const herr = buscar ? `<div class="herr"><input type="search" data-q placeholder="Filtrar…" aria-label="Filtrar tabla" /><span class="cuenta"></span><button data-csv>Exportar CSV</button></div>` : '';
  return `<div class="tabla" id="${id}">${herr}<div class="scroll"></div></div>`;
}
function pintar(id) {
  const T = tablas[id], el = document.getElementById(id);
  let f = T.filas.filter((r) => !T.q || Object.values(r).join(' ').toLowerCase().includes(T.q));
  if (T.orden) f = [...f].sort((a, b) => cmp(a[T.orden], b[T.orden]) * T.dir);
  T.vista = f;
  const cols = T.filas.length ? Object.keys(T.filas[0]) : [];
  el.querySelector('.scroll').innerHTML = !f.length ? '<p class="vacio">No hay resultados para mostrar.</p>'
    : `<table><thead><tr>${cols.map((c) => `<th data-col="${esc(c)}">${esc(etiquetas[c] ?? c.replace(/_/g, ' '))}${T.orden === c ? (T.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('')}${T.accion ? '<th></th>' : ''}</tr></thead>
      <tbody>${f.map((r) => `<tr>${cols.map((c) => `<td>${celda(r[c], c)}</td>`).join('')}${T.accion ? `<td>${T.accion(r)}</td>` : ''}</tr>`).join('')}</tbody></table>`;
  const n = el.querySelector('.cuenta'); if (n) n.textContent = `${f.length} de ${T.filas.length}`;
}
function exportar(id) {
  const T = tablas[id], cols = Object.keys(T.filas[0] ?? {});
  const csv = [cols, ...T.vista.map((r) => cols.map((c) => formato(r[c], c)))].map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })), download: `${T.nombre}.csv` });
  a.click(); URL.revokeObjectURL(a.href);
}

// ---------- formularios en ventana modal ----------
function formulario(titulo, campos, enviar, boton = 'Guardar', nota = '') {
  const campo = (c) => `<label>${esc(c.l)}${c.opts
    ? `<select name="${c.n}"${c.req ? ' required' : ''}>${c.opts.map(([v, t]) => `<option value="${esc(v)}"${v == c.val ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`
    : `<input name="${c.n}" type="${c.t || 'text'}" value="${esc(c.val ?? '')}" ${c.req ? 'required' : ''} ${c.x || ''} />`}</label>`;
  const m = $('#modal');
  m.innerHTML = `<form><h2>${esc(titulo)}</h2>${campos.map(campo).join('')}${nota ? `<p class="ayuda">${esc(nota)}</p>` : ''}<div class="error" hidden></div>
    <div class="pie"><button type="button" data-cerrar>Cancelar</button><button class="primario">${esc(boton)}</button></div></form>`;
  m.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const datos = Object.fromEntries([...new FormData(e.target)].filter(([, v]) => v !== ''));
    try { await enviar(datos); m.close(); mostrar(actual); }
    catch (err) { const x = m.querySelector('.error'); x.textContent = err.message; x.hidden = false; }
  };
  m.querySelector('[data-cerrar]').onclick = () => m.close();
  m.showModal();
}
const hoyMas = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
const estados = ['bueno', 'regular', 'dañado', 'en reparación'].map((e) => [e, e]);

async function nuevoPrestamo() {
  const [lectores, libros] = await Promise.all([api('/api/lectores'), api('/catalogo')]);
  formulario('Registrar préstamo', [
    { n: 'id_usuario', l: 'Lector', req: 1, opts: lectores.map((l) => [l.id_usuario, `${l.nombre} (${l.id_usuario})${l.en_mora ? ' · en mora' : ''}`]) },
    { n: 'ISBN', l: 'ISBN del libro', req: 1, x: 'pattern="[0-9]{13}" maxlength="13" inputmode="numeric" list="isbns"' },
    { n: 'num_ejemplar', l: 'Número de ejemplar', req: 1 },
    { n: 'fecha_pactada', l: 'Fecha pactada de devolución', t: 'date', val: hoyMas(14), req: 1, x: `min="${hoyMas(0)}"` },
  ], async (d) => {
    const r = await api('/prestamos', 'POST', { ...d, id_prestamo: 'PRES-' + new Date().toISOString().replace(/\D/g, '').slice(0, 14) });
    aviso(r.mensaje);
  }, 'Registrar', 'Queda a tu nombre y con fecha de hoy. El código del préstamo se genera solo.');
  $('#modal form').insertAdjacentHTML('beforeend', `<datalist id="isbns">${libros.filter((l) => l.ISBN).map((l) => `<option value="${esc(l.ISBN)}">${esc(l.titulo)}</option>`).join('')}</datalist>`);
}
const nuevoLibro = () => formulario('Nuevo libro', [
  { n: 'isbn', l: 'ISBN (13 dígitos)', req: 1, x: 'pattern="[0-9]{13}" maxlength="13"' }, { n: 'titulo', l: 'Título', req: 1 },
  { n: 'id_categoria', l: 'Código de categoría', req: 1 }, { n: 'editorial', l: 'Editorial' },
  { n: 'ano_publicacion', l: 'Año de publicación', t: 'number', x: 'min="1450" max="2100"' }, { n: 'autores', l: 'Códigos de autor (separados por coma)' },
], async (d) => {
  const autores = (d.autores || '').split(',').map((a) => a.trim()).filter(Boolean);
  await api('/api/libros', 'POST', { ...d, ano_publicacion: d.ano_publicacion && +d.ano_publicacion, autores });
  aviso('Libro registrado');
}, 'Registrar libro', 'La categoría y los autores deben existir en la base.');
const nuevoEjemplar = (isbn = '') => formulario('Agregar ejemplar', [
  { n: 'isbn', l: 'ISBN', req: 1, val: isbn }, { n: 'estado', l: 'Estado físico', opts: estados, req: 1 }, { n: 'ubicacion', l: 'Ubicación (estante)' },
], async (d) => { const r = await api('/api/ejemplares', 'POST', d); aviso(`Ejemplar ${r.num_ejemplar} agregado`); }, 'Agregar', 'El número de ejemplar se asigna solo.');
const cambiarEstado = () => formulario('Cambiar estado de un ejemplar', [
  { n: 'isbn', l: 'ISBN', req: 1 }, { n: 'num', l: 'Número de ejemplar', req: 1 }, { n: 'estado', l: 'Nuevo estado', opts: estados, req: 1 },
], async (d) => { await api(`/api/ejemplares/${encodeURIComponent(d.isbn)}/${encodeURIComponent(d.num)}/estado`, 'PATCH', { estado: d.estado }); aviso('Estado actualizado'); }, 'Actualizar');
const nuevoLector = () => formulario('Registrar lector', [
  { n: 'id_usuario', l: 'Documento', req: 1 }, { n: 'nombre', l: 'Nombre completo', req: 1 }, { n: 'correo', l: 'Correo', t: 'email', req: 1 },
  { n: 'telefono', l: 'Teléfono' }, { n: 'contrasena', l: 'Contraseña inicial', t: 'password', req: 1, x: 'minlength="8" autocomplete="new-password"' },
], async (d) => { await api('/api/lectores', 'POST', d); aviso('Lector registrado'); }, 'Registrar', 'La contraseña debe tener al menos 8 caracteres.');
async function nuevoUsuario() {
  const roles = await api('/roles');
  formulario('Crear usuario', [
    { n: 'id_usuario', l: 'Documento o código', req: 1 }, { n: 'nombre', l: 'Nombre', req: 1 }, { n: 'correo', l: 'Correo', t: 'email', req: 1 }, { n: 'telefono', l: 'Teléfono' },
    { n: 'contrasena', l: 'Contraseña', t: 'password', req: 1, x: 'minlength="8" autocomplete="new-password"' },
    { n: 'id_rol', l: 'Rol', req: 1, val: 'LECTOR', opts: roles.map((r) => [r.id_rol, r.nombre_rol]) },
  ], async (d) => { const r = await api('/usuarios', 'POST', d); aviso(r.mensaje); }, 'Crear usuario');
}

// ---------- vistas ----------
const tarjetas = (lista) => `<div class="tarjetas">${lista.map(([n, t, alerta]) => `<div class="tarjeta${alerta && n ? ' alerta' : ''}"><b>${n}</b><span>${esc(t)}</span></div>`).join('')}</div>`;
const reporte = (ruta, nombre) => async () => tabla(await api(ruta), { nombre });

async function vInicio() {
  const p = sesion.perfil;
  const saludo = `<p class="saludo">Hola, ${esc(sesion.usuario.nombre)}. ${new Date().toLocaleDateString('es-CO', { dateStyle: 'full' })}.</p>`;
  if (p === 'lector') {
    const m = await api('/mis-prestamos'), ab = m.filter((x) => !x.fecha_real);
    return saludo + tarjetas([[ab.length, 'Préstamos abiertos'], [ab.filter(enMora).length, 'En mora', 1], [m.length, 'Préstamos en total']]) + '<h3>Mis préstamos abiertos</h3>' + tabla(ab, { buscar: false });
  }
  if (p === 'bibliotecario') {
    const [pr, le, ca] = await Promise.all([api('/prestamos?abiertos=true'), api('/api/lectores'), api('/catalogo')]);
    return saludo + tarjetas([[pr.length, 'Préstamos abiertos'], [pr.filter(enMora).length, 'Abiertos en mora', 1], [le.length, 'Lectores'], [ca.length, 'Libros en catálogo']]) + '<h3>Préstamos abiertos en mora</h3>' + tabla(pr.filter(enMora), { buscar: false });
  }
  if (p === 'auditor') {
    const [pr, mo] = await Promise.all([api('/prestamos'), api('/api/reportes/usuarios-mora')]);
    return saludo + tarjetas([[pr.length, 'Préstamos registrados'], [pr.filter((x) => !x.fecha_real).length, 'Abiertos'], [mo.length, 'Usuarios en mora', 1]]);
  }
  const us = await api('/usuarios'), por = us.reduce((a, u) => ((a[u.id_rol] = (a[u.id_rol] || 0) + 1), a), {});
  return saludo + tarjetas([[us.length, 'Usuarios'], ...Object.entries(por).map(([r, n]) => [n, r])]);
}

const T = ['lector', 'bibliotecario', 'auditor', 'administrador'];
const vistas = {
  inicio: ['Inicio', '', T, vInicio],
  catalogo: ['Catálogo', 'Biblioteca', ['lector', 'bibliotecario', 'auditor'], async () => tabla(await api('/catalogo'), { nombre: 'catalogo' })],
  mis: ['Mis préstamos', 'Biblioteca', ['lector'], async () => tabla(await api('/mis-prestamos'), { nombre: 'mis-prestamos' })],
  prestamos: ['Préstamos', 'Circulación', ['bibliotecario', 'auditor'], async (soloAbiertos = false) => {
    const filas = await api('/prestamos' + (soloAbiertos ? '?abiertos=true' : '')), biblio = sesion.perfil === 'bibliotecario';
    return `<div class="barra"><label class="chk"><input type="checkbox" data-abiertos ${soloAbiertos ? 'checked' : ''} /> Solo abiertos</label><span class="espacio"></span>
      ${biblio ? '<button class="primario" data-accion="prestamo">Nuevo préstamo</button>' : ''}</div>` +
      tabla(filas, { nombre: 'prestamos', accion: biblio ? (f) => (f.fecha_real ? '' : `<button data-devolver="${esc(f.id_prestamo)}">Devolver</button>`) : null });
  }],
  lectores: ['Lectores', 'Circulación', ['bibliotecario'], async () => `<div class="barra"><span class="espacio"></span><button class="primario" data-accion="lector">Registrar lector</button></div>` + tabla(await api('/api/lectores'), { nombre: 'lectores' })],
  inventario: ['Inventario', 'Gestión', ['bibliotecario'], async () => `<div class="barra"><button class="primario" data-accion="libro">Nuevo libro</button><button data-accion="ejemplar">Agregar ejemplar</button><button data-accion="estado">Cambiar estado de ejemplar</button></div>` +
    tabla(await api('/catalogo'), { nombre: 'inventario', accion: (f) => (f.ISBN ? `<button data-accion="ejemplar" data-isbn="${esc(f.ISBN)}">+ Ejemplar</button>` : '') })],
  usuarios: ['Usuarios y roles', 'Administración', ['administrador'], async () => {
    const [us, roles] = await Promise.all([api('/usuarios'), api('/roles')]);
    const op = (a) => roles.map((r) => `<option value="${esc(r.id_rol)}"${r.id_rol === a ? ' selected' : ''}>${esc(r.nombre_rol)}</option>`).join('');
    return `<div class="barra"><span class="espacio"></span><button class="primario" data-accion="usuario">Crear usuario</button></div>` +
      tabla(us, { nombre: 'usuarios', accion: (u) => `<select data-rol="${esc(u.id_usuario)}" aria-label="Rol de ${esc(u.nombre)}">${op(u.id_rol)}</select>` });
  }],
  masprestados: ['Libros más prestados', 'Reportes', ['auditor'], reporte('/reportes/libros-mas-prestados', 'libros-mas-prestados')],
  morosos: ['Usuarios en mora', 'Reportes', ['auditor'], reporte('/api/reportes/usuarios-mora', 'usuarios-en-mora')],
  categorias: ['Ocupación por categoría', 'Reportes', ['auditor'], reporte('/api/reportes/ocupacion-categoria', 'ocupacion-categoria')],
  actividad: ['Actividad de bibliotecarios', 'Reportes', ['auditor'], reporte('/api/reportes/actividad-bibliotecarios', 'actividad-bibliotecarios')],
  auditoria: ['Auditoría de préstamos', 'Reportes', ['auditor'], reporte('/auditoria', 'auditoria')],
};
const acciones = {
  prestamo: nuevoPrestamo,
  lector: nuevoLector,
  libro: nuevoLibro,
  ejemplar: (b) => nuevoEjemplar(b?.dataset.isbn),
  estado: cambiarEstado,
  usuario: nuevoUsuario
};
async function mostrar(id, arg) {
  actual = id;
  Object.keys(tablas).forEach((k) => delete tablas[k]);
  document.querySelectorAll('#menu button').forEach((b) => b.classList.toggle('on', b.dataset.vista === id));
  document.body.classList.remove('menu-abierto');
  $('#titulo').textContent = vistas[id][0];
  $('#contenido').innerHTML = '<p class="vacio">Cargando…</p>';
  try {
    $('#contenido').innerHTML = await vistas[id][3](arg);
    Object.keys(tablas).forEach(pintar);
  } catch (e) { $('#contenido').innerHTML = ''; aviso(e.message, false); }
}

// ---------- sesión, menú y tema ----------
function arrancar() {
  $('#entrada').hidden = true; $('#app').hidden = false;
  const u = sesion.usuario;
  $('#avatar').textContent = (u.nombre || '?').trim()[0].toUpperCase();
  $('#uNombre').textContent = u.nombre; $('#uPerfil').textContent = nombrePerfil[sesion.perfil];
  const grupos = {};
  Object.entries(vistas).filter(([, v]) => v[2].includes(sesion.perfil)).forEach(([id, v]) => (grupos[v[1]] ||= []).push([id, v[0]]));
  $('#menu').innerHTML = Object.entries(grupos).map(([g, items]) => {
    const botones = items.map(([id, t]) => `<button data-vista="${id}">${esc(t)}</button>`).join('');
    return g ? `<details open><summary>${esc(g)}</summary>${botones}</details>` : botones;
  }).join('');
  mostrar('inicio');
}
function salir(mensaje) {
  sesion = null; sessionStorage.removeItem('sesion');
  $('#app').hidden = true; $('#entrada').hidden = false; $('#login').reset();
  if (mensaje) aviso(mensaje, false);
}
const poner = (t) => { document.documentElement.dataset.tema = t; localStorage.setItem('tema', t); };
poner(localStorage.getItem('tema') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro'));

$('#login').addEventListener('submit', async (e) => {
  e.preventDefault();
  try { sesion = await api('/login', 'POST', Object.fromEntries(new FormData(e.target))); sessionStorage.setItem('sesion', JSON.stringify(sesion)); arrancar(); }
  catch (err) { aviso(err.message, false); }
});
$('#salir').onclick = () => { api('/logout', 'POST').catch(() => {}); salir(); };
$('#tema').onclick = () => poner(document.documentElement.dataset.tema === 'oscuro' ? 'claro' : 'oscuro');
$('#burger').onclick = () => document.body.classList.toggle('menu-abierto');
$('#menu').onclick = (e) => e.target.dataset.vista && mostrar(e.target.dataset.vista);
document.addEventListener('click', (e) => { if (!e.target.closest('#usuarioMenu')) $('#usuarioMenu').open = false; });

// ---------- acciones dentro de las vistas ----------
$('#contenido').addEventListener('input', (e) => {
  if (!e.target.matches('[data-q]')) return;
  const id = e.target.closest('.tabla').id; tablas[id].q = e.target.value.toLowerCase(); pintar(id);
});
$('#contenido').addEventListener('click', async (e) => {
  const b = e.target.closest('button, th'); if (!b) return;
  const t = b.closest('.tabla');
  if (b.matches('th') && t) { const T = tablas[t.id], c = b.dataset.col; T.dir = T.orden === c ? -T.dir : 1; T.orden = c; return pintar(t.id); }
  if (b.dataset.csv !== undefined) return exportar(t.id);
  if (b.dataset.accion) return Promise.resolve(acciones[b.dataset.accion](b)).catch((err) => aviso(err.message, false));
  if (b.dataset.devolver) {
    if (!confirm(`¿Registrar la devolución del préstamo ${b.dataset.devolver}?`)) return;
    try { aviso((await api(`/prestamos/${encodeURIComponent(b.dataset.devolver)}/devolucion`, 'PATCH', {})).mensaje); } catch (err) { aviso(err.message, false); }
    mostrar('prestamos', $('[data-abiertos]')?.checked);
  }
});
$('#contenido').addEventListener('change', async (e) => {
  if (e.target.matches('[data-abiertos]')) return mostrar('prestamos', e.target.checked);
  const id = e.target.dataset.rol; if (!id) return;
  try { aviso((await api(`/usuarios/${encodeURIComponent(id)}/rol`, 'PATCH', { id_rol: e.target.value })).mensaje); } catch (err) { aviso(err.message, false); }
  mostrar('usuarios');
});

if (sesion) api('/me').then(arrancar).catch(() => {});
