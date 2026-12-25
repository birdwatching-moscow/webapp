# Deployment

How code gets to the servers, and how to set up a server from scratch. Services, environment variables, cron jobs, monitoring and backups are in [`dev/infrastructure.md`](dev/infrastructure.md).

## Layout

One Selectel VPS runs both environments as the `deploy` user (`root` only for system changes):

| | Staging | Production |
|---|---|---|
| Branch | `staging` | `main` |
| Folder | `/home/deploy/staging/birdwatching_moscow` | `/home/deploy/prod/birdwatching_moscow` |
| pm2 app | `birdwatching` | `birdwatching-prod` |
| Port (localhost) | 3000 | 3001 |
| nginx site | `birdwatching-staging` (with basic auth) | `birdwatching-prod` → `birdwatching.moscow` |
| Database | its own | its own |
| Env file | `.env.production` in the folder | `.env.production` in the folder |

Both pm2 apps are defined in [`ecosystem.config.cjs`](ecosystem.config.cjs) (port, folder, 600M memory limit).

---

## Automatic deployment (normal way)

[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) runs on every push to `staging` (→ staging) and `main` (→ production). Over SSH it:

1. resets the folder to the branch (`git reset --hard origin/<branch>`);
2. `pnpm install`, `prisma generate`, `prisma migrate deploy`;
3. builds into `.next-build` while the old build keeps serving, then swaps it into `.next` (the live build's `.next/types` is removed first: after a route is deleted it breaks the new build's type check);
4. `pm2 restart <app>` and tells the pm2 health check that this restart was a deploy.

The script stops at the first failed step (`set -e`): if the build fails, nothing is swapped, the old build keeps serving and the run is red.

Two deploys of the same branch never run at once: the second waits.

