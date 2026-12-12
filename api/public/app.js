// Interfaz del Proyecto Biblioteca. Solo habla con la API (fetch); no tiene credenciales de la base.
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nombrePerfil = { lector: 'Lector', bibliotecario: 'Bibliotecario', administrador: 'Administrador', auditor: 'Auditor' };
let sesion = JSON.parse(sessionStorage.getItem('sesion') || 'null');

// ---------- comunicación con la API ----------
async function api(ruta, metodo = 'GET', cuerpo) {
  const respuesta = await fetch(ruta, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...(sesion && { Authorization: `Bearer ${sesion.token}` }) },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  });
  if (respuesta.status === 401 && sesion && ruta !== '/login') {
    salir('La sesión expiró. Inicia sesión de nuevo.');
    throw new Error('La sesión expiró');
  }
  const datos = respuesta.status === 204 ? null : await respuesta.json().catch(() => null);
  if (!respuesta.ok) throw new Error(datos?.error ?? `Error ${respuesta.status}`);
  return datos;
}

function aviso(texto, ok = true) {
  const caja = $('#aviso');
  caja.textContent = texto;
  caja.className = ok ? 'ok' : 'err';
  caja.hidden = false;
  clearTimeout(aviso.t);
  aviso.t = setTimeout(() => (caja.hidden = true), 7000);
}

// ---------- tablas ----------
function formato(valor, columna) {
  if (valor === null || valor === undefined) return '—';
  if (typeof valor === 'boolean') return valor ? 'Sí' : 'No';
  if (typeof valor === 'string' && /^\d{4}-\d\d-\d\dT/.test(valor)) {
    return columna === 'fecha_hora' ? valor.slice(0, 16).replace('T', ' ') : valor.slice(0, 10);
  }
  return valor;
}

function tabla(filas, accion) {
  if (!filas.length) return '<p class="vacio">No hay resultados para mostrar.</p>';
  const columnas = Object.keys(filas[0]);
  const celda = (f, c) => `<td${f[c] === 'Con mora' ? ' class="mora"' : ''}>${esc(formato(f[c], c))}</td>`;
  return `<div class="scroll"><table>
    <thead><tr>${columnas.map((c) => `<th>${esc(c.replace(/_/g, ' '))}</th>`).join('')}${accion ? '<th></th>' : ''}</tr></thead>
    <tbody>${filas.map((f) => `<tr>${columnas.map((c) => celda(f, c)).join('')}${accion ? `<td>${accion(f)}</td>` : ''}</tr>`).join('')}</tbody>
  </table></div>`;
}

// ---------- vistas: [título, perfiles permitidos, función que devuelve el HTML] ----------
const vistas = {
  catalogo: ['Catálogo', ['lector', 'bibliotecario', 'auditor'], async (q = '') => {
    const filas = await api('/catalogo' + (q ? `?q=${encodeURIComponent(q)}` : ''));
    return `<form data-f="buscar" class="barra">
      <input name="q" value="${esc(q)}" placeholder="Título, autor, categoría o ISBN" aria-label="Buscar en el catálogo" />
      <button class="primario">Buscar</button></form>${tabla(filas)}`;
  }],

  mis: ['Mis préstamos', ['lector'], async () => tabla(await api('/mis-prestamos'))],

  prestamos: ['Préstamos', ['bibliotecario', 'auditor'], async (soloAbiertos = false) => {
    const filas = await api('/prestamos' + (soloAbiertos ? '?abiertos=true' : ''));
    const devolver = sesion.perfil === 'bibliotecario'
      ? (f) => (f.fecha_real ? '' : `<button data-devolver="${esc(f.id_prestamo)}">Registrar devolución</button>`)
      : null;
    return `<label class="chk"><input type="checkbox" data-abiertos ${soloAbiertos ? 'checked' : ''} /> Mostrar solo préstamos abiertos</label>${tabla(filas, devolver)}`;
  }],

  nuevo: ['Registrar préstamo', ['bibliotecario'], async () => {
    const pactada = new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10);
    return `<form data-f="nuevo" class="form">
      <label>ISBN del libro <input name="ISBN" required pattern="[0-9]{13}" maxlength="13" inputmode="numeric" /></label>
      <label>Número de ejemplar <input name="num_ejemplar" required /></label>
      <label>Documento del lector <input name="id_usuario" required /></label>
      <label>Fecha pactada de devolución <input name="fecha_pactada" type="date" value="${pactada}" required /></label>
      <button class="primario">Registrar préstamo</button></form>
      <p class="vacio">El préstamo queda a nombre de ${esc(sesion.usuario.nombre)} y con fecha de hoy. El código del préstamo se genera solo.</p>`;
  }],

  usuarios: ['Usuarios', ['administrador'], async () => {
    const [lista, roles] = await Promise.all([api('/usuarios'), api('/roles')]);
    const opciones = (actual) => roles.map((r) => `<option value="${esc(r.id_rol)}"${r.id_rol === actual ? ' selected' : ''}>${esc(r.nombre_rol)}</option>`).join('');
    return `${tabla(lista, (u) => `<select data-rol="${esc(u.id_usuario)}" aria-label="Rol de ${esc(u.nombre)}">${opciones(u.id_rol)}</select>`)}
      <h3>Crear usuario</h3>
      <form data-f="usuario" class="form">
        <label>Documento o código <input name="id_usuario" required /></label>
        <label>Nombre <input name="nombre" required /></label>
        <label>Correo <input name="correo" type="email" required /></label>
        <label>Teléfono <input name="telefono" /></label>
        <label>Contraseña (mínimo 8 caracteres) <input name="contrasena" type="password" minlength="8" required autocomplete="new-password" /></label>
        <label>Rol <select name="id_rol" required>${opciones('LECTOR')}</select></label>
        <button class="primario">Crear usuario</button></form>`;
  }],

  auditoria: ['Auditoría de préstamos', ['auditor'], async () => tabla(await api('/auditoria'))],
  reporte: ['Libros más prestados', ['auditor'], async () => tabla(await api('/reportes/libros-mas-prestados'))],
};

