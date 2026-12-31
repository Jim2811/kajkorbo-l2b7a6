# Deploy Kajkorbo API on Render

This repository is a Node.js/TypeScript API. Its Render service should be a
**Web Service**, not a Static Site.

The repository includes a [`render.yaml`](./render.yaml) Blueprint. For a new
deployment, choose **New + > Blueprint**, connect this repository, and select
the `main` branch. The Blueprint provisions the web service and PostgreSQL
database. For an existing service, use the settings below.

## 1. Prepare credentials

The previously shared `.env` included credentials. Rotate every exposed
credential before deploying: database password/URL, JWT secret, Google client
secret, Redis password, SMTP password, Cloudinary API secret, Stripe secret
key, and Stripe webhook secret. Do not commit `.env` or paste secret values in
chat, source files, or public logs.

Use `.env.example` as the checklist for environment variables. Set actual
values in the Render dashboard under **Environment**.

## 2. Create the Render service

For an existing service, use these settings:

| Setting | Value |
|---|---|
| Runtime | Node |
| Root Directory | Leave blank (the repository root contains `package.json`) |
| Build Command | `npm ci --include=dev && npm run build && npm run db:migrate:deploy` |
| Start Command | `npm start` |
| Health Check Path | `/health` |

The build command generates the Prisma client, type-checks TypeScript, creates
`dist/server.js`, and applies committed Prisma migrations. On a paid Render
plan with a Pre-Deploy Command field, instead set Build Command to
`npm ci --include=dev && npm run build` and Pre-Deploy Command to
`npm run db:migrate:deploy`.

Do not set the Root Directory to the words `project root`. Leave it blank
unless the application is physically inside a subdirectory of the repository.

## 3. Configure the database

Create a Render PostgreSQL database or use an existing PostgreSQL provider.
Copy its **Internal Database URL** into the web service's `DATABASE_URL` when
the database is in the same Render region/account. Keep the database private;
do not include the URL in this document or commit it to Git.

The deployment command applies migrations with `prisma migrate deploy`. Do not
use `prisma migrate dev` or `prisma db push` against production.

## 4. Set service environment variables

Add these in the Render service **Environment** tab. Replace all example
values with real credentials; use Render's secret input for sensitive values.

### Required

| Variable | Value |
|---|---|
| `DATABASE_URL` | Production PostgreSQL connection URL |
| `JWT_SECRET` | New random secret of at least 32 characters; do not reuse the exposed value |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Rotated Google OAuth client secret |
| `SUPER_ADMIN_NAME` | Initial super-admin display name |
| `SUPER_ADMIN_EMAIL` | Initial super-admin email |
| `SUPER_ADMIN_PASS` | Strong initial super-admin password |
| `REDIS_URL` | TLS-enabled Redis connection URL (`rediss://...`) for OTP and session-token storage |
| `EMAIL_PROVIDER` | Set to `resend` for the Render Free deployment |
| `RESEND_API_KEY` | Resend API key stored as a secret |
| `EMAIL_FROM` | Sender on a domain verified with Resend, e.g. `Kajkorbo <noreply@example.com>` |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary cloud name |
| `CLOUDINARY_API_KEY` | Cloudinary API key |
| `CLOUDINARY_API_SECRET` | Rotated Cloudinary secret |
| `STRIPE_SECRET_KEY` | Stripe secret key for the selected mode |
| `STRIPE_WEBHOOK_SECRET` | Signing secret for the deployed webhook endpoint |
| `STRIPE_CHECKOUT_SUCCESS_URL` | Frontend URL to return to after successful checkout |
| `STRIPE_CHECKOUT_CANCEL_URL` | Frontend URL to return to after cancelled checkout |

### Optional seed accounts

These are only needed when running `npm run db:seed`; they are not required
for normal server startup. See [SEEDING.md](./SEEDING.md) for all variables and
the safe seeding behavior.

| Variable | Value |
|---|---|
| `SEED_ORG_OWNER_NAME`, `SEED_ORG_OWNER_EMAIL`, `SEED_ORG_OWNER_PASS` | Seed organization-owner account |
| `SEED_ORG_NAME`, `SEED_ORG_EMAIL` | Organization linked to the seeded owner |
| `SEED_USER_NAME`, `SEED_USER_EMAIL`, `SEED_USER_PASS` | Seed regular-user account |

### Recommended/optional

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `FRONTEND_URLS` | Exact frontend origins, comma-separated, no trailing slash |
| `JWT_ACCESS_EXPIRES_IN` | Defaults to `1d` |
| `JWT_REFRESH_EXPIRES_IN` | Defaults to `7d` |
| `REDIS_TLS` | Defaults to `false`; set `true` only when connecting to a TLS Redis endpoint using host/port |
| `REDIS_HOST`, `REDIS_PORT` | Redis host/port when not using `REDIS_URL` |
| `REDIS_USER`, `REDIS_PASSWORD` | Redis credentials when not using `REDIS_URL` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Use only with `EMAIL_PROVIDER=smtp` on a host/plan that permits SMTP |
| `STRIPE_TEAM_CAPACITY_UNIT_AMOUNT` | Defaults to `1000` in the smallest currency unit |
| `STRIPE_CURRENCY` | Defaults to `usd` |

