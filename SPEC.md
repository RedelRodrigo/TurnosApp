# SPEC.md — Sistema de Turnos Multi-Negocio

## 1. Visión General y Objetivo

Aplicación web full-stack para la gestión de turnos y reservas orientada a comercios y profesionales (peluquerías, consultorios, talleres, complejos deportivos).

- **Objetivo técnico:** Construir un sistema desplegable por fases con arquitectura limpia, tipado estricto de extremo a extremo, aislamiento multi-tenant y prácticas de seguridad defensiva integradas desde el inicio.
- **Problema de negocio:** Eliminar la coordinación manual, prevenir dobles reservas concurrentes y garantizar que cada negocio y cliente acceda únicamente a sus propios datos.

---

## 2. Stack Tecnológico y Convenciones

- **Runtime & Gestor de Paquetes:** Bun (`bun workspaces`, `bun test`).
- **Frontend (`apps/web`):** React + TypeScript + Tailwind CSS + TanStack Query.
- **Backend (`apps/api`):** Express 5 + TypeScript.
- **Base de Datos:** PostgreSQL 16 (Docker Compose) + ORM (Drizzle ORM o Prisma).
- **Contratos Compartidos (`packages/shared`):** Esquemas de validación Zod y tipos inferidos compartidos entre frontend y backend.
- **Calidad de Código:** Biome (linting y formateo estrictos, sin puntos y coma) + TypeScript en modo `strict`.
- **CI/CD:** GitHub Actions (lint, typecheck y tests en cada push/PR).

---

## 3. Estructura del Monorepo

```text
turnos/
├── .github/
│   └── workflows/
│       └── ci.yml            # Pipeline de verificación (lint, typecheck, test)
├── apps/
│   ├── web/                  # Cliente SPA (React + TS + Tailwind + TanStack Query)
│   └── api/                  # Servidor REST (Express 5 + TS)
├── packages/
│   └── shared/               # Esquemas Zod, constantes de roles y tipos compartidos
├── docker-compose.yml        # Servicio PostgreSQL para desarrollo local
├── package.json              # Workspaces y scripts globales de Bun
├── biome.json                # Reglas de formato y linting del monorepo
├── SPEC.md                   # Fuente de verdad técnica (este archivo)
└── README.md                 # Documentación pública, capturas y sección de Seguridad
```

---

## 4. Modelo de Datos Relacional

### 4.1. `users`
- `id`: UUID (PK)
- `email`: VARCHAR (Unique, Not Null)
- `password_hash`: TEXT (Not Null, Argon2id)
- `full_name`: VARCHAR (Not Null)
- `phone`: VARCHAR (Nullable)
- `created_at`: TIMESTAMPTZ (Default `now()`)

### 4.2. `sessions`
Permite revocación inmediata en logout y control de sesiones activas.
- `id`: UUID (PK)
- `user_id`: UUID (FK -> `users.id`, Not Null, On Delete Cascade)
- `token_hash`: TEXT (Unique, Not Null)
- `expires_at`: TIMESTAMPTZ (Not Null)
- `created_at`: TIMESTAMPTZ (Default `now()`)

### 4.3. `businesses`
- `id`: UUID (PK)
- `owner_id`: UUID (FK -> `users.id`, Not Null)
- `name`: VARCHAR (Not Null)
- `slug`: VARCHAR (Unique, Not Null — identificador público para URL de reservas)
- `timezone`: VARCHAR (Default `'America/Argentina/Buenos_Aires'`)
- `created_at`: TIMESTAMPTZ (Default `now()`)

### 4.4. `business_members`
Relación N:M entre usuarios y negocios con rol asignado.
- `id`: UUID (PK)
- `business_id`: UUID (FK -> `businesses.id`, Not Null)
- `user_id`: UUID (FK -> `users.id`, Not Null)
- `role`: ENUM (`'OWNER'`, `'STAFF'`, Not Null)
- **Restricción:** `UNIQUE (business_id, user_id)`

### 4.5. `services`
- `id`: UUID (PK)
- `business_id`: UUID (FK -> `businesses.id`, Not Null)
- `name`: VARCHAR (Not Null)
- `duration_minutes`: INTEGER (Not Null, `> 0`)
- `price_cents`: INTEGER (Not Null, `>= 0`)
- `is_active`: BOOLEAN (Default `true`)

### 4.6. `schedules`
Disponibilidad semanal recurrente por negocio o profesional.
- `id`: UUID (PK)
- `business_id`: UUID (FK -> `businesses.id`, Not Null)
- `staff_id`: UUID (FK -> `business_members.id`, Nullable)
- `day_of_week`: SMALLINT (0 = Domingo a 6 = Sábado)
- `start_time`: TIME (Not Null)
- `end_time`: TIME (Not Null)

