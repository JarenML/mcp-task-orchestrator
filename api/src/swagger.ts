import { Application } from 'express';
import swaggerUi from 'swagger-ui-express';

const swaggerDocument = {
  openapi: '3.0.3',
  info: {
    title: 'MCP AI Assistant - Task API',
    description: 'REST API para gestión de tareas. Consumida por el MCP Server para ejecutar herramientas de task management.',
    version: '1.0.0',
    contact: {
      name: 'Agentic System',
    },
  },
  servers: [
    {
      url: 'http://localhost:3002',
      description: 'Desarrollo local',
    },
  ],
  paths: {
    '/tasks': {
      post: {
        summary: 'Crear una tarea',
        description: 'Crea una nueva tarea con título obligatorio y descripción opcional.',
        tags: ['Tasks'],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/CreateTaskRequest',
              },
              examples: {
                'solo-titulo': {
                  summary: 'Solo título',
                  value: { title: 'Comprar leche' },
                },
                'con-descripcion': {
                  summary: 'Con descripción',
                  value: { title: 'Comprar leche', description: 'En el supermercado de la esquina' },
                },
              },
            },
          },
        },
        responses: {
          '201': {
            description: 'Tarea creada exitosamente',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/Task',
                },
              },
            },
          },
          '400': {
            description: 'Error de validación',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/ValidationError',
                },
              },
            },
          },
        },
      },
      get: {
        summary: 'Listar todas las tareas',
        description: 'Retorna todas las tareas ordenadas por fecha de creación descendente (más recientes primero).',
        tags: ['Tasks'],
        responses: {
          '200': {
            description: 'Lista de tareas',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    tasks: {
                      type: 'array',
                      items: {
                        $ref: '#/components/schemas/Task',
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/tasks/{id}': {
      patch: {
        summary: 'Completar una tarea',
        description: 'Marca una tarea como completada. Solo acepta el estado "completed".',
        tags: ['Tasks'],
        parameters: [
          {
            name: 'id',
            in: 'path',
            required: true,
            description: 'UUID de la tarea',
            schema: {
              type: 'string',
              format: 'uuid',
            },
          },
        ],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                $ref: '#/components/schemas/UpdateTaskRequest',
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Tarea completada exitosamente',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/Task',
                },
              },
            },
          },
          '400': {
            description: 'Error de validación',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/ValidationError',
                },
              },
            },
          },
          '404': {
            description: 'Tarea no encontrada',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/ErrorResponse',
                },
              },
            },
          },
        },
      },
    },
    '/health': {
      get: {
        summary: 'Health check',
        description: 'Retorna el estado del servicio y la conectividad con la base de datos.',
        tags: ['System'],
        responses: {
          '200': {
            description: 'Estado del servicio',
            content: {
              'application/json': {
                schema: {
                  $ref: '#/components/schemas/HealthResponse',
                },
              },
            },
          },
        },
      },
    },
  },
  components: {
    schemas: {
      CreateTaskRequest: {
        type: 'object',
        required: ['title'],
        properties: {
          title: {
            type: 'string',
            minLength: 1,
            maxLength: 255,
            description: 'Título de la tarea (1-255 caracteres)',
            example: 'Comprar leche',
          },
          description: {
            type: 'string',
            description: 'Descripción opcional de la tarea',
            example: 'En el supermercado de la esquina',
          },
        },
      },
      UpdateTaskRequest: {
        type: 'object',
        required: ['status'],
        properties: {
          status: {
            type: 'string',
            enum: ['completed'],
            description: 'Nuevo estado de la tarea (solo "completed")',
          },
        },
      },
      Task: {
        type: 'object',
        properties: {
          id: {
            type: 'string',
            format: 'uuid',
            description: 'Identificador único de la tarea',
            example: '550e8400-e29b-41d4-a716-446655440000',
          },
          title: {
            type: 'string',
            description: 'Título de la tarea',
            example: 'Comprar leche',
          },
          description: {
            type: 'string',
            nullable: true,
            description: 'Descripción de la tarea',
            example: 'En el supermercado de la esquina',
          },
          status: {
            type: 'string',
            enum: ['pending', 'completed'],
            description: 'Estado actual de la tarea',
            example: 'pending',
          },
          createdAt: {
            type: 'string',
            format: 'date-time',
            description: 'Fecha de creación (ISO 8601)',
            example: '2024-01-15T10:30:00.000Z',
          },
          completedAt: {
            type: 'string',
            format: 'date-time',
            nullable: true,
            description: 'Fecha de completitud (ISO 8601), null si está pendiente',
            example: null,
          },
        },
      },
      HealthResponse: {
        type: 'object',
        properties: {
          status: {
            type: 'string',
            enum: ['ok', 'error'],
            example: 'ok',
          },
          database: {
            type: 'string',
            enum: ['connected', 'disconnected'],
            example: 'connected',
          },
          timestamp: {
            type: 'string',
            format: 'date-time',
            example: '2024-01-15T10:30:00.000Z',
          },
        },
      },
      ValidationError: {
        type: 'object',
        properties: {
          error: {
            type: 'string',
            example: 'Validation failed',
          },
          details: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                field: {
                  type: 'string',
                  example: 'title',
                },
                message: {
                  type: 'string',
                  example: 'Title is required and must be at least 1 character',
                },
              },
            },
          },
        },
      },
      ErrorResponse: {
        type: 'object',
        properties: {
          error: {
            type: 'string',
            example: 'Task not found',
          },
          details: {
            type: 'string',
            example: 'No task found with id: 550e8400-e29b-41d4-a716-446655440000',
          },
        },
      },
    },
  },
};

/**
 * Mounts Swagger UI at /docs on the given Express app.
 */
export function setupSwagger(app: Application): void {
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument, {
    customCss: '.swagger-ui .topbar { display: none }',
    customSiteTitle: 'Task API - Documentación',
  }));

  // Also expose raw OpenAPI JSON at /docs.json
  app.get('/docs.json', (_req, res) => {
    res.json(swaggerDocument);
  });
}
