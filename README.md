# Kathir Travels API

NestJS modular monolith for guest bookings, dispatch, trips, driver operations, payments, notifications, RBAC, reporting, and support. API routes use `/api/v1`; OpenAPI is served at `/api/docs`.

## Run locally (PowerShell)

1. Start PostgreSQL/PostGIS and Redis from this directory:

   ```powershell
   docker compose up -d
   ```

2. Create a local environment file and replace the development OTP secret and admin phone:

   ```powershell
   Copy-Item .env.example .env
   ```

   Set `OTP_PEPPER` to a random secret of at least 32 bytes. Set `SEED_ADMIN_PHONE` to the administrator's registered E.164 mobile number. Configure SMS, Google Routes, and Razorpay values as needed. Do not commit `.env`.

3. Install, migrate, generate Prisma Client, and seed the first admin and permission catalog:

   ```powershell
   npm install
   npm run prisma:generate
   npm run prisma:deploy
   npm run prisma:seed
   ```

4. Start the API:

   ```powershell
   npm run start:dev
   ```

   Health checks: `http://localhost:4000/api/v1/health` and `/api/v1/health/ready`. Swagger: `http://localhost:4000/api/docs`.

The route estimator requires `GOOGLE_ROUTES_API_KEY` and uses Google Geocoding and Routes to calculate a real route. Fare quotes return a service unavailable response until the key is configured; the backend never substitutes a fabricated distance or coordinate.

Before accepting bookings, add active `FareRule` records for the trip type and vehicle categories you offer through `/api/v1/admin/pricing/rules`. Quote creation returns a validation error when no matching rule is active.

## Verify

```powershell
npm run build
npm test
npm run test:e2e
```

Unit tests use mocked data services. The health e2e suite runs an in-memory Nest app and does not require a running database.

## Initial admin and access control

There is no public admin or driver registration route. Seed the admin from environment values, then add approved staff and drivers through controlled operations or a private provisioning workflow. OTP delivery must be connected to an SMS provider before production use. The notification worker expects a configured HTTP endpoint accepting `{to,senderId,template,variables}`; adapt that provider adapter to the selected SMS vendor.

Permissions are stored in the database and checked on protected operations. The seed creates the admin role and a starter permission set. Add role bindings through `/api/v1/admin/rbac/bindings` and permission sets through `/api/v1/admin/rbac/roles/:id/permissions`.

## Core route groups

- `POST /api/v1/auth/otp`, `POST /api/v1/auth/otp/verify`: customer booking and lookup OTP grants.
- `POST /api/v1/fares/estimate`: short-lived centralized fare quote.
- `POST /api/v1/bookings` with `Idempotency-Key`: verified guest booking.
- `POST /api/v1/bookings/:reference`: private booking retrieval; requires lookup OTP grant.
- `/api/v1/driver/*`: driver dashboard, availability, authenticated GPS, assigned trip actions.
- `/api/v1/admin/*`: dashboard, bookings, dispatch assignment, drivers, fleet, pricing, finance, RBAC, and reports.
- `/api/v1/payments/*`: Razorpay order, checkout verification, signed webhook, and authorized refund.
- `/api/v1/support/*`: public support intake and permission-checked ticket management.
- Socket.IO namespace `/ops`: authenticated driver/admin rooms and OTP-authorized customer tracking rooms.

## Runtime configuration

`DATABASE_URL`, `REDIS_URL`, cookie/session settings, OTP settings, SMS provider values, `GOOGLE_ROUTES_API_KEY`, and Razorpay credentials are read from the environment. Razorpay webhooks must be configured with `RAZORPAY_WEBHOOK_SECRET`. Payment checkout is not enabled unless gateway keys are supplied. Keep production secrets in a secret manager and serve only over HTTPS.

The initial migration enables PostGIS and creates the GiST index used for driver proximity searches. Run migrations before starting application workers.