async function mostrar(id, argumento) {
  const [titulo, , dibujar] = vistas[id];
  document.querySelectorAll('#menu button').forEach((b) => b.classList.toggle('on', b.dataset.vista === id));
  $('#titulo').textContent = titulo;
  $('#contenido').innerHTML = '<p class="vacio">Cargando…</p>';
  try {
    $('#contenido').innerHTML = await dibujar(argumento);
  } catch (error) {
    $('#contenido').innerHTML = '';
    aviso(error.message, false);
  }
}

// ---------- sesión ----------
function arrancar() {
  $('#entrada').hidden = true;
  $('#app').hidden = false;
  $('#quien').textContent = `${sesion.usuario.nombre} · ${nombrePerfil[sesion.perfil]}`;
  const permitidas = Object.entries(vistas).filter(([, v]) => v[1].includes(sesion.perfil));
  $('#menu').innerHTML = permitidas.map(([id, v]) => `<button data-vista="${id}">${esc(v[0])}</button>`).join('');
  mostrar(permitidas[0][0]);
}

function salir(mensaje) {
  sesion = null;
  sessionStorage.removeItem('sesion');
  $('#app').hidden = true;
  $('#entrada').hidden = false;
  $('#login').reset();
  if (mensaje) aviso(mensaje, false);
}

$('#login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const datos = Object.fromEntries(new FormData(e.target));
  try {
    sesion = await api('/login', 'POST', datos);
    sessionStorage.setItem('sesion', JSON.stringify(sesion));
    arrancar();
  } catch (error) {
    aviso(error.message, false);
  }
});

$('#salir').addEventListener('click', () => {
  api('/logout', 'POST').catch(() => {});
  salir();
});

// ---------- acciones dentro de las vistas ----------
$('#menu').addEventListener('click', (e) => e.target.dataset.vista && mostrar(e.target.dataset.vista));

$('#contenido').addEventListener('submit', async (e) => {
  e.preventDefault();
  const datos = Object.fromEntries(new FormData(e.target));
  try {
    switch (e.target.dataset.f) {
      case 'buscar':
        return mostrar('catalogo', datos.q.trim());
      case 'nuevo': {
        const id_prestamo = 'PRES-' + new Date().toISOString().replace(/\D/g, '').slice(0, 14);
        const r = await api('/prestamos', 'POST', { ...datos, id_prestamo });
        aviso(r.mensaje);
        return e.target.reset();
      }
      case 'usuario': {
        const r = await api('/usuarios', 'POST', datos);
        aviso(r.mensaje);
        return mostrar('usuarios');
      }
    }
  } catch (error) {
    aviso(error.message, false);
  }
});

$('#contenido').addEventListener('click', async (e) => {
  const id = e.target.dataset.devolver;
  if (!id) return;
  try {
    const r = await api(`/prestamos/${encodeURIComponent(id)}/devolucion`, 'PATCH', {});
    aviso(r.mensaje);
  } catch (error) {
    aviso(error.message, false);
  }
  mostrar('prestamos', $('[data-abiertos]')?.checked);
});

$('#contenido').addEventListener('change', async (e) => {
  if (e.target.matches('[data-abiertos]')) return mostrar('prestamos', e.target.checked);
  const id = e.target.dataset.rol;
  if (!id) return;
  try {
    const r = await api(`/usuarios/${encodeURIComponent(id)}/rol`, 'PATCH', { id_rol: e.target.value });
    aviso(r.mensaje);
  } catch (error) {
    aviso(error.message, false);
  }
  mostrar('usuarios');
});

// Al recargar la página se retoma la sesión, si el servidor todavía la recuerda.
if (sesion) api('/me').then(arrancar).catch(() => {});