The Render Blueprint uses the Resend HTTPS API because Render Free blocks
outbound SMTP ports 465 and 587. Create a Resend API key, verify the sender
domain, and set `EMAIL_FROM` to a sender on that domain. Do not put the API key
in source control. For local Nodemailer testing, set `EMAIL_PROVIDER=smtp` and
use a provider-issued SMTP credential (for Gmail, use an App Password with
2-Step Verification enabled). SMTP deployment requires a host/plan that allows
the provider's SMTP port.

Render provides `PORT` automatically. Do not hard-code a production port.

For `FRONTEND_URLS`, an example is:

```text
https://your-frontend.example.com
```

For multiple frontends, separate exact origins with commas:

```text
https://app.example.com,https://admin.example.com
```

Redis is required at startup and is used for OTP expiration/rate limiting and
revoked-token storage; there is no in-process fallback. The Blueprint does not
provision Redis, so set `REDIS_URL` to a reachable hosted Redis instance before
deploying. Use `rediss://` for TLS and ensure the Redis provider permits
connections from the deployed service.

On startup, the service creates the configured Super Admin if that email is
absent, and marks an existing Super Admin at that email as verified without
changing its password. If the email belongs to a different role, startup fails
rather than silently changing privileges. Run `npm run db:seed` explicitly to
create the optional organization-owner and regular-user seed accounts.

## 5. Configure Google OAuth and Stripe

- In Google Cloud Console, open the OAuth client whose ID is configured as
  `GOOGLE_CLIENT_ID` in the backend. Add the exact frontend origins (including
  scheme and hostname, without a path or trailing slash) to **Authorized
  JavaScript origins**, for example `https://your-frontend.example.com` and
  `http://localhost:3000` for local development.
- Set the frontend's `NEXT_PUBLIC_GOOGLE_CLIENT_ID` to that same OAuth client
  ID. The browser error `The given origin is not allowed for the given client
  ID` means the current page origin is missing from that client's authorized
  JavaScript origins; redeploy the frontend after changing its environment.
- Configure an authorized redirect URI only if the OAuth client uses a
  redirect-based flow.
- Set Stripe's webhook endpoint to
  `https://YOUR-SERVICE.onrender.com/api/v1/billing/stripe/webhook`.
- Subscribe to the Stripe events handled by this application and copy the
  endpoint's signing secret to `STRIPE_WEBHOOK_SECRET`.
- Keep test Stripe keys and live Stripe keys paired with their matching
  webhook signing secret and checkout URLs.

## 6. Deploy and verify

Deploy the service. In Render's deploy logs, confirm:

1. `npm ci --include=dev` completes.
2. Prisma Client generation and `tsup` build complete.
3. The database migration command succeeds.
4. The service logs `DB connected successfully` and `Server running on port ...`.
5. Render marks the health check as healthy.

Check these URLs, replacing the host with the service URL shown by Render:

```text
https://YOUR-SERVICE.onrender.com/
https://YOUR-SERVICE.onrender.com/health
https://YOUR-SERVICE.onrender.com/api/v1/organizations/public
```

The health endpoint verifies that the HTTP server is responding; it does not
perform a database or Redis health check.

Import `Kajkorbo.postman_collection.json` into Postman to test API routes.
Set its `baseUrl` collection variable to:

```text
https://YOUR-SERVICE.onrender.com/api/v1
```

Login first to populate the bearer token before running authenticated requests.

## Troubleshooting

- **Build fails importing `generated/prisma` or TypeScript types:** use
  `npm ci --include=dev && npm run build && npm run db:migrate:deploy`;
  do not start `src/server.js` directly.
- **Database migration fails:** verify `DATABASE_URL` and run the migrations
  before starting the service.
- **Browser CORS error:** verify `FRONTEND_URLS` exactly matches the deployed
  frontend origin, without a trailing slash, then redeploy.
- **Redis timeout or startup failure:** verify `REDIS_URL` or host/port/credentials and TLS.
- **Redis `wrong version number` / TLS record error:** TLS is enabled against a
  plaintext Redis endpoint. Set `REDIS_TLS=false` for a plaintext host/port, or
  use the provider's `rediss://` URL for TLS. For host/port TLS, set
  `REDIS_TLS=true`.
- **Verification email is not delivered:** for Render Free, check
  `EMAIL_PROVIDER=resend`, the `RESEND_API_KEY`, and that `EMAIL_FROM` belongs
  to a verified sender domain; review Resend's delivery logs. For SMTP, verify
  the SMTP settings and ensure the hosting plan permits that port.
- **Login cookie not sent cross-site:** use HTTPS and `credentials: "include"`
  in the browser client. Alternatively, send the returned access token as a
  Bearer token.
- **Service seems offline on first request:** some Render plans may spin down
  idle services; the first request can take longer while the instance starts.
