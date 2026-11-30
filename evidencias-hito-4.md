# Evidencias de Pruebas de Programación (Hito 4) — Esquema `biblioteca`

Este documento reúne todas las evidencias de ejecución en pgAdmin para validar los procedimientos almacenados (`registrar_prestamo` y `registrar_devolucion`), los triggers (`trg_validar_prestamo_negocio`, `trg_validar_condicion_y_rol_prestamo` y `trg_auditar_cambios_prestamo`) y las consultas de auditoría sobre `biblioteca.prestamo` y `biblioteca.auditoria_prestamo`, contrastando escenarios donde la operación **falla (es rechazada)** y donde **no falla (se ejecuta correctamente)**, manteniendo la base limpia mediante `BEGIN` / `ROLLBACK`.

Las capturas se encuentran en `Img/` (`C:\Users\sebas\OneDrive\Desktop\MATERIAS\BD\proyecto-bd\proyecto-biblioteca\Img`).

---

## 1. Pruebas de `registrar_prestamo` y `registrar_devolucion`

### 1.1. Registro válido de préstamo (`P-TEST-01`)
Ejecución exitosa de `registrar_prestamo` para el usuario `1000000006` y el ejemplar `('9780000000001', '3')`.

![Registro válido de préstamo P-TEST-01](Img/WhatsApp%20Image%202026-11-30%20at%204.31.49%20PM.jpeg)

![Consulta de préstamo P-TEST-01 tras registro](Img/WhatsApp%20Image%202026-11-30%20at%204.31.49%20PM%20(1).jpeg)

### 1.2. Error por ejemplar ya prestado (`P-TEST-02`)
Al intentar prestar el ejemplar `('9780000000001', '2')` que ya tiene un préstamo abierto, el procedimiento rechaza la operación con `SQL state: P0001`.

![Rechazo por ejemplar ya prestado en P-TEST-02](Img/WhatsApp%20Image%202026-11-30%20at%204.31.49%20PM%20(2).jpeg)

### 1.3. Error por usuario con mora pendiente (`P-TEST-03`)
Al intentar registrar un préstamo para el usuario `1000000002`, el procedimiento rechaza la operación por mora pendiente (`SQL state: P0001`).

![Rechazo por mora pendiente en P-TEST-03](Img/WhatsApp%20Image%202026-11-30%20at%204.31.50%20PM.jpeg)

### 1.4. Consulta antes de devolución (`P-TEST-01`)
Se verifica que el préstamo `P-TEST-01` tiene `fecha_pactada` `2026-12-07` y `fecha_real` en `[null]` antes de registrar la devolución.

![Consulta de P-TEST-01 antes de devolución](Img/WhatsApp%20Image%202026-11-30%20at%204.31.50%20PM%20(1).jpeg)

### 1.5. Devolución válida (`registrar_devolucion('P-TEST-01')`)
Se registra la devolución del préstamo `P-TEST-01` a tiempo el `2026-11-30`.

![Devolución válida de P-TEST-01](Img/WhatsApp%20Image%202026-11-30%20at%204.31.50%20PM%20(2).jpeg)

### 1.6. Consulta después de devolución (`P-TEST-01`)
Se comprueba que `fecha_real` quedó actualizada con `2026-11-30`.

![Consulta de P-TEST-01 después de devolución](Img/WhatsApp%20Image%202026-11-30%20at%204.31.50%20PM%20(3).jpeg)

### 1.7. Error al intentar devolver un préstamo ya cerrado (`P-TEST-01`)
Al volver a invocar `registrar_devolucion('P-TEST-01')`, el procedimiento lanza error indicando que ya fue devuelto (`SQL state: P0001`).

![Error al devolver préstamo ya cerrado P-TEST-01](Img/WhatsApp%20Image%202026-11-30%20at%204.31.50%20PM%20(4).jpeg)

---

## 2. Datos de referencia en `biblioteca.usuario`

Consulta de usuarios y roles en `biblioteca.usuario`, donde `BIBLIO-001` tiene rol `BIBLIO` y los usuarios `1000000001` a `1000000014` tienen rol `LECTOR`.

![Usuarios y roles en biblioteca.usuario](Img/Captura%20de%20pantalla%202026-11-30%20171124.png)

---

