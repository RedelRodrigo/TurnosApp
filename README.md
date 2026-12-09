# Sistema de Turnos Multi-Negocio

Aplicación web full-stack para la gestión de turnos y reservas orientada a comercios y profesionales (peluquerías, consultorios, talleres, complejos deportivos), construida con arquitectura monorepo, tipado estricto de extremo a extremo y aislamiento multi-tenant.

## Arquitectura del Monorepo

```text
turnos/
├── .github/workflows/ci.yml   # Pipeline CI (Biome, TypeScript, Drizzle, Bun test)
├── apps/
│   ├── api/                   # Servidor REST (Express 5 + Drizzle ORM + PostgreSQL 16)
│   └── web/                   # SPA (React 19 + Vite + Tailwind CSS + TanStack Query)
├── packages/
│   └── shared/                # Contratos Zod y tipos compartidos (@turnos/shared)
├── docker-compose.yml         # PostgreSQL 16 local
└── SPEC.md                    # Especificación técnica
```

## Requisitos y Puesta en Marcha Local

1. **Levantar PostgreSQL 16:**
   ```bash
   docker compose up -d
   ```
2. **Configurar variables de entorno:**
   Copiar `.env.example` a `.env` en la raíz del proyecto.
3. **Instalar dependencias:**
   ```bash
   bun install
   ```
4. **Ejecutar migraciones de Drizzle:**
   ```bash
   bun run --filter @turnos/api db:migrate
   ```
5. **Levantar backend y frontend en desarrollo:**
   ```bash
   bun run --filter @turnos/api dev
   bun run --filter @turnos/web dev
   ```

## Scripts de Verificación

- `bun run lint` — Linting y formato estricto con Biome.
- `bun run typecheck` — Verificación de tipos TypeScript (`strict`) en todos los workspaces.
- `bun test` — Suite de tests de integración, concurrencia e IDOR.
- `bun run --filter @turnos/web build` — Compilación de producción del frontend.

## Seguridad

- **Autenticación y Sesiones:** Contraseñas hasheadas con **Argon2id** (`Bun.password.hash`). Los tokens de sesión aleatorios (256 bits) se almacenan como hash SHA-256 en la tabla `sessions` (permitiendo revocación inmediata en `/auth/logout`) y se envían exclusivamente mediante cookies `httpOnly`, `SameSite=Lax` y `Secure` en producción.
- **Prevención de Doble Reserva (Concurrencia):** La creación de turnos (`POST /appointments`) se ejecuta dentro de una transacción atómica en PostgreSQL con bloqueo pesimista por profesional (`SELECT ... FOR UPDATE`) respaldado por una restricción de exclusión temporal (`EXCLUDE USING gist` con `btree_gist`) sobre `(staff_id, tstzrange(starts_at, ends_at, '[)')) WHERE status = 'CONFIRMED'`.
- **Aislamiento Multi-Tenant y Prevención de IDOR:**
  - Todas las rutas privadas exigen `requireAuth`.
  - Las operaciones administrativas sobre un negocio exigen pertenencia y rol verificado en `business_members` mediante `requireBusinessRole("OWNER" | "STAFF")`.
  - Los clientes (`CLIENT`) solo pueden consultar o cancelar turnos donde `client_id === req.user.id`.
- **Validación y Hardening HTTP:**
  - Todas las entradas (`body`, `params`, `query`) se validan con esquemas Zod importados desde `@turnos/shared`.
  - `helmet`, `cors` restringido a `FRONTEND_URL` con `credentials: true`, `express-rate-limit` en autenticación y creación de turnos, y manejador centralizado de errores que nunca expone stack traces ni detalles internos de PostgreSQL.
