# Database account seeding

The seed command creates one verified account for each supported seed role:
`SUPER_ADMIN`, `ORG_OWNER`, and `USER`. It does not send an email or generate
an OTP. New passwords are hashed before they are stored.

## Configure `.env`

Keep the seed credentials in the ignored local `.env` file or in your
deployment provider's secret environment settings. Use distinct email
addresses for the three accounts.

```env
SUPER_ADMIN_NAME="Kajkorbo Admin"
SUPER_ADMIN_EMAIL="admin@example.com"
SUPER_ADMIN_PASS="use-a-strong-password"

SEED_ORG_OWNER_NAME="Organization Owner"
SEED_ORG_OWNER_EMAIL="owner@example.com"
SEED_ORG_OWNER_PASS="use-a-strong-password"
SEED_ORG_NAME="Seed Organization"
SEED_ORG_EMAIL="organization@example.com"

SEED_USER_NAME="Regular User"
SEED_USER_EMAIL="user@example.com"
SEED_USER_PASS="use-a-strong-password"
```

The same variable names are listed in `.env.example`. `DATABASE_URL` must point
to the database you intend to seed. The command also loads the rest of the
application environment through the existing configuration, so provide the
required application settings in `.env`.

## Run

From the repository root, run:

```bash
npm run db:seed
```

The operation is safe to repeat:

- If a configured email does not exist, the matching account is created.
- If it already exists with the expected role, its email is marked verified;
  its password is not changed.
- If it exists with a different role, the command stops with an error instead
  of silently changing that account's privileges.
- The organization owner is linked to a `FREE` organization, active owner
  membership, and default organization entitlement. If that owner already has
  an organization, a second one is not created.

The normal server startup still seeds the configured Super Admin. Run
`npm run db:seed` explicitly when you also want the owner and regular-user
accounts in that database.

Never commit `.env` or paste real seed passwords into source control, logs, or
chat. Review `DATABASE_URL` before running the command against a hosted
database.