## 3. Trigger `trg_validar_prestamo_negocio` (`validar_prestamo_negocio()`)

Valida las reglas de negocio al insertar un préstamo directamente en `biblioteca.prestamo` (como estado de mora o límite de préstamos abiertos).

### 3.1. Escenario cuando FALLA (usuario en mora)
Al intentar registrar un préstamo para el usuario `1000000002` (`P-TRG-NEG-01` / `P-NEG-FALLA`), el trigger rechaza la inserción con `SQL state: P0001`.

![Rechazo por mora en P-TRG-NEG-01](Img/Captura%20de%20pantalla%202026-11-30%20165943.png)

![Caso 1a cuando falla con P-NEG-FALLA](Img/Captura%20de%20pantalla%202026-11-30%20172505.png)

### 3.2. Escenario cuando NO FALLA (usuario habilitado)
Al intentar registrar un préstamo para el usuario `1000000006` (`P-NEG-PASA`) con bibliotecario `BIBLIO-001`, la operación pasa con `INSERT 0 1` y se revierte con `ROLLBACK`.

![Caso 1b cuando no falla con P-NEG-PASA](Img/Captura%20de%20pantalla%202026-11-30%20172547.png)

---

## 4. Trigger `trg_validar_condicion_y_rol_prestamo` (`validar_condicion_y_rol_prestamo()`)

Valida la condición del ejemplar y que el usuario registrado en `id_bibliotecario` cuente con un rol autorizado (`BIBLIO` o `ADMIN`).

### 4.1. Escenario cuando FALLA (rol no autorizado en `id_bibliotecario`)
Al asignar `'1000000006'` (rol `LECTOR`) como `id_bibliotecario` (`P-TRG-ROL-01` / `P-ROL-FALLA`), el trigger rechaza el `INSERT` con `SQL state: P0001`.

![Rechazo por rol LECTOR en P-TRG-ROL-01](Img/Captura%20de%20pantalla%202026-11-30%20171315.png)

![Caso 2a cuando falla con P-ROL-FALLA](Img/Captura%20de%20pantalla%202026-11-30%20172756.png)

![Caso 3a cuando falla con P-ROL-FALLA](Img/Captura%20de%20pantalla%202026-11-30%20172933.png)

### 4.2. Escenario cuando NO FALLA (rol `BIBLIO` y ejemplar válido)
Al usar `'BIBLIO-001'` como `id_bibliotecario` (`P-NEG-PASA` / `P-ROL-PASA`) sobre el ejemplar `'9780000000001'` (`'3'`), la inserción se completa con `INSERT 0 1`.

![Caso 2b cuando no falla con P-NEG-PASA](Img/Captura%20de%20pantalla%202026-11-30%20172836.png)

![Caso 3b cuando no falla con P-ROL-PASA](Img/Captura%20de%20pantalla%202026-11-30%20173021.png)

---

## 5. Auditoría `trg_auditar_cambios_prestamo` (`biblioteca.auditoria_prestamo`)

### 5.1. Consulta previa (`4a. Antes`)
Verificación de la estructura y registros de `biblioteca.auditoria_prestamo` antes de ejecutar las operaciones de `INSERT` y `UPDATE`.

![Consulta previa en biblioteca.auditoria_prestamo](Img/Captura%20de%20pantalla%202026-11-30%20173058.png)

### 5.2. Ejecución de `INSERT` y `UPDATE` (`4b`)
Inserción de `P-TRG-AUD-01` y actualización de `fecha_pactada` a `CURRENT_DATE + 14`.

![Inserción de P-TRG-AUD-01](Img/Captura%20de%20pantalla%202026-11-30%20173331.png)

![Actualización de fecha_pactada en P-TRG-AUD-01](Img/Captura%20de%20pantalla%202026-11-30%20173459.png)

### 5.3. Resultado posterior (`4c. Después`)
Se observa el registro `INSERT` con `fecha_nueva = 2026-12-07` y el registro `UPDATE` mostrando la transición `fecha_antigua = 2026-12-07` a `fecha_nueva = 2026-12-14` para `P-TRG-AUD-01`.

![Registros auditados de INSERT y UPDATE en biblioteca.auditoria_prestamo](Img/Captura%20de%20pantalla%202026-11-30%20173535.png)