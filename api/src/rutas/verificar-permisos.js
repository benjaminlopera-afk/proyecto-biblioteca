/**
 * Script de verificación de permisos en PostgreSQL (Hito 5 / Sustentación)
 * Ejecución desde la raíz del proyecto:
 *   docker compose exec node node src/rutas/verificar-permisos.js
 *
 * Usa directamente los 5 pools definidos en src/db.js para demostrar que
 * ninguno es superusuario y que PostgreSQL bloquea accesos indebidos (42501).
 */
import { pools } from '../db.js';

const BATERIA = [
  {
    perfil: 'lector',
    pool: pools.lector,
    pruebas: [
      {
        desc: 'Leer catálogo público (vista_catalogo)',
        debePasar: true,
        sql: 'SELECT COUNT(*) AS total FROM biblioteca.vista_catalogo;'
      },
      {
        desc: 'Ejecutar función mis_prestamos',
        debePasar: true,
        sql: `SELECT * FROM biblioteca.mis_prestamos('1000000001');`
      },
      {
        desc: 'Leer tabla usuario directamente (prohibido)',
        debePasar: false,
        sql: 'SELECT * FROM biblioteca.usuario LIMIT 1;'
      },
      {
        desc: 'Insertar un libro en catálogo (prohibido)',
        debePasar: false,
        sql: `INSERT INTO biblioteca.libro ("ISBN", "titulo", "id_categoria")
              VALUES ('9999999999999', 'Intento Ilegal', 'CAT-01');`
      },
      {
        desc: 'Borrar préstamos (prohibido)',
        debePasar: false,
        sql: 'DELETE FROM biblioteca.prestamo;'
      }
    ]
  },
  {
    perfil: 'bibliotecario',
    pool: pools.bibliotecario,
    pruebas: [
      {
        desc: 'Consultar ejemplares',
        debePasar: true,
        sql: 'SELECT COUNT(*) AS total FROM biblioteca.ejemplar;'
      },
      {
        desc: 'Consultar usuarios sin la columna contrasena',
        debePasar: true,
        sql: 'SELECT "id_usuario", "nombre", "correo" FROM biblioteca.usuario LIMIT 5;'
      },
      {
        desc: 'Leer columna contrasena de usuario (prohibido por permiso de columna)',
        debePasar: false,
        sql: 'SELECT "contrasena" FROM biblioteca.usuario LIMIT 1;'
      },
      {
        desc: 'Eliminar un libro del catálogo (prohibido)',
        debePasar: false,
        sql: 'DELETE FROM biblioteca.libro;'
      },
      {
        desc: 'Insertar préstamo directamente sin procedimiento (prohibido)',
        debePasar: false,
        sql: `INSERT INTO biblioteca.prestamo ("id_prestamo", "ISBN", "num_ejemplar", "id_usuario", "id_bibliotecario", "fecha_prestamo", "fecha_pactada")
              VALUES ('P-ILEGAL', '9780000000001', '1', '1000000001', 'BIBLIO-001', CURRENT_DATE, CURRENT_DATE + 7);`
      }
    ]
  },
  {
    perfil: 'administrador',
    pool: pools.administrador,
    pruebas: [
      {
        desc: 'Consultar usuarios sin contrasena',
        debePasar: true,
        sql: 'SELECT "id_usuario", "id_rol", "nombre" FROM biblioteca.usuario LIMIT 5;'
      },
      {
        desc: 'Leer columna contrasena (prohibido)',
        debePasar: false,
        sql: 'SELECT "contrasena" FROM biblioteca.usuario LIMIT 1;'
      },
      {
        desc: 'Insertar préstamos directamente (prohibido)',
        debePasar: false,
        sql: `INSERT INTO biblioteca.prestamo ("id_prestamo", "ISBN", "num_ejemplar", "id_usuario", "id_bibliotecario", "fecha_prestamo", "fecha_pactada")
              VALUES ('P-ILEGAL', '9780000000001', '1', '1000000001', 'BIBLIO-001', CURRENT_DATE, CURRENT_DATE + 7);`
      }
    ]
  },
  {
    perfil: 'auditor',
    pool: pools.auditor,
    pruebas: [
      {
        desc: 'Consultar vista vista_reporte_usuarios_mora',
        debePasar: true,
        sql: 'SELECT COUNT(*) AS total FROM biblioteca.vista_reporte_usuarios_mora;'
      },
      {
        desc: 'Consultar vista vista_reporte_ocupacion_categoria',
        debePasar: true,
        sql: 'SELECT COUNT(*) AS total FROM biblioteca.vista_reporte_ocupacion_categoria;'
      },
      {
        desc: 'Consultar vista vista_reporte_actividad_bibliotecarios',
        debePasar: true,
        sql: 'SELECT COUNT(*) AS total FROM biblioteca.vista_reporte_actividad_bibliotecarios;'
      },
      {
        desc: 'Leer tabla base prestamo directamente (prohibido)',
        debePasar: false,
        sql: 'SELECT * FROM biblioteca.prestamo LIMIT 1;'
      },
      {
        desc: 'Leer tabla base usuario directamente (prohibido)',
        debePasar: false,
        sql: 'SELECT * FROM biblioteca.usuario LIMIT 1;'
      }
    ]
  },
  {
    perfil: 'autenticador',
    pool: pools.autenticador,
    pruebas: [
      {
        desc: 'Invocar función SECURITY DEFINER usuario_para_login',
        debePasar: true,
        sql: `SELECT * FROM biblioteca.usuario_para_login('biblioteca@gmail.com');`
      },
      {
        desc: 'Leer tabla usuario directamente (prohibido)',
        debePasar: false,
        sql: 'SELECT * FROM biblioteca.usuario LIMIT 1;'
      },
      {
        desc: 'Leer tabla prestamo directamente (prohibido)',
        debePasar: false,
        sql: 'SELECT * FROM biblioteca.prestamo LIMIT 1;'
      }
    ]
  }
];

