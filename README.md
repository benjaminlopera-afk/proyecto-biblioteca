# Proyecto Biblioteca · Esquema Relacional, ETL, Normalización (FNBC), Seguridad y API REST

## Integrantes

- **Juan Pablo Lozano Restrepo** — `2521505`
- **Sebastián Martínez Cabrera** — `2519817`
- **Benjamin Lopera** — `2515144`
- **Jhonny Alexander Moreno** — `2522112`

**Curso:** 750006C Bases de Datos · Grupo 80 · **Grupo de proyecto:** 05

| Campo | Detalle |
| :--- | :--- |
| Repositorio | `proyecto-biblioteca` |
| Rama principal | `main` |
| Motor de base de datos | PostgreSQL 16 (`postgres:16`), BD `curso`, esquema `biblioteca` |
| API REST y documentación | Node.js 22 + Express 5 (`http://localhost:3000`) · Scalar OpenAPI (`http://localhost:3000/docs`) |
| Interfaz web (GUI) | Aplicación SPA en HTML/CSS/JS servida en `http://localhost:3000/` |
| Administrador web BD | pgAdmin 4 (`http://localhost:5050`) |
| Estado actual | **Hito 5 completado (`S25`–`S26`)** — Roles granulares (`g05_*`), API REST multi-pool, interfaz web y respaldo lógico |
| Última actualización | 12/12/2026 |

---

## 1. Estructura del repositorio

```text
proyecto-biblioteca/
├── docker-compose.yml                      # Servicios: postgres (5432), mongo (27017), pgadmin (5050) y node (3000)
├── .gitignore                              # Excluye postgres/data/, api/node_modules/, .env y *.dump
├── api/
│   ├── package.json                        # Dependencias (express, pg, bcryptjs, swagger-jsdoc, scalar, nodemon)
│   ├── package-lock.json
│   ├── public/                             # Interfaz web SPA del cliente (sin credenciales de BD)
│   │   ├── index.html                      # Pantalla de login y contenedor principal por pestañas
│   │   ├── estilos.css                     # Diseño responsivo con tema claro/oscuro y resaltado de mora
│   │   └── app.js                          # Consumo de la API vía fetch, manejo de Bearer Token y vistas por rol
│   └── src/
│       ├── app.js                          # Servidor Express 5, estáticos, /openapi.json y /docs (Scalar)
│       ├── db.js                           # 5 pools independientes por rol g05_* con validación rolsuper = false
│       ├── auth.js                         # Autenticación Bearer (/login, /logout, /me) y control requiere(...)
│       ├── errores.js                      # Traducción de códigos SQLSTATE de PostgreSQL a códigos HTTP
│       ├── openapi.js                      # Especificación base OpenAPI 3.0
│       └── rutas/
│           ├── core-gui.js                 # Endpoints base para la GUI (/catalogo, /prestamos, /usuarios, /auditoria)
│           ├── gestion-rutas.js            # CRUD de libros/ejemplares y gestión de lectores (/api/*)
│           ├── reportes.js                 # Vistas de reporte de auditoría (/api/reportes/*)
│           └── verificar-permisos.js       # Batería de pruebas de privilegios (SQLSTATE 42501) sobre los 5 pools
├── pgadmin/
│   └── servers.json                        # Conexión precargada al servidor PostgreSQL del proyecto
├── postgres/
│   ├── init/                               # Scripts ejecutados automáticamente al crear el volumen limpio
│   │   ├── 01_esquema.sql                  # Esquema en FNBC, restricciones, índices y vista_prestamo
│   │   ├── 03_programacion.sql             # Funciones, procedimientos y triggers de negocio/auditoría
│   │   └── 04_roles_permisos.sql           # Roles g05_* sin superusuario, vistas de reporte y GRANTs
│   └── scripts/
│       ├── datos/                          # Datasets CSV (semilla, con errores y propios)
│       ├── S14-carga-lectores.sql          # ETL staging y validación de usuarios/lectores
│       ├── S14-carga-libros.sql            # ETL staging de categorías, autores, libros y ejemplares
│       ├── S15-carga-prestamos.sql         # ETL staging de préstamos con validaciones de unicidad
│       ├── S15-reportes.sql                # Suite de 4 reportes de negocio sobre vista_prestamo
│       ├── casos.sql                       # Taller S19 (Parte A): migraciones de 4 casos de estudio
│       ├── normalizacion.sql               # Migración transaccional a FNBC (auditoría + EXCEPT)
│       ├── programacion.sql                # Script idempotente de funciones, procedimientos y triggers (Hito 4)
│       └── pruebas-permisos.sql            # Batería de pruebas de privilegios con SET ROLE (S25)
└── Entregas/
    ├── S18/
    │   └── S18-dependencias.md             # Claves candidatas y dependencias funcionales por tabla
    ├── S19/
    │   └── S19-parte-b-.md                 # Diagnóstico de formas normales y evidencia SQL
    ├── S20/
    │   └── Hito3-normalizacion.md          # Documento oficial del Hito 3 (antes/después e índices)
    └── S25/
        └── S25-permisos-backup.md          # Matriz de permisos, evidencias SQL y guía de backup/restore

```

