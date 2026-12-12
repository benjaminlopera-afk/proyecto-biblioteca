-- =====================================================================
-- postgres/scripts/roles.sql  ·  S25 / Hito 5 - Grupo 05 (proyecto-biblioteca)
-- Crea los 5 roles de aplicación, las vistas de catálogo/reportes y los
-- permisos granulares bajo el principio de menor privilegio.
-- =====================================================================

\set ON_ERROR_STOP on
SET search_path TO biblioteca, public;

-- ---------------------------------------------------------------------
-- 1. Limpieza idempotente de roles del grupo (permite re-ejecutar el script)
-- ---------------------------------------------------------------------
DO $$
DECLARE
    r text;
BEGIN
    FOREACH r IN ARRAY ARRAY[
        'g05_lector',
        'g05_bibliotecario',
        'g05_administrador',
        'g05_auditor',
        'g05_autenticador'
    ]
    LOOP
        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
            EXECUTE format('DROP OWNED BY %I', r);
            EXECUTE format('DROP ROLE %I', r);
        END IF;
    END LOOP;
END;
$$;

-- ---------------------------------------------------------------------
-- 2. Creación de roles sin atributos de superusuario (contraseñas dev)
-- ---------------------------------------------------------------------
CREATE ROLE g05_lector        LOGIN PASSWORD 'g05_lector_dev_2026';
CREATE ROLE g05_bibliotecario LOGIN PASSWORD 'g05_biblio_dev_2026';
CREATE ROLE g05_administrador LOGIN PASSWORD 'g05_admin_dev_2026';
CREATE ROLE g05_auditor       LOGIN PASSWORD 'g05_auditor_dev_2026';
CREATE ROLE g05_autenticador  LOGIN PASSWORD 'g05_auth_dev_2026';

GRANT USAGE ON SCHEMA biblioteca TO
    g05_lector, g05_bibliotecario, g05_administrador, g05_auditor, g05_autenticador;

-- ---------------------------------------------------------------------
-- 3. Vistas de catálogo y reportes (sin exponer contraseñas ni datos privados)
-- ---------------------------------------------------------------------

-- Catálogo público con disponibilidad calculada al vuelo
CREATE OR REPLACE VIEW biblioteca.vista_catalogo AS
SELECT
    l."ISBN",
    l."titulo",
    l."editorial",
    l."ano_publicacion",
    c."nombre" AS categoria,
    COALESCE(
        string_agg(DISTINCT a."nombre", ', ' ORDER BY a."nombre"),
        'Sin autor'
    ) AS autores,
    COUNT(DISTINCT e."num_ejemplar")::integer AS total_ejemplares,
    COUNT(DISTINCT e."num_ejemplar") FILTER (
        WHERE e."estado" IN ('bueno', 'regular')
          AND NOT EXISTS (
              SELECT 1
              FROM biblioteca.prestamo p
              WHERE p."ISBN" = e."ISBN"
                AND p."num_ejemplar" = e."num_ejemplar"
                AND p."fecha_real" IS NULL
          )
    )::integer AS ejemplares_disponibles
FROM biblioteca.libro l
JOIN biblioteca.categoria c         ON c."id_categoria" = l."id_categoria"
LEFT JOIN biblioteca.libro_autor la ON la."ISBN"        = l."ISBN"
LEFT JOIN biblioteca.autor a        ON a."id_autor"     = la."id_autor"
LEFT JOIN biblioteca.ejemplar e     ON e."ISBN"         = l."ISBN"
GROUP BY l."ISBN", l."titulo", l."editorial", l."ano_publicacion", c."nombre"
ORDER BY l."titulo";

-- Reporte 1: Libros más prestados
CREATE OR REPLACE VIEW biblioteca.vista_reporte_libros_mas_prestados AS
SELECT
    l."ISBN",
    l."titulo",
    c."nombre" AS categoria,
    COUNT(p."id_prestamo")::integer AS total_prestamos,
    COUNT(p."id_prestamo") FILTER (WHERE p."fecha_real" IS NULL)::integer AS prestamos_abiertos
FROM biblioteca.libro l
JOIN biblioteca.categoria c     ON c."id_categoria" = l."id_categoria"
LEFT JOIN biblioteca.prestamo p ON p."ISBN"         = l."ISBN"
GROUP BY l."ISBN", l."titulo", c."nombre"
ORDER BY total_prestamos DESC, l."titulo";

