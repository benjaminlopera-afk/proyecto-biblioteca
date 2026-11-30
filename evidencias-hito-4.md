# Evidencias de Pruebas de Programación (Hito 4) — Esquema `biblioteca`

Evidencias de ejecución en pgAdmin para validar `registrar_prestamo`, `registrar_devolucion`, los triggers de validación (`trg_validar_prestamo_negocio`, `trg_validar_condicion_y_rol_prestamo`) y la auditoría (`trg_auditar_cambios_prestamo` sobre `biblioteca.auditoria_prestamo`).

---

## 1. Datos de referencia en `biblioteca.usuario`

![Usuarios y roles en biblioteca.usuario](img/Captura%20de%20pantalla%202026-11-30%20171124.png?raw=true)

---

## 2. Procedimientos `registrar_prestamo` y `registrar_devolucion`

### 2.1. Registro válido (`P-TEST-01`) y consulta inicial
![Registro válido de préstamo P-TEST-01](img/WhatsApp%20Image%202026-11-30%20at%204.31.49%20PM.jpeg?raw=true)

![Consulta de préstamo abierto P-TEST-01](img/WhatsApp%20Image%202026-11-30%20at%204.31.49%20PM%20(1).jpeg?raw=true)

### 2.2. Errores esperados en `registrar_prestamo`
![Error por ejemplar ya prestado en P-TEST-02](img/WhatsApp%20Image%202026-11-30%20at%204.31.49%20PM%20(2).jpeg?raw=true)

![Error por usuario en mora en P-TEST-03](img/WhatsApp%20Image%202026-11-30%20at%204.31.50%20PM.jpeg?raw=true)

### 2.3. Flujo de `registrar_devolucion` (`P-TEST-01`)
![Consulta antes de devolver P-TEST-01](img/WhatsApp%20Image%202026-11-30%20at%204.31.50%20PM%20(1).jpeg?raw=true)

![Devolución válida de P-TEST-01](img/WhatsApp%20Image%202026-11-30%20at%204.31.50%20PM%20(2).jpeg?raw=true)

![Consulta después de devolver P-TEST-01](img/WhatsApp%20Image%202026-11-30%20at%204.31.50%20PM%20(3).jpeg?raw=true)

![Error por devolver préstamo ya cerrado P-TEST-01](img/WhatsApp%20Image%202026-11-30%20at%204.31.50%20PM%20(4).jpeg?raw=true)

---

## 3. Trigger `trg_validar_prestamo_negocio`

### 3.1. Cuando FALLA (usuario en mora)
![Rechazo por mora en P-TRG-NEG-01](img/Captura%20de%20pantalla%202026-11-30%20165943.png?raw=true)

![Rechazo por mora en P-TRG-NEG-01 (segunda captura)](img/Captura%20de%20pantalla%202026-11-30%20165943_2.png?raw=true)

![Caso 1a cuando falla con P-NEG-FALLA](img/Captura%20de%20pantalla%202026-11-30%20172505.png?raw=true)

### 3.2. Cuando NO FALLA (usuario habilitado)
![Caso 1b cuando no falla con P-NEG-PASA](img/Captura%20de%20pantalla%202026-11-30%20172547.png?raw=true)

---

## 4. Trigger `trg_validar_condicion_y_rol_prestamo`

### 4.1. Cuando FALLA (rol no autorizado en `id_bibliotecario`)
![Rechazo por rol LECTOR en P-TRG-ROL-01](img/Captura%20de%20pantalla%202026-11-30%20171315.png?raw=true)

![Caso 2a cuando falla con P-ROL-FALLA](img/Captura%20de%20pantalla%202026-11-30%20172756.png?raw=true)

![Caso 3a cuando falla con P-ROL-FALLA](img/Captura%20de%20pantalla%202026-11-30%20172933.png?raw=true)

### 4.2. Cuando NO FALLA (rol `BIBLIO` y ejemplar válido)
![Caso 2b cuando no falla con P-NEG-PASA](img/Captura%20de%20pantalla%202026-11-30%20172836.png?raw=true)

![Caso 3b cuando no falla con P-ROL-PASA](img/Captura%20de%20pantalla%202026-11-30%20173021.png?raw=true)

---

## 5. Auditoría `trg_auditar_cambios_prestamo`

### 5.1. Antes
![Consulta previa en biblioteca.auditoria_prestamo](img/Captura%20de%20pantalla%202026-11-30%20173058.png?raw=true)

### 5.2. Ejecución de `INSERT` y `UPDATE`
![Inserción de P-TRG-AUD-01](img/Captura%20de%20pantalla%202026-11-30%20173331.png?raw=true)

![Actualización de fecha_pactada en P-TRG-AUD-01](img/Captura%20de%20pantalla%202026-11-30%20173459.png?raw=true)

### 5.3. Después
![Registros de auditoría INSERT y UPDATE para P-TRG-AUD-01](img/Captura%20de%20pantalla%202026-11-30%20173535.png?raw=true)