---
## 2. Guía paso a paso: despliegue y ejecución

### Paso 1 · Clonar el repositorio y levantar todos los contenedores

```bash
git clone https://github.com/benjaminlopera-afk/proyecto-biblioteca.git
cd proyecto-biblioteca

# Levantar PostgreSQL, pgAdmin, MongoDB y la API/GUI en Node.js
docker compose up -d --remove-orphans

```

Verifica que los servicios estén activos y que la API haya validado la conexión de los **5 roles sin privilegios de superusuario**:

```bash
docker compose ps
docker compose logs --tail 10 node

```

Salida esperada en los logs de `node`:

```text
  autenticador  → rol g05_autenticador
  lector        → rol g05_lector
  bibliotecario → rol g05_bibliotecario
  administrador → rol g05_administrador
  auditor       → rol g05_auditor
API en http://localhost:3000  ·  documentación en http://localhost:3000/docs

```

---

### Paso 2 · Usar la interfaz web (GUI) y la documentación interactiva (`/docs`)

1. **Interfaz web (SPA):** abre **`http://localhost:3000/`** en tu navegador.
2. **Documentación OpenAPI interactiva (Scalar):** abre **`http://localhost:3000/docs`** para inspeccionar y probar todos los endpoints con `Bearer Token`.

#### Perfiles de acceso y aislamiento por rol en PostgreSQL

Cada petición autenticada se enruta al pool de PostgreSQL correspondiente al perfil del usuario:

| Perfil API | Rol PostgreSQL | Credencial de prueba | Vistas en la GUI (`http://localhost:3000/`) | Endpoints principales |
| :--- | :--- | :--- | :--- | :--- |
| **Lector** | `g05_lector` | `lector@gmail.com` / `lector123` | Inicio, Catálogo, Mis préstamos | `GET /catalogo`, `GET /mis-prestamos` |
| **Bibliotecario** | `g05_bibliotecario` | `biblioteca@gmail.com` / `biblio123` | Inicio, Catálogo, Préstamos, Lectores, Inventario | `GET /catalogo`, `GET/POST /prestamos`, `PATCH /prestamos/:id/devolucion`, `POST /api/libros`, `POST /api/ejemplares`, `PATCH /api/ejemplares/:isbn/:num/estado`, `GET/POST /api/lectores` |
| **Administrador** | `g05_administrador` | `admin@gmail.com` / `admin123` | Inicio, Usuarios y roles | `GET /roles`, `GET/POST /usuarios`, `PATCH /usuarios/:id/rol` |
| **Auditor** | `g05_auditor` | `auditor@gmail.com` / `auditor123` | Inicio, Catálogo, Préstamos, Libros más prestados, Usuarios en mora, Ocupación por categoría, Actividad de bibliotecarios, Auditoría de préstamos | `GET /catalogo`, `GET /prestamos`, `GET /auditoria`, `GET /reportes/libros-mas-prestados`, `GET /api/reportes/*` |
| *(Login)* | `g05_autenticador` | *(Público)* | Pantalla de inicio de sesión | `POST /login` (invoca `biblioteca.usuario_para_login` `SECURITY DEFINER`) |


---

### Paso 3 · Verificar permisos granulares y respaldo lógico (Hito 5 / S25)

#### A. Verificación automatizada desde Node.js (5 pools)

Ejecuta la batería de pruebas sobre los 5 pools definidos en `api/src/db.js` para comprobar que ninguno es superusuario y que PostgreSQL rechaza accesos indebidos con `SQLSTATE 42501`:

```bash
docker compose exec node node src/rutas/verificar-permisos.js

```

#### B. Verificación directa en PostgreSQL mediante `SET ROLE`

```bash
docker compose exec postgres psql -U curso -d curso -f /scripts/pruebas-permisos.sql

```

#### C. Respaldo lógico (`pg_dump -Fc`), inspección de ACL y restauración de prueba