async function verificar() {
  let exitosas = 0;
  let fallidas = 0;

  console.log('==============================================================');
  console.log(' VERIFICACIÓN DE ROLES Y PERMISOS EN POSTGRESQL (SQLSTATE 42501)');
  console.log('==============================================================\n');

  for (const item of BATERIA) {
    try {
      const sup = await item.pool.query(
        'SELECT current_user AS rol, rolsuper FROM pg_roles WHERE rolname = current_user'
      );
      const { rol, rolsuper } = sup.rows[0];
      const esSuper = rolsuper ? 'SÍ (¡ALERTA!)' : 'no';
      console.log(`▶ Perfil: ${item.perfil} → Rol: ${rol} (superusuario: ${esSuper})`);

      if (rolsuper) {
        fallidas++;
      }

      for (const prueba of item.pruebas) {
        try {
          const res = await item.pool.query(prueba.sql);
          if (prueba.debePasar) {
            console.log(`  ✔ [PERMITIDO] ${prueba.desc} (${res.rowCount} fila(s))`);
            exitosas++;
          } else {
            console.log(`  ✘ [FALLO DE SEGURIDAD] ${prueba.desc} -> ¡Debió bloquearse con 42501 pero pasó!`);
            fallidas++;
          }
        } catch (err) {
          if (!prueba.debePasar && err.code === '42501') {
            console.log(`  ✔ [BLOQUEADO 42501] ${prueba.desc} -> ${err.message}`);
            exitosas++;
          } else if (!prueba.debePasar) {
            console.log(`  ⚠ [BLOQUEADO ${err.code}] ${prueba.desc} -> ${err.message}`);
            fallidas++;
          } else {
            console.log(`  ✘ [ERROR INESPERADO ${err.code}] ${prueba.desc} -> ${err.message}`);
            fallidas++;
          }
        }
      }
      console.log('');
    } catch (connErr) {
      console.error(`✘ Error en pool ${item.perfil}: ${connErr.message}\n`);
      fallidas++;
    }
  }

  for (const p of Object.values(pools)) {
    await p.end().catch(() => {});
  }

  console.log('--------------------------------------------------------------');
  console.log(`Resumen: ${exitosas} pruebas correctas, ${fallidas} fallidas.`);
  console.log('--------------------------------------------------------------');

  if (fallidas > 0) {
    process.exit(1);
  }
}

verificar();