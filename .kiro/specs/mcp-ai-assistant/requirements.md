# Requirements Document

## Introduction

Este documento define los requerimientos para un asistente de IA full-stack que utiliza el Model Context Protocol (MCP). El sistema permite a los usuarios interactuar con un chat inteligente que puede ejecutar herramientas de gestión de tareas a través de un servidor MCP. La arquitectura se compone de un frontend React/Next.js, un backend Node.js que actúa como cliente MCP con integración LLM, un servidor MCP que expone herramientas de tareas, y una única API REST personalizada con base de datos que gestiona el dominio de tareas. No se utilizan APIs externas de terceros.

## Architecture Overview

```
Frontend (React/Next.js) → Backend (Node.js: MCP Client + LLM) → [HTTP POST /mcp] → MCP Server (servicio HTTP independiente, tools: create_task, list_tasks, complete_task) → Custom API (solo tareas) → Database (solo tareas)
```

Flujo de comunicación:
1. Usuario escribe mensaje en Chat_UI
2. Chat_UI envía mensaje al Backend (HTTP POST)
3. Backend envía mensaje al LLM con historial y lista de tools
4. LLM decide si necesita herramienta
   - NO: LLM genera respuesta de texto → Backend → Chat_UI
   - SÍ: LLM retorna tool_call → Backend ejecuta via MCP_Client
5. MCP_Client envía solicitud HTTP POST al MCP_Server (Streamable HTTP transport, endpoint /mcp)
6. MCP_Server invoca la Custom_API (HTTP request)
7. Custom_API ejecuta operación en Database (operaciones de tareas)
8. Resultado regresa: Database → Custom_API → MCP_Server → Backend
9. Backend envía resultado al LLM para generar respuesta final
10. Respuesta final → Chat_UI

Nota: El MCP_Server se ejecuta como un servicio HTTP independiente (no es un proceso hijo del Backend). Escucha en su propio puerto y expone un endpoint POST /mcp para recibir solicitudes JSON-RPC 2.0.

## Glossary

- **Chat_UI**: Interfaz de usuario basada en React/Next.js que permite al usuario enviar mensajes y recibir respuestas del asistente
- **Backend**: Servicio Node.js que actúa como cliente MCP, recibe mensajes del usuario, los envía al LLM y orquesta la ejecución de herramientas
- **MCP_Server**: Servicio HTTP independiente que implementa el Model Context Protocol y expone herramientas ejecutables (create_task, list_tasks, complete_task) a través de un endpoint POST /mcp usando Streamable HTTP transport
- **MCP_Client**: Componente dentro del Backend que se comunica con el MCP_Server usando el protocolo MCP
- **LLM**: Modelo de lenguaje grande Grok (xAI) que procesa mensajes del usuario y decide qué herramientas invocar
- **MCP_Protocol**: Protocolo de comunicación entre el MCP_Client y el MCP_Server (Streamable HTTP — JSON-RPC 2.0 sobre HTTP POST a /mcp)
- **Tool**: Función expuesta por el MCP_Server que puede ser invocada por el LLM para realizar acciones
- **Custom_API**: API REST del proyecto, un único servicio Node.js/Express con base de datos local que expone endpoints de tareas (POST /tasks, GET /tasks, PATCH /tasks/:id). El MCP_Server consume esta API para ejecutar acciones
- **Database**: Base de datos persistente (SQLite o PostgreSQL) que almacena tareas en un esquema gestionado por la Custom_API
- **Session**: Contexto de conversación entre un usuario y el asistente que mantiene el historial de mensajes
- **Tool_Call**: Invocación de una herramienta específica decidida por el LLM con parámetros extraídos del mensaje del usuario

## Requirements

### Requirement 1: Interfaz de Chat

**User Story:** Como usuario, quiero una interfaz de chat intuitiva, para poder comunicarme con el asistente de IA y ver las respuestas en tiempo real.

#### Acceptance Criteria

1. THE Chat_UI SHALL renderizar un campo de entrada de texto y un botón de envío para que el usuario escriba mensajes
2. WHEN el usuario envía un mensaje, THE Chat_UI SHALL mostrar el mensaje del usuario en el historial de conversación inmediatamente
3. WHEN el Backend envía una respuesta, THE Chat_UI SHALL mostrar la respuesta del asistente en el historial de conversación
4. WHILE el Backend procesa una solicitud, THE Chat_UI SHALL mostrar un indicador de carga visible al usuario
5. THE Chat_UI SHALL mostrar el historial completo de mensajes de la sesión actual en orden cronológico
6. WHEN el usuario envía un mensaje vacío, THE Chat_UI SHALL impedir el envío y mantener el foco en el campo de entrada

### Requirement 2: Comunicación Frontend-Backend

**User Story:** Como usuario, quiero que mis mensajes lleguen al backend de forma confiable, para que el asistente procese mis solicitudes sin pérdida de información.

#### Acceptance Criteria

