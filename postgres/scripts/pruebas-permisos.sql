-- =====================================================================
-- postgres/scripts/pruebas-permisos.sql  ·  Hito 5 - Grupo 05
-- Batería idempotente de verificación de roles y permisos (SQLSTATE 42501)
-- Ejecución:
--   docker compose exec postgres psql -U curso -d curso -f /scripts/pruebas-permisos.sql
-- =====================================================================

SET search_path TO biblioteca, public;

-- Limpieza preventiva idempotente (ejecutada como dueño/superusuario)
DELETE FROM biblioteca.usuario WHERE "id_usuario" = 'usr_admin_test';

-- =====================================================================
-- 1. PERFIL: g05_lector
-- =====================================================================
SET ROLE g05_lector;
SET search_path TO biblioteca, public;

SELECT '--- [DEBE PASAR] g05_LECTOR: SELECT vista_catalogo ---' AS test_description;
SELECT COUNT(*) FROM biblioteca.vista_catalogo;

SELECT '--- [DEBE PASAR] g05_LECTOR: SELECT mis_prestamos ---' AS test_description;
SELECT * FROM biblioteca.mis_prestamos('1000000001');

SELECT '--- [DEBE FALLAR - 42501] g05_LECTOR: SELECT usuario.contrasena ---' AS test_description;
SELECT "contrasena" FROM biblioteca.usuario LIMIT 1;

SELECT '--- [DEBE FALLAR - 42501] g05_LECTOR: INSERT directo en prestamo ---' AS test_description;
INSERT INTO biblioteca.prestamo ("id_prestamo", "ISBN", "num_ejemplar", "id_usuario", "id_bibliotecario", "fecha_prestamo", "fecha_pactada")
VALUES ('P-TEST-LECTOR', '9780000000001', '1', '1000000001', 'BIBLIO-001', CURRENT_DATE, CURRENT_DATE + 7);

SELECT '--- [DEBE FALLAR - 42501] g05_LECTOR: UPDATE id_rol en usuario ---' AS test_description;
UPDATE biblioteca.usuario SET "id_rol" = 'ADMIN' WHERE "id_usuario" = '1000000001';

SELECT '--- [DEBE FALLAR - 42501] g05_LECTOR: CALL registrar_prestamo ---' AS test_description;
CALL biblioteca.registrar_prestamo('P-TEST-LECTOR', '9780000000001', '1', '1000000001', 'BIBLIO-001', CURRENT_DATE, CURRENT_DATE + 7);

RESET ROLE;

-- =====================================================================
-- 2. PERFIL: g05_bibliotecario
-- =====================================================================
SET ROLE g05_bibliotecario;
SET search_path TO biblioteca, public;

SELECT '--- [DEBE PASAR] g05_BIBLIOTECARIO: SELECT vista_catalogo y vista_reporte_usuarios_mora ---' AS test_description;
SELECT COUNT(*) FROM biblioteca.vista_catalogo;
SELECT COUNT(*) FROM biblioteca.vista_reporte_usuarios_mora;

SELECT '--- [DEBE PASAR] g05_BIBLIOTECARIO: SELECT usuario sin contrasena ---' AS test_description;
SELECT "id_usuario", "id_rol", "nombre", "correo" FROM biblioteca.usuario LIMIT 3;

SELECT '--- [DEBE FALLAR - 42501] g05_BIBLIOTECARIO: SELECT usuario.contrasena ---' AS test_description;
SELECT "contrasena" FROM biblioteca.usuario LIMIT 1;

SELECT '--- [DEBE FALLAR - 42501] g05_BIBLIOTECARIO: UPDATE contrasena en usuario ---' AS test_description;
UPDATE biblioteca.usuario SET "contrasena" = 'hack' WHERE "id_usuario" = '1000000001';

SELECT '--- [DEBE FALLAR - 42501] g05_BIBLIOTECARIO: INSERT directo en prestamo sin procedimiento ---' AS test_description;
INSERT INTO biblioteca.prestamo ("id_prestamo", "ISBN", "num_ejemplar", "id_usuario", "id_bibliotecario", "fecha_prestamo", "fecha_pactada")
VALUES ('P-TEST-BIBLIO', '9780000000001', '1', '1000000001', 'BIBLIO-001', CURRENT_DATE, CURRENT_DATE + 7);

RESET ROLE;

-- =====================================================================
-- 3. PERFIL: g05_administrador
-- =====================================================================
SET ROLE g05_administrador;
SET search_path TO biblioteca, public;

