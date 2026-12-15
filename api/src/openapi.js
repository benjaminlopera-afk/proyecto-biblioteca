// Documentación OpenAPI 3: swagger-jsdoc arma el documento a partir de esta
// definición general y de los comentarios @openapi de cada ruta. Scalar
// (en app.js) lo muestra como una página interactiva en /docs.
import swaggerJsdoc from 'swagger-jsdoc';

const opciones = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'API REST - Sistema de Gestión de Biblioteca (Grupo 05)',
      version: '1.0.0',
      description: 'API REST del Hito 5 con control de acceso basado en roles de PostgreSQL (g05_*), contraseñas con bcrypt y consultas parametrizadas.',
    },
    servers: [
      { url: 'http://localhost:3000', description: 'Servidor local Docker' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'Token',
        },
      },
      responses: {
        Invalido: {
          description: 'Datos mal formados o parámetros inválidos (400)',
        },
        NoAutenticado: {
          description: 'Token faltante o sesión inválida (401)',
        },
        Prohibido: {
          description: 'El perfil autenticado no tiene permisos para esta operación (403)',
        },
        NoEncontrado: {
          description: 'Recurso no encontrado (404)',
        },
        Conflicto: {
          description: 'Violación de llave única o referencia (409)',
        },
        ReglaNegocio: {
          description: 'Regla de negocio violada en la base de datos (422)',
        },
      },
    },
    security: [{ bearerAuth: [] }],
  },
  apis: ['./src/auth.js', './src/rutas/*.js'],
};

export const especificacion = swaggerJsdoc(opciones);