1. WHEN el usuario envía un mensaje, THE Chat_UI SHALL transmitir el mensaje al Backend mediante una solicitud HTTP POST al endpoint /api/chat
2. THE Backend SHALL exponer un endpoint POST /api/chat que acepte un objeto JSON con el campo "message" de tipo string
3. WHEN el Backend recibe un mensaje, THE Backend SHALL responder con un acknowledgment dentro de 2 segundos
4. IF la conexión entre Chat_UI y Backend falla, THEN THE Chat_UI SHALL mostrar un mensaje de error al usuario indicando el problema de conexión
5. THE Backend SHALL soportar streaming de respuestas parciales al Chat_UI para que el usuario vea la respuesta generándose progresivamente

### Requirement 3: Orquestación LLM y Decisión de Herramientas

**User Story:** Como usuario, quiero que el asistente entienda mi intención y decida automáticamente qué acción tomar, para no tener que especificar manualmente qué herramienta usar.

#### Acceptance Criteria

1. WHEN el Backend recibe un mensaje del usuario, THE Backend SHALL enviar el mensaje al LLM junto con la lista de herramientas disponibles descubiertas del MCP_Server
2. WHEN el LLM determina que se requiere una Tool_Call, THE Backend SHALL extraer el nombre de la herramienta y los parámetros de la respuesta del LLM
3. WHEN el LLM determina que no se requiere ninguna Tool_Call, THE Backend SHALL devolver la respuesta de texto del LLM directamente al Chat_UI
4. THE Backend SHALL mantener el historial de la Session para proporcionar contexto al LLM en cada invocación
5. IF el LLM retorna una respuesta con formato inválido, THEN THE Backend SHALL registrar el error y devolver un mensaje genérico de error al usuario

### Requirement 4: Comunicación MCP_Client - MCP_Server

**User Story:** Como desarrollador, quiero que el Backend se comunique con el MCP Server mediante el protocolo MCP, para que las herramientas se descubran y ejecuten de forma estandarizada.

#### Acceptance Criteria

1. WHEN el Backend se inicia, THE MCP_Client SHALL establecer una conexión con el MCP_Server mediante MCP_Protocol (Streamable HTTP — HTTP POST a la URL configurada en MCP_SERVER_URL)
2. WHEN la conexión se establece, THE MCP_Client SHALL solicitar la lista de herramientas disponibles al MCP_Server
3. WHEN el Backend necesita ejecutar una Tool_Call, THE MCP_Client SHALL enviar la solicitud al MCP_Server con el nombre de la herramienta y los parámetros en formato JSON
4. WHEN el MCP_Server retorna el resultado de una Tool_Call, THE Backend SHALL incorporar el resultado en el contexto del LLM para generar la respuesta final al usuario
5. IF la conexión con el MCP_Server se pierde, THEN THE MCP_Client SHALL intentar reconectar hasta 3 veces con intervalos de 5 segundos entre cada intento
6. IF la reconexión falla después de 3 intentos, THEN THE Backend SHALL registrar el error y notificar al usuario que las herramientas no están disponibles temporalmente

### Requirement 5: MCP Server - Herramientas de Gestión de Tareas

**User Story:** Como usuario, quiero poder crear, listar y completar tareas a través del chat, para gestionar mi trabajo sin salir de la conversación.

#### Acceptance Criteria

1. THE MCP_Server SHALL exponer una herramienta "create_task" que acepte un título como parámetro obligatorio y una descripción como parámetro opcional
2. WHEN la herramienta "create_task" es invocada, THE MCP_Server SHALL enviar una solicitud POST a la Custom_API en /tasks y retornar el identificador de la tarea creada
3. THE MCP_Server SHALL exponer una herramienta "list_tasks" que no requiera parámetros obligatorios
4. WHEN la herramienta "list_tasks" es invocada, THE MCP_Server SHALL enviar una solicitud GET a la Custom_API en /tasks y retornar la lista de tareas con su título, estado y fecha de creación
5. THE MCP_Server SHALL exponer una herramienta "complete_task" que acepte el identificador de la tarea como parámetro obligatorio
6. WHEN la herramienta "complete_task" es invocada, THE MCP_Server SHALL enviar una solicitud PATCH a la Custom_API en /tasks/:id y retornar confirmación del cambio de estado
7. IF la Custom_API retorna un error en las operaciones de tareas, THEN THE MCP_Server SHALL retornar un mensaje de error descriptivo indicando la causa del fallo

### Requirement 6: Definición de Herramientas MCP

**User Story:** Como desarrollador, quiero que las herramientas se definan de forma estandarizada en el MCP Server, para que el MCP_Client pueda descubrirlas y describirlas al LLM automáticamente.

#### Acceptance Criteria

1. THE MCP_Server SHALL definir cada Tool con un nombre único, una descripción en lenguaje natural y un esquema JSON de parámetros de entrada
2. WHEN el MCP_Client solicita la lista de herramientas, THE MCP_Server SHALL retornar todas las herramientas registradas con su nombre, descripción y esquema de parámetros
3. THE MCP_Server SHALL validar los parámetros recibidos contra el esquema JSON definido antes de ejecutar la herramienta
4. IF los parámetros no cumplen con el esquema JSON, THEN THE MCP_Server SHALL retornar un error de validación con los detalles de los campos inválidos

