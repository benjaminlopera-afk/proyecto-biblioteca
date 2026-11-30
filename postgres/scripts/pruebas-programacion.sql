-- =====================================================================
-- postgres/scripts/pruebas-programacion.sql - Hito 4 - Proyecto Biblioteca
--  Muestra las pruebas de procedimientos/préstamos y los casos de triggers
-- =====================================================================


SET search_path TO biblioteca, public;

-- ---------------------------------------------------------------------
-- BLOQUE 1: Pruebas de registrar_prestamo y registrar_devolucion
-- Verifica el flujo completo de creación y cierre de préstamos mediante
-- procedimientos almacenados, incluyendo casos exitosos y errores esperados:
--   - 1.1: Registra un préstamo válido y comprueba que queda abierto (fecha_real NULL).
--   - 1.2: Falla porque el ejemplar ('9780000000001', '2') ya tiene un préstamo abierto.
--   - 1.3: Falla porque el usuario '1000000002' tiene mora pendiente.
--   - 1.4 a 1.6: Consulta antes de devolver, registra la devolución y verifica fecha_real.
--   - 1.7: Falla al intentar devolver nuevamente un préstamo que ya fue cerrado.
-- ---------------------------------------------------------------------

-- 1.1. Registro válido de préstamo
CALL registrar_prestamo('P-TEST-01', '9780000000001', '3', '1000000006', 'BIBLIO-001', CURRENT_DATE, CURRENT_DATE + 7);

SELECT "id_prestamo", "id_usuario", "ISBN", "num_ejemplar", "fecha_prestamo", "fecha_pactada", "fecha_real"
FROM   prestamo
WHERE  "id_prestamo" = 'P-TEST-01';

-- 1.2. Error por ejemplar ya prestado (abierto)
CALL registrar_prestamo('P-TEST-02', '9780000000001', '2', '1000000007', 'BIBLIO-001', CURRENT_DATE, CURRENT_DATE + 7);

-- 1.3. Error por usuario en mora
CALL registrar_prestamo('P-TEST-03', '9780000000001', '4', '1000000002', 'BIBLIO-001', CURRENT_DATE, CURRENT_DATE + 7);

-- 1.4. Consulta antes de devolución
SELECT "id_prestamo", "fecha_pactada", "fecha_real"
FROM   prestamo
WHERE  "id_prestamo" = 'P-TEST-01';

-- 1.5. Devolución válida
CALL registrar_devolucion('P-TEST-01');

-- 1.6. Consulta después de devolución
SELECT "id_prestamo", "fecha_pactada", "fecha_real"
FROM   prestamo
WHERE  "id_prestamo" = 'P-TEST-01';

-- 1.7. Error por intentar devolver un préstamo ya cerrado
CALL registrar_devolucion('P-TEST-01');


-- ---------------------------------------------------------------------
-- BLOQUE 2: trg_validar_prestamo_negocio (cuando FALLA y cuando NO FALLA)
-- Evalúa el trigger BEFORE INSERT que impide registrar préstamos si el
-- usuario está en mora o alcanzó el máximo de préstamos abiertos:
--   - 2a (FALLA): '1000000002' tiene mora -> debe lanzar ERROR de trigger.
--   - 2b (NO FALLA): '1000000006' no tiene mora ni tope -> debe devolver INSERT 0 1.
-- ---------------------------------------------------------------------

-- 2a. Cuando FALLA (usuario en mora)
BEGIN;
INSERT INTO biblioteca.prestamo (
    "id_prestamo", "ISBN", "num_ejemplar", "id_usuario",
    "id_bibliotecario", "fecha_prestamo", "fecha_pactada", "fecha_real"
) VALUES (
    'P-NEG-FALLA', '9780000000001', '3', '1000000002',
    'BIBLIO-001', CURRENT_DATE, CURRENT_DATE + 7, NULL
);
ROLLBACK;