-- Reporte 2: Usuarios con mora histórica o activa (sin correo ni contraseña)
CREATE OR REPLACE VIEW biblioteca.vista_reporte_usuarios_mora AS
SELECT
    vp."id_usuario",
    u."nombre" AS lector,
    COUNT(*)::integer AS prestamos_con_mora,
    SUM(vp."dias_mora")::integer AS dias_mora_acumulados,
    COUNT(*) FILTER (WHERE vp."fecha_real" IS NULL)::integer AS moras_activas
FROM biblioteca.vista_prestamo vp
JOIN biblioteca.usuario u ON u."id_usuario" = vp."id_usuario"
WHERE vp."estado_mora" = 'Con mora'
GROUP BY vp."id_usuario", u."nombre"
ORDER BY dias_mora_acumulados DESC, u."nombre";

-- Reporte 3: Demanda por categoría
CREATE OR REPLACE VIEW biblioteca.vista_reporte_ocupacion_categoria AS
SELECT
    c."id_categoria",
    c."nombre" AS categoria,
    COUNT(DISTINCT l."ISBN")::integer AS total_libros,
    COUNT(p."id_prestamo")::integer AS total_prestamos,
    COUNT(p."id_prestamo") FILTER (WHERE p."fecha_real" IS NULL)::integer AS prestamos_activos
FROM biblioteca.categoria c
LEFT JOIN biblioteca.libro l    ON l."id_categoria" = c."id_categoria"
LEFT JOIN biblioteca.prestamo p ON p."ISBN"         = l."ISBN"
GROUP BY c."id_categoria", c."nombre"
ORDER BY total_prestamos DESC, c."nombre";

-- Reporte 4: Actividad de préstamos por bibliotecario
CREATE OR REPLACE VIEW biblioteca.vista_reporte_actividad_bibliotecarios AS
SELECT
    u."id_usuario" AS id_bibliotecario,
    u."nombre" AS bibliotecario,
    COUNT(p."id_prestamo")::integer AS prestamos_gestionados,
    COUNT(p."id_prestamo") FILTER (WHERE p."fecha_real" IS NULL)::integer AS prestamos_abiertos,
    COUNT(p."id_prestamo") FILTER (WHERE p."fecha_real" IS NOT NULL)::integer AS prestamos_devueltos
FROM biblioteca.usuario u
LEFT JOIN biblioteca.prestamo p ON p."id_bibliotecario" = u."id_usuario"
WHERE u."id_rol" IN ('BIBLIO', 'ADMIN')
GROUP BY u."id_usuario", u."nombre"
ORDER BY prestamos_gestionados DESC, u."nombre";

-- ---------------------------------------------------------------------
-- 4. Puerta única en préstamos y rutinas SECURITY DEFINER
-- ---------------------------------------------------------------------

-- Procedimientos del Hito 4 con search_path fijo
ALTER PROCEDURE biblioteca.registrar_prestamo(
    varchar, varchar, varchar, varchar, varchar, date, date
) SECURITY DEFINER SET search_path = biblioteca, pg_temp;

ALTER PROCEDURE biblioteca.registrar_devolucion(
    varchar, date
) SECURITY DEFINER SET search_path = biblioteca, pg_temp;

-- Funciones de trigger del Hito 4 como SECURITY DEFINER para que auditen
-- y validen sin requerir permisos directos sobre auditoria_prestamo
ALTER FUNCTION biblioteca.validar_prestamo_negocio()
    SECURITY DEFINER SET search_path = biblioteca, pg_temp;

ALTER FUNCTION biblioteca.validar_condicion_y_rol_prestamo()
    SECURITY DEFINER SET search_path = biblioteca, pg_temp;

ALTER FUNCTION biblioteca.auditar_cambios_prestamo()
    SECURITY DEFINER SET search_path = biblioteca, pg_temp;

-- Función exclusiva para login (única vía para leer contrasena)
CREATE OR REPLACE FUNCTION biblioteca.usuario_para_login(p_correo varchar)
RETURNS TABLE (
    "id_usuario" varchar,
    "id_rol"     varchar,
    "nombre"     varchar,
    "correo"     varchar,
    "contrasena" varchar
)
LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = biblioteca, pg_temp
AS $$
    SELECT
        u."id_usuario",
        u."id_rol",
        u."nombre",
        u."correo",
        u."contrasena"
    FROM biblioteca.usuario u
    WHERE LOWER(u."correo") = LOWER(btrim(p_correo));
$$;