> **Nota:** Como `/scripts` está montado en modo solo lectura (`:ro`) y la redirección `>` en PowerShell altera la codificación binaria de los respaldos personalizados (`-Fc`), el archivo `.dump` se genera en `/tmp` dentro del contenedor y se copia al host con `docker compose cp`.

```bash
# 1. Generar respaldo en formato personalizado dentro de /tmp y copiarlo al host (excluido de Git por *.dump)
docker compose exec postgres pg_dump -U curso -d curso -Fc -f /tmp/biblioteca_g05.dump
docker compose cp postgres:/tmp/biblioteca_g05.dump ./postgres/scripts/biblioteca_g05.dump
docker compose exec postgres rm /tmp/biblioteca_g05.dump

# 2. Listar objetos y privilegios (ACL) incluidos en el respaldo
docker compose exec postgres pg_restore -l /scripts/biblioteca_g05.dump

# 3. Probar restauración en una base de datos temporal aislada
docker compose exec -T postgres psql -U curso -d curso -c "CREATE DATABASE copia_restore;"
docker compose exec -T postgres pg_restore -U curso -d copia_restore /scripts/biblioteca_g05.dump
docker compose exec -T postgres psql -U curso -d copia_restore -c "SELECT count(*) FROM biblioteca.libro;"
docker compose exec -T postgres psql -U curso -d curso -c "DROP DATABASE copia_restore;"

```
### Paso 4 · Ejecutar cargas masivas ETL, reportes y comprobaciones SQL (Hitos 2, 3 y 4)

#### A. Cargas masivas ETL con manejo de rechazos

```bash
# 1. Carga de Lectores (semilla, errores y propios)
docker compose exec postgres psql -U curso -d curso -v archivo=/scripts/datos/lectores_semilla.csv -f /scripts/S14-carga-lectores.sql
docker compose exec postgres psql -U curso -d curso -v archivo=/scripts/datos/lectores_semilla_con_errores.csv -f /scripts/S14-carga-lectores.sql
docker compose exec postgres psql -U curso -d curso -v archivo=/scripts/datos/lectores_propio.csv -f /scripts/S14-carga-lectores.sql

# 2. Carga de Libros y Ejemplares (semilla, errores y propios)
docker compose exec postgres psql -U curso -d curso -v archivo=/scripts/datos/libros_semilla.csv -f /scripts/S14-carga-libros.sql
docker compose exec postgres psql -U curso -d curso -v archivo=/scripts/datos/libros_semilla_con_errores.csv -f /scripts/S14-carga-libros.sql
docker compose exec postgres psql -U curso -d curso -v archivo=/scripts/datos/libros_propio.csv -f /scripts/S14-carga-libros.sql

# 3. Carga de Préstamos (semilla, errores y propios)
docker compose exec postgres psql -U curso -d curso -v archivo=/scripts/datos/prestamos_semilla.csv -f /scripts/S15-carga-prestamos.sql
docker compose exec postgres psql -U curso -d curso -v archivo=/scripts/datos/prestamos_semilla_con_errores.csv -f /scripts/S15-carga-prestamos.sql
docker compose exec postgres psql -U curso -d curso -v archivo=/scripts/datos/prestamos_propio.csv -f /scripts/S15-carga-prestamos.sql

```

Inspeccionar filas rechazadas en la bitácora y ejecutar la suite de reportes de negocio:

```bash
docker compose exec postgres psql -U curso -d curso -c "SELECT archivo, linea, motivo FROM carga.rechazo_carga ORDER BY id_rechazo;"
docker compose exec postgres psql -U curso -d curso -P pager=off -f /scripts/S15-reportes.sql

```

#### B. Reejecución idempotente de funciones, procedimientos y triggers (Hito 4)

```bash
docker compose exec postgres psql -U curso -d curso -f /scripts/programacion.sql

```

#### C. Comprobación del esquema en FNBC desde pgAdmin (`http://localhost:5050`)

1. Abre **`http://localhost:5050`** (si solicita acceso: `admin@curso.com` / `curso`).
2. Despliega **Servers → postgres** (contraseña: `curso`) **→ Databases → `curso`**, abre **Query Tool** y ejecuta:

```sql
-- 1. Confirmar que prestamo está en FNBC (sin columna derivada estado_mora)
SELECT column_name, data_type, is_nullable
FROM information_schema.columns
WHERE table_schema = 'biblioteca' AND table_name = 'prestamo'
ORDER BY ordinal_position;

-- 2. Verificar cálculo dinámico de mora en biblioteca.vista_prestamo
SELECT id_prestamo, "ISBN", num_ejemplar, fecha_prestamo, fecha_pactada, fecha_real, dias_mora, estado_mora
FROM biblioteca.vista_prestamo
ORDER BY fecha_pactada;

-- 3. Confirmar condición física normalizada en ejemplar
SELECT estado, count(*) AS total
FROM biblioteca.ejemplar
GROUP BY estado;

```