### Requirement 7: Manejo de Errores y Resiliencia

**User Story:** Como usuario, quiero que el sistema maneje errores de forma transparente, para entender qué salió mal y poder reintentar si es necesario.

#### Acceptance Criteria

1. IF una Tool_Call falla durante la ejecución, THEN THE Backend SHALL informar al LLM del error para que genere una respuesta explicativa al usuario
2. IF el LLM no está disponible, THEN THE Backend SHALL retornar un mensaje al Chat_UI indicando que el servicio de asistente no está disponible temporalmente
3. THE Backend SHALL registrar todas las Tool_Call con su resultado (éxito o error) incluyendo timestamp, nombre de herramienta y duración de ejecución
4. IF una solicitud al Backend excede 30 segundos de procesamiento, THEN THE Backend SHALL cancelar la operación y notificar al usuario del timeout

### Requirement 8: Custom REST API con Base de Datos

**User Story:** Como desarrollador, quiero una API REST propia con base de datos local que gestione el dominio de tareas, para que el MCP Server consuma un único endpoint base sin depender de servicios externos de terceros.

#### Acceptance Criteria

1. THE Custom_API SHALL ejecutarse como un único servicio Node.js/Express en un solo proceso y un solo puerto
2. THE Custom_API SHALL exponer todos los endpoints bajo una misma URL base
3. THE Custom_API SHALL exponer endpoints RESTful para gestión de tareas: POST /tasks, GET /tasks, PATCH /tasks/:id
4. THE Custom_API SHALL almacenar todos los datos de tareas en una sola instancia de base de datos persistente (SQLite o PostgreSQL)
5. WHEN se recibe un POST /tasks con un título válido, THE Custom_API SHALL crear la tarea con estado "pending", timestamp de creación y retornar el objeto creado con código HTTP 201
6. WHEN se recibe un GET /tasks, THE Custom_API SHALL retornar todas las tareas ordenadas por fecha de creación descendente
7. WHEN se recibe un PATCH /tasks/:id con estado "completed", THE Custom_API SHALL actualizar el estado de la tarea y registrar el timestamp de completitud
8. IF se recibe un PATCH /tasks/:id con un identificador inexistente, THEN THE Custom_API SHALL retornar un código HTTP 404 con mensaje descriptivo
9. IF se recibe una solicitud con body JSON malformado, THEN THE Custom_API SHALL retornar un código HTTP 400 con detalles del error de parsing
10. THE Custom_API SHALL exponer un endpoint GET /health que retorne el estado del servicio y la conectividad con la Database

### Requirement 9: Configuración y Variables de Entorno

**User Story:** Como desarrollador, quiero que todas las credenciales y configuraciones se manejen mediante variables de entorno, para mantener la seguridad y facilitar el despliegue.

#### Acceptance Criteria

1. THE Backend SHALL leer la clave de API del LLM exclusivamente desde variables de entorno
2. THE Backend SHALL leer la URL de conexión al MCP_Server exclusivamente desde la variable de entorno MCP_SERVER_URL (e.g., http://localhost:3003/mcp)
3. THE MCP_Server SHALL leer la URL base de la Custom_API exclusivamente desde variables de entorno
4. THE MCP_Server SHALL leer su puerto de escucha desde la variable de entorno MCP_SERVER_PORT (por defecto 3003)
5. THE Custom_API SHALL leer la cadena de conexión a la Database exclusivamente desde variables de entorno
6. IF una variable de entorno requerida no está definida al iniciar un servicio, THEN el servicio SHALL registrar un error descriptivo y detener el inicio
7. THE proyecto SHALL incluir un archivo .env.example en la raíz documentando todas las variables de entorno requeridas con descripciones

### Requirement 10: Estructura del Proyecto y Ejecución

**User Story:** Como desarrollador, quiero una estructura de proyecto clara y organizada, para poder entender, mantener y ejecutar todos los componentes fácilmente.

#### Acceptance Criteria

1. THE proyecto SHALL organizar el código en carpetas separadas para cada componente: frontend/, backend/, mcp-server/, api/
2. THE proyecto SHALL incluir un archivo README.md en la raíz con instrucciones de instalación y ejecución de todos los componentes
3. THE proyecto SHALL incluir un archivo package.json (o equivalente) en cada componente con scripts para instalar dependencias y ejecutar el servicio
4. THE Custom_API SHALL residir en la carpeta api/ como un único servicio que gestiona el dominio de tareas desde un solo punto de entrada
5. THE Custom_API SHALL incluir un mecanismo de migración o inicialización automática del esquema de la Database al primer inicio
6. WHEN el desarrollador ejecuta el comando de inicio de la Custom_API, THE Custom_API SHALL crear la tabla de tareas si no existe en la Database
