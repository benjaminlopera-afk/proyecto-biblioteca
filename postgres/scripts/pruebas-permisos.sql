-- =====================================================================
-- postgres/scripts/pruebas-permisos.sql · S25 / Hito 5 - Grupo 05
-- Batería de pruebas de permisos usando SET ROLE para verificar los 5 roles
-- g05_lector, g05_bibliotecario, g05_administrador, g05_auditor, g05_autenticador
-- =====================================================================

-- -----------------------------------------------------------------------------
-- PRUEBAS PARA g05_LECTOR
-- -----------------------------------------------------------------------------
SET ROLE g05_lector;

--  Debería PASAR: Leer vista catálogo  ok
SELECT '--- g05_LECTOR: SELECT vista_catalogo ---' AS test_description;
SELECT count(*) FROM biblioteca.vista_catalogo;


--  Debería FALLAR: Leer columna contraseña de usuario ok
SELECT '--- g05_LECTOR: SELECT usuario.contrasena (DEBE FALLAR) ---' AS test_description;
SELECT "contrasena" FROM biblioteca.usuario LIMIT 1;

--  Debería FALLAR: Insertar directo en tabla prestamo revisar
SELECT '--- g05_LECTOR: INSERT directo en prestamo (DEBE FALLAR) ---' AS test_description;
INSERT INTO biblioteca.prestamo (id_prestamo, "ISBN", "num_ejemplar", "fecha_prestamo", "fecha_pactada", "fecha_real", id_usuario, id_bibliotecario)
VALUES ('test_lector_1', '978-3-16-148410-0', '1', CURRENT_DATE, CURRENT_DATE + 14, NULL, 'usr_test', 1);

--  Debería FALLAR: Actualizar id_rol en usuario ok
SELECT '--- g05_LECTOR: UPDATE id_rol en usuario (DEBE FALLAR) ---' AS test_description;
UPDATE biblioteca.usuario SET id_rol = 99 WHERE "id_usuario" = 'usr_test';

-- Probar procedimientos del bibliotecario (deberían fallar para lector) revisar
SELECT '--- g05_LECTOR: CALL registrar_prestamo (DEBE FALLAR) ---' AS test_description;
CALL biblioteca.registrar_prestamo('PRES-P999', '9780000000001', '1', '1000000002', 'BIBLIO-001', CURRENT_DATE, CURRENT_DATE + 14);

-- -----------------------------------------------------------------------------
-- PRUEBAS PARA g05_BIBLIOTECARIO
-- -----------------------------------------------------------------------------
SET ROLE g05_bibliotecario;

--  Debería PASAR: Llamar a registrar_prestamo rev
SELECT '--- g05_BIBLIOTECARIO: CALL registrar_prestamo ---' AS test_description;
CALL biblioteca.registrar_prestamo('PRES-P998', '9780000000002', '2', '1000000003', 'BIBLIO-001', CURRENT_DATE, CURRENT_DATE + 14);

--  Debería PASAR: Llamar a registrar_devolución
SELECT '--- g05_BIBLIOTECARIO: CALL registrar_devolución ---' AS test_description;
CALL biblioteca.registrar_devolucion('prestamo_test_1', CURRENT_DATE);

--  Debería PASAR: SELECT sobre vistas de reporte
SELECT '--- g05_BIBLIOTECARIO: SELECT vista_reporte_usuarios_mora ---' AS test_description;
SELECT count(*) FROM biblioteca.vista_reporte_usuarios_mora;

--  Debería FALLAR: Actualizar contraseña de usuario (solo columnas permitidas)
SELECT '--- g05_BIBLIOTECARIO: UPDATE contraseña en usuario (DEBE FALLAR) ---' AS test_description;
UPDATE biblioteca.usuario SET "contrasena" = 'nuevo_hash' WHERE "id_usuario" = 'usr_biblio_test';

-- -----------------------------------------------------------------------------
-- PRUEBAS PARA g05_ADMINISTRADOR
-- -----------------------------------------------------------------------------
SET ROLE g05_administrador;

--  Debería PASAR: SELECT sobre rol ok
SELECT '--- g05_ADMINISTRADOR: SELECT biblioteca.rol ---' AS test_description;
SELECT * FROM biblioteca.rol LIMIT 5;

--  Debería PASAR: INSERT usuario (con contraseña) ok
SELECT '--- g05_ADMINISTRADOR: INSERT usuario ---' AS test_description;
INSERT INTO biblioteca.usuario ("id_usuario", "id_rol", "nombre", "correo", "telefono", "contrasena") 
VALUES ('usr_admin_test', "BIBLIO", 'Test Admin', 'admin@test.com', '3001234567', 'hash_test_123');
-- Limpiando: 
DELETE FROM biblioteca.usuario WHERE "id_usuario" = 'usr_admin_test';

