-- =====================================================================
-- postgres/scripts/programacion.sql  -  Hito 4 - Proyecto Biblioteca
-- Se puede ejecutar varias veces
-- =====================================================================

SET search_path TO biblioteca, public;


-- Funcion suplementaria: usuario_tiene_mora(p_id_usuario)
-- Regla: un usuario esta en mora si tiene al menos un prestamo cuya
-- fecha real (o CURRENT_DATE si esta abierto) supera la fecha pactada.
-- Retorna true si hay mora, false en caso contrario.


CREATE OR REPLACE FUNCTION usuario_tiene_mora(p_id_usuario varchar)
RETURNS boolean
LANGUAGE sql STABLE
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM biblioteca.prestamo p
        WHERE p."id_usuario" = p_id_usuario
          AND COALESCE(p."fecha_real", CURRENT_DATE) > p."fecha_pactada"
    );
$$;


-- Funcion suplementaria: prestamos_abiertos_usuario(p_id_usuario)
-- Retorna la cantidad de prestamos abiertos ("fecha_real" IS NULL)
-- que tiene un usuario en un momento dado.

CREATE OR REPLACE FUNCTION prestamos_abiertos_usuario(p_id_usuario varchar)
RETURNS integer
LANGUAGE sql STABLE
AS $$
    SELECT COUNT(*)
    FROM biblioteca.prestamo p
    WHERE p."id_usuario" = p_id_usuario
      AND p."fecha_real" IS NULL;
$$;


-- procedimiento: registrar_prestamo
-- Crea un prestamo aplicando todas las validaciones de negocio del
-- proyecto. Cada excepcion incluye un mensaje que identifica la regla
-- violada para que el cliente sepa que fallo.
--
-- Reglas implementadas:
--   1. El ejemplar (ISBN, num_ejemplar) debe existir.
--   2. El ejemplar no puede tener ya un prestamo abierto.
--   3. El usuario debe existir.
--   4. El usuario no debe estar en mora.
--   5. El bibliotecario debe existir.
--   6. La fecha pactada no puede ser anterior a la fecha de prestamo.

CREATE OR REPLACE PROCEDURE registrar_prestamo(
    p_id_prestamo varchar,
    p_ISBN varchar,
    p_num_ejemplar varchar,
    p_id_usuario varchar,
    p_id_bibliotecario varchar,
    p_fecha_prestamo date,
    p_fecha_pactada date
)
LANGUAGE plpgsql
AS $$
BEGIN
    -- regla 1: el ejemplar debe existir
    IF NOT EXISTS (
        SELECT 1
        FROM biblioteca.ejemplar e
        WHERE e."ISBN" = p_ISBN
          AND e."num_ejemplar" = p_num_ejemplar
    ) THEN
        RAISE EXCEPTION 'El ejemplar (%, %) no existe en el catalogo.', p_ISBN, p_num_ejemplar;
    END IF;

    -- regla 2: el ejemplar no puede tener un prestamo abierto
    IF EXISTS (
        SELECT 1
        FROM biblioteca.prestamo p
        WHERE p."ISBN" = p_ISBN
          AND p."num_ejemplar" = p_num_ejemplar
          AND p."fecha_real" IS NULL
    ) THEN
        RAISE EXCEPTION 'El ejemplar (%, %) ya tiene un prestamo abierto y no se puede prestar nuevamente.', p_ISBN, p_num_ejemplar;
    END IF;

    -- regla 3: el usuario debe existir
    IF NOT EXISTS (
        SELECT 1
        FROM biblioteca.usuario u
        WHERE u."id_usuario" = p_id_usuario
    ) THEN
        RAISE EXCEPTION 'El usuario % no esta registrado en el sistema.', p_id_usuario;
    END IF;

    -- regla 4: el usuario no debe estar en mora
    IF usuario_tiene_mora(p_id_usuario) THEN
        RAISE EXCEPTION 'El usuario % tiene prestamos con mora pendientes. No se puede registrar un nuevo prestamo.', p_id_usuario;
    END IF;

    -- regla 5: el bibliotecario debe existir
    IF NOT EXISTS (
        SELECT 1
        FROM biblioteca.usuario u
        WHERE u."id_usuario" = p_id_bibliotecario
    ) THEN
        RAISE EXCEPTION 'El bibliotecario % no esta registrado en el sistema.', p_id_bibliotecario;
    END IF;

    -- regla 6: la fecha pactada no puede ser anterior a la fecha de prestamo
    IF p_fecha_pactada < p_fecha_prestamo THEN
        RAISE EXCEPTION 'La fecha pactada (%) no puede ser anterior a la fecha de prestamo (%).', p_fecha_pactada, p_fecha_prestamo;
    END IF;