SELECT '--- [DEBE PASAR] g05_ADMINISTRADOR: SELECT biblioteca.rol ---' AS test_description;
SELECT "id_rol", "nombre_rol" FROM biblioteca.rol;

SELECT '--- [DEBE PASAR] g05_ADMINISTRADOR: INSERT usuario ---' AS test_description;
INSERT INTO biblioteca.usuario ("id_usuario", "id_rol", "nombre", "correo", "telefono", "contrasena")
VALUES ('usr_admin_test', 'BIBLIO', 'Test Admin', 'admin@test.com', '3000000001', 'hash_dummy');

SELECT '--- [DEBE FALLAR - 42501] g05_ADMINISTRADOR: SELECT vista_catalogo ---' AS test_description;
SELECT COUNT(*) FROM biblioteca.vista_catalogo;

SELECT '--- [DEBE FALLAR - 42501] g05_ADMINISTRADOR: SELECT usuario.contrasena ---' AS test_description;
SELECT "contrasena" FROM biblioteca.usuario LIMIT 1;

-- Limpieza del usuario de prueba como superusuario
RESET ROLE;
DELETE FROM biblioteca.usuario WHERE "id_usuario" = 'usr_admin_test';

-- =====================================================================
-- 4. PERFIL: g05_auditor
-- =====================================================================
SET ROLE g05_auditor;
SET search_path TO biblioteca, public;

SELECT '--- [DEBE PASAR] g05_AUDITOR: SELECT vistas de reporte y prestamo ---' AS test_description;
SELECT COUNT(*) FROM biblioteca.vista_reporte_libros_mas_prestados;
SELECT COUNT(*) FROM biblioteca.vista_reporte_usuarios_mora;
SELECT COUNT(*) FROM biblioteca.vista_reporte_ocupacion_categoria;
SELECT COUNT(*) FROM biblioteca.vista_reporte_actividad_bibliotecarios;
SELECT COUNT(*) FROM biblioteca.vista_prestamo;

SELECT '--- [DEBE FALLAR - 42501] g05_AUDITOR: SELECT usuario.contrasena ---' AS test_description;
SELECT "contrasena" FROM biblioteca.usuario LIMIT 1;

SELECT '--- [DEBE FALLAR - 42501] g05_AUDITOR: INSERT directo en prestamo ---' AS test_description;
INSERT INTO biblioteca.prestamo ("id_prestamo", "ISBN", "num_ejemplar", "id_usuario", "id_bibliotecario", "fecha_prestamo", "fecha_pactada")
VALUES ('P-TEST-AUD', '9780000000001', '1', '1000000001', 'BIBLIO-001', CURRENT_DATE, CURRENT_DATE + 7);

RESET ROLE;

-- =====================================================================
-- 5. PERFIL: g05_autenticador
-- =====================================================================
SET ROLE g05_autenticador;
SET search_path TO biblioteca, public;

SELECT '--- [DEBE PASAR] g05_AUTENTICADOR: SELECT usuario_para_login ---' AS test_description;
SELECT "id_usuario", "id_rol", "nombre", "correo"
FROM biblioteca.usuario_para_login('biblioteca@gmail.com');

SELECT '--- [DEBE FALLAR - 42501] g05_AUTENTICADOR: SELECT usuario directo ---' AS test_description;
SELECT * FROM biblioteca.usuario LIMIT 1;

SELECT '--- [DEBE FALLAR - 42501] g05_AUTENTICADOR: INSERT directo en prestamo ---' AS test_description;
INSERT INTO biblioteca.prestamo ("id_prestamo", "ISBN", "num_ejemplar", "id_usuario", "id_bibliotecario", "fecha_prestamo", "fecha_pactada")
VALUES ('P-TEST-AUTH', '9780000000001', '1', '1000000001', 'BIBLIO-001', CURRENT_DATE, CURRENT_DATE + 7);

RESET ROLE;

-- =====================================================================
-- GUÍA DE LECTURA DEL RESULTADO
-- =====================================================================
SELECT E'=====================================================================\n' ||
       E'GUÍA DE VERIFICACIÓN:\n' ||
       E'1. Todo bloque [DEBE PASAR] debe devolver filas o confirmación (INSERT 0 1).\n' ||
       E'2. Todo bloque [DEBE FALLAR - 42501] debe lanzar ERROR: permission denied.\n' ||
       E'3. Ningún bloque debe mostrar errores de sintaxis (42601) ni de columna/tabla inexistente.\n' ||
       E'=====================================================================' AS guia_verificacion;