-- 2b. Cuando NO FALLA (usuario habilitado)
BEGIN;
INSERT INTO biblioteca.prestamo (
    "id_prestamo", "ISBN", "num_ejemplar", "id_usuario",
    "id_bibliotecario", "fecha_prestamo", "fecha_pactada", "fecha_real"
) VALUES (
    'P-NEG-PASA', '9780000000001', '3', '1000000006',
    'BIBLIO-001', CURRENT_DATE, CURRENT_DATE + 7, NULL
);
ROLLBACK;


-- ---------------------------------------------------------------------
-- BLOQUE 3: trg_validar_condicion_y_rol_prestamo (cuando FALLA y cuando NO FALLA)
-- Evalúa el trigger BEFORE INSERT que valida la condición del ejemplar y el
-- rol de quien figura como id_bibliotecario:
--   - 3a (FALLA): id_bibliotecario '1000000006' tiene rol LECTOR -> debe rechazar.
--   - 3b (NO FALLA): id_bibliotecario 'BIBLIO-001' tiene rol BIBLIO y el
--     ejemplar es válido -> debe devolver INSERT 0 1.
-- ---------------------------------------------------------------------

-- 3a. Cuando FALLA (rol no autorizado en id_bibliotecario)
BEGIN;
INSERT INTO biblioteca.prestamo (
    "id_prestamo", "ISBN", "num_ejemplar", "id_usuario",
    "id_bibliotecario", "fecha_prestamo", "fecha_pactada", "fecha_real"
) VALUES (
    'P-ROL-FALLA', '9780000000001', '3', '1000000006',
    '1000000006', CURRENT_DATE, CURRENT_DATE + 7, NULL
);
ROLLBACK;

-- 3b. Cuando NO FALLA (rol BIBLIO autorizado y ejemplar válido)
BEGIN;
INSERT INTO biblioteca.prestamo (
    "id_prestamo", "ISBN", "num_ejemplar", "id_usuario",
    "id_bibliotecario", "fecha_prestamo", "fecha_pactada", "fecha_real"
) VALUES (
    'P-ROL-PASA', '9780000000001', '3', '1000000006',
    'BIBLIO-001', CURRENT_DATE, CURRENT_DATE + 7, NULL
);
ROLLBACK;


-- ---------------------------------------------------------------------
-- BLOQUE 4: Auditoría antes y después (trg_auditar_cambios_prestamo)
-- Verifica el trigger AFTER INSERT OR UPDATE OR DELETE sobre prestamo
-- registrando la trazabilidad en biblioteca.auditoria_prestamo:
--   - 4a: Consulta antes de la operación.
--   - 4b: Operación válida (INSERT + UPDATE de fecha_pactada).
--   - 4c: Consulta después para verificar INSERT (fecha_nueva) y UPDATE
--         (fecha_antigua -> fecha_nueva), revirtiendo luego con ROLLBACK.
-- ---------------------------------------------------------------------
BEGIN;

-- 4a. Antes
SELECT id_auditoria, accion, id_prestamo, isbn, num_ejemplar, id_usuario,
       fecha_antigua, fecha_nueva, fecha_hora
FROM   biblioteca.auditoria_prestamo
ORDER  BY id_auditoria DESC
LIMIT  5;

-- 4b. Operación (INSERT + UPDATE)
INSERT INTO biblioteca.prestamo (
    "id_prestamo", "ISBN", "num_ejemplar", "id_usuario",
    "id_bibliotecario", "fecha_prestamo", "fecha_pactada", "fecha_real"
) VALUES (
    'P-TRG-AUD-01', '9780000000001', '3', '1000000006',
    'BIBLIO-001', CURRENT_DATE, CURRENT_DATE + 7, NULL
);

UPDATE biblioteca.prestamo
SET    "fecha_pactada" = CURRENT_DATE + 14
WHERE  "id_prestamo" = 'P-TRG-AUD-01';

-- 4c. Después
SELECT id_auditoria, accion, id_prestamo, isbn, num_ejemplar, id_usuario,
       fecha_antigua, fecha_nueva, fecha_hora
FROM   biblioteca.auditoria_prestamo
WHERE  id_prestamo = 'P-TRG-AUD-01'
ORDER  BY id_auditoria;

ROLLBACK;