-- Función para que cada lector consulte únicamente su propio historial
CREATE OR REPLACE FUNCTION biblioteca.mis_prestamos(p_id_usuario varchar)
RETURNS TABLE (
    "id_prestamo"    varchar,
    "ISBN"           varchar,
    titulo           varchar,
    "num_ejemplar"   varchar,
    "fecha_prestamo" date,
    "fecha_pactada"  date,
    "fecha_real"     date,
    "dias_mora"      integer,
    "estado_mora"    text
)
LANGUAGE sql STABLE
SECURITY DEFINER
SET search_path = biblioteca, pg_temp
AS $$
    SELECT
        vp."id_prestamo",
        vp."ISBN",
        l."titulo",
        vp."num_ejemplar",
        vp."fecha_prestamo",
        vp."fecha_pactada",
        vp."fecha_real",
        vp."dias_mora",
        vp."estado_mora"
    FROM biblioteca.vista_prestamo vp
    JOIN biblioteca.libro l ON l."ISBN" = vp."ISBN"
    WHERE vp."id_usuario" = p_id_usuario
    ORDER BY vp."fecha_prestamo" DESC;
$$;

-- Cerrar ejecución por defecto a PUBLIC sobre todas las rutinas del esquema
REVOKE EXECUTE ON ALL ROUTINES IN SCHEMA biblioteca FROM PUBLIC;

-- ---------------------------------------------------------------------
-- 5. Asignación granular de permisos por perfil
-- ---------------------------------------------------------------------

-- A. Lector (g05_lector)
GRANT SELECT ON biblioteca.vista_catalogo TO g05_lector;
GRANT EXECUTE ON FUNCTION
    biblioteca.mis_prestamos(varchar),
    biblioteca.usuario_tiene_mora(varchar),
    biblioteca.prestamos_abiertos_usuario(varchar)
TO g05_lector;

-- B. Bibliotecario (g05_bibliotecario)
GRANT SELECT, INSERT, UPDATE ON
    biblioteca.categoria,
    biblioteca.autor,
    biblioteca.libro,
    biblioteca.ejemplar
TO g05_bibliotecario;

GRANT SELECT, INSERT, DELETE ON biblioteca.libro_autor TO g05_bibliotecario;
GRANT SELECT ON biblioteca.rol, biblioteca.prestamo TO g05_bibliotecario;

GRANT SELECT ("id_usuario", "id_rol", "nombre", "correo", "telefono")
    ON biblioteca.usuario TO g05_bibliotecario;
GRANT INSERT ("id_usuario", "id_rol", "nombre", "correo", "telefono", "contrasena")
    ON biblioteca.usuario TO g05_bibliotecario;
GRANT UPDATE ("nombre", "correo", "telefono")
    ON biblioteca.usuario TO g05_bibliotecario;

GRANT SELECT ON
    biblioteca.vista_catalogo,
    biblioteca.vista_prestamo,
    biblioteca.vista_reporte_usuarios_mora
TO g05_bibliotecario;

GRANT EXECUTE ON PROCEDURE
    biblioteca.registrar_prestamo(varchar, varchar, varchar, varchar, varchar, date, date),
    biblioteca.registrar_devolucion(varchar, date)
TO g05_bibliotecario;

GRANT EXECUTE ON FUNCTION
    biblioteca.mis_prestamos(varchar),
    biblioteca.usuario_tiene_mora(varchar),
    biblioteca.prestamos_abiertos_usuario(varchar)
TO g05_bibliotecario;

-- C. Administrador (g05_administrador)
GRANT SELECT ON biblioteca.rol TO g05_administrador;
GRANT SELECT ("id_usuario", "id_rol", "nombre", "correo", "telefono")
    ON biblioteca.usuario TO g05_administrador;
GRANT INSERT ("id_usuario", "id_rol", "nombre", "correo", "telefono", "contrasena")
    ON biblioteca.usuario TO g05_administrador;
GRANT UPDATE ("id_rol", "nombre", "correo", "telefono", "contrasena")
    ON biblioteca.usuario TO g05_administrador;

-- D. Auditor (g05_auditor)
GRANT SELECT ON
    biblioteca.vista_prestamo,
    biblioteca.vista_catalogo,
    biblioteca.vista_reporte_libros_mas_prestados,
    biblioteca.vista_reporte_usuarios_mora,
    biblioteca.vista_reporte_ocupacion_categoria,
    biblioteca.vista_reporte_actividad_bibliotecarios,
    biblioteca.auditoria_prestamo
TO g05_auditor;

-- E. Autenticador (g05_autenticador)
GRANT EXECUTE ON FUNCTION biblioteca.usuario_para_login(varchar) TO g05_autenticador;