-- insercion del prestamo (fecha_real = NULL => prestamo abierto)
    INSERT INTO biblioteca.prestamo (
        "id_prestamo", "ISBN", "num_ejemplar", "id_usuario",
        "id_bibliotecario", "fecha_prestamo", "fecha_pactada", "fecha_real"
    ) VALUES (
        p_id_prestamo, p_ISBN, p_num_ejemplar, p_id_usuario,
        p_id_bibliotecario, p_fecha_prestamo, p_fecha_pactada, NULL
    );

    RAISE NOTICE 'Prestamo % registrado correctamente para el usuario %.', p_id_prestamo, p_id_usuario;
END;
$$;





-- Tabla para auditoria
-- guarda trazabilidad de los cambios en prestamos

CREATE TABLE IF NOT EXISTS biblioteca.auditoria_prestamo (
    id_auditoria serial PRIMARY KEY,
    accion       varchar NOT NULL CHECK (accion IN ('INSERT', 'UPDATE', 'DELETE')),
    id_prestamo  varchar NOT NULL,
    ISBN         varchar,
    num_ejemplar varchar,
    id_usuario   varchar,
    fecha_antigua date,
    fecha_nueva  date,
    fecha_hora   timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
    usuario_sesion varchar NOT NULL DEFAULT CURRENT_USER
);


-- Trigger before: trg_validar_prestamo_negocio
-- Regla de negocio: impide registrar un prestamo si el usuario esta en
-- mora o ya alcanzo el maximo de 3 prestamos abiertos.
-- Se ejecuta antes del INSERT para rechazar temprano con mensaje claro.
-- No es un dato derivado ni intenta reaccionar al paso del tiempo.

CREATE OR REPLACE FUNCTION validar_prestamo_negocio()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    v_mora    boolean;
    v_abiertos integer;
BEGIN
    IF TG_OP = 'INSERT' THEN
        -- regla A: usuario no debe estar en mora
        SELECT usuario_tiene_mora(NEW."id_usuario") INTO v_mora;
        IF v_mora THEN
            RAISE EXCEPTION 'Rechazado por trigger: el usuario % tiene mora. No se permite un nuevo prestamo.', NEW."id_usuario";
        END IF;

        -- regla B: maximo 3 prestamos abiertos por usuario
        SELECT prestamos_abiertos_usuario(NEW."id_usuario") INTO v_abiertos;
        IF v_abiertos >= 3 THEN
            RAISE EXCEPTION 'Rechazado por trigger: el usuario % ya tiene % prestamos abiertos (maximo permitido: 3).', NEW."id_usuario", v_abiertos;
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validar_prestamo_negocio ON biblioteca.prestamo;
CREATE TRIGGER trg_validar_prestamo_negocio
    BEFORE INSERT ON biblioteca.prestamo
    FOR EACH ROW
    EXECUTE FUNCTION validar_prestamo_negocio();


-- trigger after: trg_auditar_cambios_prestamo
-- Mantiene un registro de auditoría (tabla auditoria_prestamo) cada vez
-- que se inserte, actualice o elimine un prestamo. Consulta antes y
-- despues se reflejan en fecha_antigua / fecha_nueva.

CREATE OR REPLACE FUNCTION auditar_cambios_prestamo()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        INSERT INTO biblioteca.auditoria_prestamo (
            accion, id_prestamo, ISBN, num_ejemplar, id_usuario, fecha_nueva
        ) VALUES (
            'INSERT', NEW."id_prestamo", NEW."ISBN", NEW."num_ejemplar",
            NEW."id_usuario", NEW."fecha_pactada"
        );
        RETURN NEW;

    ELSIF TG_OP = 'UPDATE' THEN
        INSERT INTO biblioteca.auditoria_prestamo (
            accion, id_prestamo, ISBN, num_ejemplar, id_usuario,
            fecha_antigua, fecha_nueva
        ) VALUES (
            'UPDATE', NEW."id_prestamo", NEW."ISBN", NEW."num_ejemplar",
            NEW."id_usuario", OLD."fecha_pactada", NEW."fecha_pactada"
        );
        RETURN NEW;

    ELSIF TG_OP = 'DELETE' THEN
        INSERT INTO biblioteca.auditoria_prestamo (
            accion, id_prestamo, ISBN, num_ejemplar, id_usuario, fecha_antigua
        ) VALUES (
            'DELETE', OLD."id_prestamo", OLD."ISBN", OLD."num_ejemplar",
            OLD."id_usuario", OLD."fecha_pactada"
        );
        RETURN OLD;
    END IF;
END;
$$;

DROP TRIGGER IF EXISTS trg_auditar_cambios_prestamo ON biblioteca.prestamo;
CREATE TRIGGER trg_auditar_cambios_prestamo
    AFTER INSERT OR UPDATE OR DELETE ON biblioteca.prestamo
    FOR EACH ROW
    EXECUTE FUNCTION auditar_cambios_prestamo();