---

## 3. Resumen técnico por hitos

### Hito 2 (S14 – S16) · Esquema base, ETL staging y reportes

* **Patrón staging transaccional:** Los scripts `S14-carga-lectores.sql`, `S14-carga-libros.sql` y `S15-carga-prestamos.sql` cargan los CSV en tablas sin restricciones (`carga.stg_*`), validan formato e integridad referencial, insertan las filas válidas en `biblioteca.*` y derivan las inválidas a `carga.rechazo_carga` de forma idempotente.

### Hito 3 (S18 – S20) · Análisis de dependencias y normalización a FNBC

* **Eliminación de dato derivado (`prestamo.estado_mora`):** Se retiró de la tabla física `prestamo` para llevar las 8 tablas del esquema a **FNBC** y se expuso dinámicamente en **`biblioteca.vista_prestamo`**.
* **Reglas de integridad e índices:** Se incorporó el índice único parcial `uq_prestamo_abierto_ejemplar` (`WHERE "fecha_real" IS NULL`), restricciones `CHECK` cronológicas, estandarización física de `ejemplar.estado` (`'bueno'`, `'regular'`, `'dañado'`, `'en reparación'`) e índices sobre claves foráneas.

### Hito 4 (S22) · Lógica de negocio y auditoría en PostgreSQL

* **Funciones y procedimientos:** `usuario_tiene_mora()`, `prestamos_abiertos_usuario()`, `registrar_prestamo()` y `registrar_devolucion()`.
* **Triggers:** `trg_validar_prestamo_negocio` (`BEFORE INSERT` en `prestamo`, bloquea préstamos a lectores en mora o con 3 o más préstamos abiertos) y `trg_auditar_cambios_prestamo` (`AFTER INSERT/UPDATE/DELETE`, registra trazabilidad en `biblioteca.auditoria_prestamo`).

### Hito 5 (S25) · Seguridad por roles, API REST multi-pool y GUI

* **Principio de menor privilegio:** Creación de 5 roles de conexión sin superusuario (`g05_autenticador`, `g05_lector`, `g05_bibliotecario`, `g05_administrador`, `g05_auditor`), permisos a nivel de tabla/columna, vistas de reporte y funciones `SECURITY DEFINER`.
* **Arquitectura API + GUI:** Servidor Express 5 con 5 pools independientes (`api/src/db.js`), autenticación Bearer (`api/src/auth.js`), documentación interactiva Scalar (`/docs`), interfaz web SPA en el mismo origen (`api/public/`) y respaldo lógico verificable (`pg_dump -Fc`).

---

## 4. Historial de integración en `main`

| Etapa / Hito | Alcance integrado |
| --- | --- |
| **Hito 5 (`S25`)** | Roles `g05_*` y vistas de reporte (`04_roles_permisos.sql`), API REST multi-pool en Express 5 (`api/src/`), interfaz web SPA (`api/public/`), batería de pruebas (`pruebas-permisos.sql`, `verificar-permisos.js`) y documentación de respaldo (`Entregas/S25/S25-permisos-backup.md`). |
| **Hito 4 (`S22`)** | Funciones, procedimientos almacenados y triggers de validación/auditoría (`postgres/scripts/programacion.sql` y `postgres/init/03_programacion.sql`). |
| **Hito 3 (`S20`)** | Normalización de `biblioteca` a FNBC (`01_esquema.sql`, `normalizacion.sql`), adaptación de cargas/reportes a `vista_prestamo` y documento `Entregas/S20/Hito3-normalizacion.md`. |
| **Taller `S19**` | Corrección de migraciones en `postgres/scripts/casos.sql` y diagnóstico de formas normales en `Entregas/S19/S19-parte-b-.md`. |
| **Análisis `S18**` | Formalización de claves candidatas y dependencias funcionales en `Entregas/S18/S18-dependencias.md`. |
| **Hito 2 (`S14–S16`)** | Esquema inicial, scripts ETL (`S14-carga-*`, `S15-carga-prestamos.sql`), datasets semilla/propios y reportes SQL (`S15-reportes.sql`). |

## 5. Video demostrativo
https://drive.google.com/file/d/16jlu5KqMwuznlKAK4jfmOhPFZl8seClG/view?usp=drivesdk

```