### 4.7. `appointments`
- `id`: UUID (PK)
- `business_id`: UUID (FK -> `businesses.id`, Not Null)
- `service_id`: UUID (FK -> `services.id`, Not Null)
- `staff_id`: UUID (FK -> `business_members.id`, Not Null)
- `client_id`: UUID (FK -> `users.id`, Not Null)
- `starts_at`: TIMESTAMPTZ (Not Null)
- `ends_at`: TIMESTAMPTZ (Not Null)
- `status`: ENUM (`'CONFIRMED'`, `'CANCELLED'`, `'COMPLETED'`, Default `'CONFIRMED'`)
- `created_at`: TIMESTAMPTZ (Default `now()`)
- **Regla crítica de integridad:** La creación de turnos debe ejecutarse dentro de una transacción con bloqueo de concurrencia y/o restricción de exclusión temporal en PostgreSQL para impedir solapamientos en el mismo `staff_id` cuando `status = 'CONFIRMED'`.

---

## 5. Arquitectura de Seguridad

1. **Autenticación y Sesiones:**
   - Hashing de contraseñas mediante `Bun.password.hash()` (Argon2id).
   - ID de sesión aleatorio almacenado como hash en la tabla `sessions` y enviado al cliente exclusivamente en una cookie `httpOnly`, `Secure` (producción) y `SameSite=Lax`.
2. **Autorización y Aislamiento (Multi-Tenant / Prevención de IDOR):**
   - Toda ruta privada exige middleware de autenticación (`requireAuth`).
   - Toda operación sobre recursos de un negocio exige validar pertenencia y rol en `business_members` (`requireBusinessRole`).
   - Un cliente (`CLIENT`) solo puede consultar o cancelar turnos donde `client_id === req.user.id`.
3. **Validación de Entradas:**
   - Prohibido confiar en `req.body`, `req.params` o `req.query` sin parseo previo mediante esquemas Zod importados desde `@turnos/shared`.
4. **Hardening HTTP:**
   - `helmet` habilitado en toda la API.
   - `cors` restringido estrictamente a `process.env.FRONTEND_URL` con `credentials: true`.
   - `express-rate-limit` aplicado en `/auth/login`, `/auth/register` y `POST /appointments`.
   - Manejo centralizado de errores que nunca expone stack traces ni detalles internos de PostgreSQL al cliente.

---

## 6. Hoja de Ruta por Fases (Desplegables)

### Fase 1: Base e Infraestructura
- Inicializar monorepo con Bun workspaces (`apps/api`, `apps/web`, `packages/shared`).
- Configurar `docker-compose.yml` con PostgreSQL 16 y archivo `.env.example`.
- Levantar servidor Express 5 en `apps/api` con `helmet`, `cors` y endpoint `GET /health` que verifique conectividad real con PostgreSQL (`SELECT 1`).
- Configurar ORM y ejecutar primera migración inicial.
- Configurar workflow básico en `.github/workflows/ci.yml`.

### Fase 2: Autenticación y Contratos Compartidos
- Definir esquemas Zod (`RegisterSchema`, `LoginSchema`, `UserResponseSchema`) en `packages/shared`.
- Implementar endpoints `POST /auth/register`, `POST /auth/login`, `POST /auth/logout` y `GET /auth/me`.
- Configurar rate limiting en endpoints de autenticación y tests de integración con `bun test` + `supertest`.

### Fase 3: Núcleo del Negocio y Concurrencia
- Implementar CRUD de negocios, servicios y franjas horarias (`schedules`).
- Desarrollar cálculo de disponibilidad (slots libres descontando turnos confirmados).
- Implementar `POST /appointments` dentro de transacción atómica resistente a condiciones de carrera.
- Escribir tests de concurrencia simulando reservas simultáneas al mismo horario.

### Fase 4: Roles, Paneles y Aislamiento
- Implementar middlewares de autorización por rol (`OWNER`, `STAFF`, `CLIENT`).
- Construir vistas diferenciadas en `apps/web` usando React, Tailwind y TanStack Query.
- Auditar y testear intentos de acceso cruzado entre negocios y entre clientes (pruebas de IDOR).

### Fase 5: Pulido, Auditoría y Despliegue
- Implementar envío de emails de confirmación y cancelación de turnos.
- Completar cobertura de tests críticos en backend.
- Redactar `README.md` con arquitectura, capturas de pantalla y sección dedicada a **Seguridad**.
- Desplegar aplicación y base de datos en producción.

---

## 7. Protocolo de Trabajo con IA (`Pedir → Auditar → Testear`)

1. **Pedir:** Solicitar una única micro-tarea por vez referenciando las reglas de este `SPEC.md`.
2. **Auditar:** Leer cada línea generada, verificar versiones actuales (Express 5, Bun nativo), buscar edge cases y cuestionar posibles huecos de autorización o fuga de datos.
3. **Testear:** Validar el comportamiento mediante tests automatizados (`bun test`) y pruebas manuales de fallo controlado antes de hacer commit.