**Repository secrets** (Settings → Secrets and variables → Actions):
- `SERVER_HOST` — server IP;
- `SERVER_USER` — `deploy`;
- `SERVER_SSH_KEY` — private key of a key pair made only for CI (not a person's key). Its public half is in `~deploy/.ssh/authorized_keys`.

If the run fails, open the run in the **Actions** tab and expand the SSH step for the log. If it fails with `Unresolved action`, the organization blocks third-party actions: allow `appleboy/ssh-action@*` in Organization Settings → Actions → General.

---

## Manual deployment

Only when GitHub Actions is unavailable. The same steps as the workflow, for one environment (production shown; for staging use `~/staging`, branch `staging`, app `birdwatching`):

```bash
ssh deploy@<server>
cd ~/prod/birdwatching_moscow
git fetch origin main && git checkout main && git reset --hard origin/main
pnpm install
pnpm exec prisma generate
pnpm exec prisma migrate deploy
pnpm build
pm2 restart birdwatching-prod
pm2 status
```

Building in place (`pnpm build` instead of the `.next-build` swap) makes the site return errors for the minute or two of the build — fine for an emergency.

---

## Robokassa cabinet

Set by a human once the Robokassa account exists (details: [`dev/infrastructure.md`](dev/infrastructure.md) «Robokassa»). For each environment that leaves `stub` mode (`<APP_URL>` = that environment's `APP_URL`):

1. **Technical settings of the shop:**
   - ResultURL: `<APP_URL>/api/payments/robokassa/result`, method **POST**;
   - SuccessURL and FailURL: `<APP_URL>/checkout/return`, method GET;
   - hash algorithm: the same as `ROBOKASSA_HASH_ALGORITHM` (prod: `sha256`);
   - Password #3: not used.
2. **`.env.production`:** `ROBOKASSA_MODE=test` with the cabinet's **test** passwords, or `ROBOKASSA_MODE=live` with the real ones; `ROBOKASSA_MERCHANT_LOGIN`, `ROBOKASSA_PASSWORD1`, `ROBOKASSA_PASSWORD2`, `ROBOKASSA_HASH_ALGORITHM`; `ROBOKASSA_VERIFY_IP=true`. Then `pm2 restart <app> --update-env`, and update the local copies of the file the same day.
3. **Staging only:** Robokassa calls the ResultURL from its servers, without the basic-auth password. Exempt that one path in the staging nginx site, or every test payment stays unconfirmed:
   ```nginx
   location = /api/payments/robokassa/result {
       auth_basic off;
       proxy_pass http://localhost:3000;
       proxy_set_header Host $host;
       proxy_set_header X-Real-IP $remote_addr;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
   }
   ```
4. **Check:** one test payment end to end. In BetterStack, no `robokassa result signature mismatch` (that means the algorithm or password #2 differs). Then go through the spec's «Manual verification» list (`dev/specs/robokassa-payment/spec.md`).

Never run `stub` on production: the app refuses to start with `ROBOKASSA_MODE=stub` and `APP_ENV=production`.

---

## Setting up a new server

Only for a new or rebuilt VPS. Run as `deploy` with `sudo` unless stated otherwise.

### 1. System packages

```bash
curl -fsSL https://deb.nodesource.com/setup_lts.x | sudo -E bash -
sudo apt install -y nodejs postgresql postgresql-contrib nginx apache2-utils certbot python3-certbot-nginx
corepack enable
corepack prepare pnpm@latest --activate
sudo npm install -g pm2
```

Also on a new server:
- firewall: allow only ports 22, 80, 443;
- SSH: keys only (`PasswordAuthentication no`, `PermitRootLogin no` in `sshd_config`);
- `sudo apt install fail2ban unattended-upgrades`;
- a 2 GB swap file with `vm.swappiness=10` (see `dev/infrastructure.md` «Selectel VPS → Server»).

### 2. Databases

One database and user per environment:

```bash
sudo -u postgres psql
```

```sql
CREATE DATABASE birdwatching_staging;
CREATE USER birdwatching_user WITH ENCRYPTED PASSWORD '<password>';
GRANT ALL PRIVILEGES ON DATABASE birdwatching_staging TO birdwatching_user;
\c birdwatching_staging
GRANT ALL ON SCHEMA public TO birdwatching_user;
```

Repeat for production with its own database name and password. The `GRANT ALL ON SCHEMA public` line is required on PostgreSQL 15+, otherwise `prisma migrate deploy` fails with `permission denied for schema public`.

### 3. Code

```bash
ssh-keygen -t ed25519 -C "server-deploy-key"
cat ~/.ssh/id_ed25519.pub
```

Add this key to a team member's **personal GitHub account** (Settings → SSH and GPG keys). Repository deploy keys are disabled by the `birdwatching-moscow` organization policy.

```bash
mkdir -p ~/staging ~/prod
git clone -b staging git@github.com:birdwatching-moscow/webapp.git ~/staging/birdwatching_moscow
git clone -b main    git@github.com:birdwatching-moscow/webapp.git ~/prod/birdwatching_moscow
```

### 4. Environment files

Each folder needs its own `.env.production` — the only env file on a server. `prisma.config.ts` reads it for Prisma commands, and Next.js loads it in production mode. Do not create `.env` or `.env.local` there.

```bash
cd ~/prod/birdwatching_moscow
cp .env.example .env.production
nano .env.production
```

- `AUTH_SECRET`: generate with `npx auth secret`. The command prints it under the name `BETTER_AUTH_SECRET` — copy only the value; the variable must be called `AUTH_SECRET`.
- What each variable means and which values production needs: `dev/infrastructure.md` (sections per service and «Production environment»).
- Keep a copy of each finished file with at least two team members in the password manager.

### 5. First build and start

In each folder:

```bash
pnpm install
pnpm approve-builds          # press `a` to select all, then Enter
pnpm exec prisma generate
pnpm exec prisma migrate deploy
pnpm build
```

Then start both apps from the config and make pm2 start on boot:

```bash
cd ~/staging/birdwatching_moscow
pm2 start ecosystem.config.cjs --only birdwatching
cd ~/prod/birdwatching_moscow
pm2 start ecosystem.config.cjs --only birdwatching-prod
pm2 startup                  # run the command it prints (with sudo)
pm2 save
pm2 install pm2-logrotate && pm2 set pm2-logrotate:max_size 20M && pm2 set pm2-logrotate:retain 14
```

### 6. nginx and HTTPS

`/etc/nginx/sites-available/birdwatching-staging`:

```nginx
server {
    listen 80;
    server_name <staging domain>;

    location / {
        auth_basic "Staging access";
        auth_basic_user_file /etc/nginx/.htpasswd_staging;

        proxy_pass http://localhost:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Production (`birdwatching-prod`) is the same with `server_name birdwatching.moscow`, `proxy_pass http://localhost:3001` and **without** the two `auth_basic` lines. The app relies on `X-Real-IP` for rate limiting and the Robokassa ResultURL IP check (`ROBOKASSA_VERIFY_IP`).

```bash
sudo htpasswd -c /etc/nginx/.htpasswd_staging <user>     # staging only
sudo ln -s /etc/nginx/sites-available/birdwatching-staging /etc/nginx/sites-enabled/
sudo ln -s /etc/nginx/sites-available/birdwatching-prod /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d <staging domain> -d birdwatching.moscow
```

After certbot, add HSTS to each `listen 443 ssl` block and reload nginx:

```nginx
add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
```

**Yandex Cloud DNS:** when creating a record, enter only the short label in «Имя» (e.g. `www`), not the full name — otherwise the domain is doubled (`www.birdwatching.moscow.birdwatching.moscow`).

### 7. The rest

Cron jobs, heartbeats, log shipping, backups: `dev/infrastructure.md`, and its «Production launch checklist» for production.