-- =====================================================================
-- Procedimiento registrar_devolucion y 
-- Trigger de validación de condición física del ejemplar y rol del bibliotecario
-- =====================================================================

SET search_path TO biblioteca, public;

-- Procedimiento: registrar_devolucion
-- Cierra un préstamo abierto registrando su fecha real de devolución.
-- Reglas implementadas:
--   1. El préstamo debe existir.
--   2. El préstamo debe estar abierto (fecha_real IS NULL).
--   3. La fecha de devolución no puede ser anterior a la fecha de préstamo.
CREATE OR REPLACE PROCEDURE registrar_devolucion(
    p_id_prestamo varchar,
    p_fecha_real  date DEFAULT CURRENT_DATE
)
LANGUAGE plpgsql
AS $$
DECLARE
    v_fecha_prestamo date;
    v_fecha_pactada  date;
    v_fecha_real     date;
    v_dias_mora      integer;
BEGIN
    -- regla 1: verificar existencia y obtener datos del préstamo
    SELECT p."fecha_prestamo", p."fecha_pactada", p."fecha_real"
    INTO   v_fecha_prestamo, v_fecha_pactada, v_fecha_real
    FROM   biblioteca.prestamo p
    WHERE  p."id_prestamo" = p_id_prestamo;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'El préstamo % no existe en el sistema.', p_id_prestamo;
    END IF;

    -- regla 2: impedir devolver un préstamo ya cerrado
    IF v_fecha_real IS NOT NULL THEN
        RAISE EXCEPTION 'El préstamo % ya fue devuelto el %.', p_id_prestamo, v_fecha_real;
    END IF;

    -- regla 3: coherencia cronológica
    IF p_fecha_real < v_fecha_prestamo THEN
        RAISE EXCEPTION 'La fecha de devolución (%) no puede ser anterior a la fecha de préstamo (%).',
                        p_fecha_real, v_fecha_prestamo;
    END IF;

    UPDATE biblioteca.prestamo
    SET    "fecha_real" = p_fecha_real
    WHERE  "id_prestamo" = p_id_prestamo;

    v_dias_mora := GREATEST(0, p_fecha_real - v_fecha_pactada);

    IF v_dias_mora > 0 THEN
        RAISE NOTICE 'Devolución del préstamo % registrada el % (con % días de mora).',
                     p_id_prestamo, p_fecha_real, v_dias_mora;
    ELSE
        RAISE NOTICE 'Devolución del préstamo % registrada a tiempo el %.',
                     p_id_prestamo, p_fecha_real;
    END IF;
END;
$$;


-- Trigger BEFORE: trg_validar_condicion_y_rol_prestamo
-- Reglas de negocio (validación entre tablas que no cabe en un CHECK):
--   1. No se puede prestar un ejemplar en estado 'dañado' o 'en reparación'.
--   2. Solo un usuario con rol 'BIBLIO' o 'ADMIN' puede figurar como bibliotecario.
CREATE OR REPLACE FUNCTION validar_condicion_y_rol_prestamo()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
    v_estado_ejemplar varchar;
    v_rol_biblio      varchar;
BEGIN
    -- 1. Verificar condición física del ejemplar
    SELECT e."estado"
    INTO   v_estado_ejemplar
    FROM   biblioteca.ejemplar e
    WHERE  e."ISBN" = NEW."ISBN"
      AND  e."num_ejemplar" = NEW."num_ejemplar";

    IF FOUND AND v_estado_ejemplar NOT IN ('bueno', 'regular') THEN
        RAISE EXCEPTION 'Rechazado por trigger: el ejemplar (%, %) está en estado "%" y no puede prestarse.',
                        NEW."ISBN", NEW."num_ejemplar", v_estado_ejemplar;
    END IF;

    -- 2. Verificar que quien autoriza tenga rol de bibliotecario o administrador
    SELECT u."id_rol"
    INTO   v_rol_biblio
    FROM   biblioteca.usuario u
    WHERE  u."id_usuario" = NEW."id_bibliotecario";

    IF FOUND AND v_rol_biblio NOT IN ('BIBLIO', 'ADMIN') THEN
        RAISE EXCEPTION 'Rechazado por trigger: el usuario % tiene rol "%" y no está autorizado para registrar préstamos.',
                        NEW."id_bibliotecario", v_rol_biblio;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validar_condicion_y_rol_prestamo ON biblioteca.prestamo;
CREATE TRIGGER trg_validar_condicion_y_rol_prestamo
    BEFORE INSERT ON biblioteca.prestamo
    FOR EACH ROW
    EXECUTE FUNCTION validar_condicion_y_rol_prestamo();