-- Probar función de catálogo revisar
SELECT '--- g05_ADMINISTRADOR: SELECT vista_catalogo ---' AS test_description;
SELECT count(*) FROM biblioteca.vista_catalogo;

-- -----------------------------------------------------------------------------
-- PRUEBAS PARA g05_AUDITOR
-- -----------------------------------------------------------------------------
SET ROLE g05_auditor;

--  Debería PASAR: Leer vistas de reporte (diseñadas para auditor) ok
SELECT '--- g05_AUDITOR: SELECT vista_reporte_libros_mas_prestados ---' AS test_description;
SELECT count(*) FROM biblioteca.vista_reporte_libros_mas_prestados;

SELECT '--- g05_AUDITOR: SELECT vista_reporte_ocupacion_categoria ---' AS test_description;
SELECT * FROM biblioteca.vista_reporte_ocupacion_categoria;

--  Debería PASAR: Leer vista_prestamo y vista_catalogo ok
SELECT '--- g05_AUDITOR: SELECT vista_prestamo ---' AS test_description;
SELECT count(*) FROM biblioteca.vista_prestamo;

--  Debería FALLAR: Leer contraseña directa de usuario ok
SELECT '--- g05_AUDITOR: SELECT usuario.contrasena (DEBE FALLAR) ---' AS test_description;
SELECT "contrasena" FROM biblioteca.usuario LIMIT 1;
-- Resultado esperado: ERROR: permission denied for table usuario

--  Debería FALLAR: INSERT directo en prestamo ok
SELECT '--- g05_AUDITOR: INSERT directo en prestamo (DEBE FALLAR) ---' AS test_description;
INSERT INTO biblioteca.prestamo (id_prestamo, "ISBN", "num_ejemplar", "fecha_prestamo", "fecha_pactada", "fecha_real", id_usuario, id_bibliotecario)
VALUES ('test_audit_1', '978-3-16-148410-0', '1', CURRENT_DATE, CURRENT_DATE + 14, NULL, 'usr_test', 1);
-- Resultado esperado: ERROR: permission denied for table prestamo

-- -----------------------------------------------------------------------------
-- PRUEBAS PARA g05_AUTENTICADOR
-- -----------------------------------------------------------------------------
SET ROLE g05_autenticador;

--  Debería FALLAR: Leer contraseña directa de usuario ok
SELECT '--- g05_AUTENTICADOR: SELECT usuario.contrasena (DEBE FALLAR) ---' AS test_description;
SELECT "contrasena" FROM biblioteca.usuario WHERE "id_usuario" = 'usr_test';
-- Resultado esperado: ERROR: permission denied for table usuario

--  Debería FALLAR: INSERT directo en prestamo
SELECT '--- g05_AUTENTICADOR: INSERT directo en prestamo (DEBE FALLAR) ---' AS test_description;
INSERT INTO biblioteca.prestamo (id_prestamo, "ISBN", "num_ejemplar", "fecha_prestamo", "fecha_pactada", "fecha_real", id_usuario, id_bibliotecario)
VALUES ('test_auth_1', '978-3-16-148410-0', '1', CURRENT_DATE, CURRENT_DATE + 14, NULL, 'usr_test', 1);
-- Resultado esperado: ERROR: permission denied for table prestamo

RESET ROLE;

-- -----------------------------------------------------------------------------
-- RESUMEN DE RESULTADOS ESPERADOS
-- -----------------------------------------------------------------------------
SELECT '
=====================================================================
INSTRUCCIONES PARA VERIFICAR ESTE SCRIPT:
1. Correr con: docker compose exec postgres psql -U curso -d curso -f /scripts/pruebas-permisos.sql
2. Cada bloque SET ROLE g05_... prueba un rol específico
3. Las pruebas marcadas "DEBE PASAR" deben ejecutarse sin errores
4. Las pruebas marcadas "DEBE FALLAR" deben terminar con ERROR: permission denied
5. Probar CALL registrar_prestamo y CALL registrar_devolución solo bajo g05_bibliotecario
6. Verificar que el lector NO puede leer usuario.contrasena
7. Verificar que el lector NO puede INSERT directo en prestamo
8. Verificar que el auditor NO puede leer usuario.contrasena
=====================================================================
' AS resultado_esperado;