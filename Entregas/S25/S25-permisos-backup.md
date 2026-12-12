# S25 - Permisos y Backup - Grupo 05

## Matriz de Permisos

Esta matriz describe los privilegios de cada rol del grupo (g05) sobre las tablas, vistas, procedimientos y funciones del esquema `biblioteca`.

| Rol | Categoría | Autor | Libro | Ejemplar | Préstamo | Usuario | Rol (tabla) | vista_catalogo | vista_prestamo | vista_reporte_libros_mas_prestados | vista_reporte_usuarios_mora | mis_prestamos | usuario_para_login | registrar_prestamo | registrar_devolución |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **g05_lector** | - | - | - | - | FALLA | FALLA (contrasena) | - | PASA SELECT | - | - | PASA CON mis_prestamos | - | FALLA | FALLA | FALLA |
| **g05_bibliotecario** | PASA SELECT, INSERT, UPDATE | PASA SELECT, INSERT | PASA SELECT, INSERT, DELETE | PASA SELECT | PASA SELECT | PASA SELECT (id_usuario, id_rol, nombre, correo, telefono) | PASA SELECT | PASA SELECT | PASA SELECT | PASA SELECT | PASA CON mis_prestamos | - | FALLA | PASA EXECUTE | PASA EXECUTE |
| **g05_administrador** | - | PASA SELECT (id_usuario, id_rol, nombre, correo, telefono) | - | - | - | PASA INSERT (contrasena), UPDATE (id_rol, nombre, correo, telefono, contrasena) | PASA SELECT | - | - | - | - | - | FALLA | FALLA | FALLA |
| **g05_auditor** | - | - | - | - | FALLA | FALLA (contrasena) | - | PASA SELECT | PASA SELECT | PASA SELECT | PASA SELECT | - | FALLA | FALLA | FALLA |
| **g05_autenticador** | - | - | - | - | - | - | - | - | - | - | - | - | PASA EXECUTE | FALLA | FALLA |

## Evidencias de Pruebas

### Pruebas de Permisos (postgres/scripts/pruebas-permisos.sql)

Ejecutar el script con:
```bash
psql -U curso -d curso -f postgres/scripts/pruebas-permisos.sql
```

#### Resultado esperado por rol:

**g05_lector:**
-  `SELECT vista_catalogo` - PASA
-  `SELECT usuario.contrasena` - ERROR: permission denied
-  `INSERT directo en prestamo` - ERROR: permission denied
-  `UPDATE id_rol en usuario` - ERROR: permission denied
-  `CALL registrar_prestamo` - ERROR: permission denied

**g05_bibliotecario:**
-  `CALL registrar_prestamo(...)` - PASA (por SECURITY DEFINER)
-  `CALL registrar_devolucion(...)` - PASA
-  `SELECT vista_reporte_usuarios_mora` - PASA
-  `UPDATE usuario SET contrasena` - ERROR: permission denied (por columna)

**g05_administrador:**
-  `SELECT biblioteca.rol` - PASA
-  `INSERT usuario` (con contraseña) - PASA
- - (pruebas específicas según configuración)

**g05_auditor:**
-  `SELECT vista_reporte_libros_mas_prestados` - PASA
-  `SELECT vista_reporte_ocupacion_categoria` - PASA
-  `SELECT vista_prestamo` - PASA
-  `SELECT usuario.contrasena` - ERROR: permission denied
-  `INSERT directo en prestamo` - ERROR: permission denied

**g05_autenticador:**
-  `SELECT biblioteca.usuario_para_login(...)` - PASA (retorna sin contraseña)
-  `SELECT usuario.contrasena` - ERROR: permission denied
-  `INSERT directo en prestamo` - ERROR: permission denied

### Respaldo Lógico

Comando para generar el backup:
```bash
pg_dump -U curso -d curso -Fc -f /scripts/biblioteca_g05.dump
```

Verificar líneas ACL:
```bash
pg_restore -l /scripts/biblioteca_g05.dump
```

El archivo `.dump` **no se sube al repositorio** (agregado a `.gitignore`).

Comando de restauración de prueba:
```bash
# En una base de prueba aparte
docker exec -T postgres psql -U curso -d curso -c "CREATE DATABASE copia_restore";
docker exec -T postgres pg_restore -U curso -d copia_restore < /scripts/biblioteca_g05.dump;
docker exec -T postgres psql -U curso -d copia_restore -c "SELECT count(*) FROM biblioteca.libro";
docker exec -T postgres psql -U curso -d curso -c "DROP DATABASE copia_restore";
```

## Comandos Útiles

| Acción | Comando |
|---|---|
| Generar respaldo personalizado | `pg_dump -U curso -d curso -Fc -f /scripts/biblioteca_g05.dump` |
| Listar contenido ACL del respaldo | `pg_restore -l /scripts/biblioteca_g05.dump` |
| Restaurar en base de prueba | `pg_restore -U curso -d copia < /scripts/biblioteca_g05.dump` |
| Probar permisos desde Node.js | `node api/scripts/verificar-permisos.js` |

