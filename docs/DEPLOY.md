# Putting Hello Kakinada 2.0 live

The live WordPress site stays untouched until step 7. Nothing here changes it before then.

## 0. Choose the server

Your Hostinger account has a Business web hosting plan and no VPS (checked 26 December 2026).

| | VPS (recommended) | Your current Business plan |
|---|---|---|
| Runs the API, website and admin | Yes, with pm2 | Yes, as three separate Node.js websites |
| Background work (notifications, leads to Google Sheets, campaigns) | Permanent worker, within seconds | A cron job each minute, up to 45 seconds at a time |
| Large WhatsApp campaigns | Suitable | Slow: only small ones |
| Tested here | nginx and pm2 with this repository | The cron mode is tested. The Hostinger build itself is not |

A Hostinger KVM 2 VPS (2 cores, 8 GB) is a sensible start. That is a cost, so it is your decision.

## 1. Accounts and keys to collect

Use the table “What only you can provide” in `CHECKLIST.md`. Start with MSG91: DLT registration takes the longest, and nobody can register without SMS.

## 2. DNS

Add A records for `api` and `admin` pointing at the VPS. Leave `hellokakinada.in` and `www` where they are until step 7. For a rehearsal, also add `new`.

## 3. Install (VPS, Ubuntu 24.04)

```bash
sudo apt update && sudo apt install -y mariadb-server nginx certbot python3-certbot-nginx git
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs && sudo npm i -g pm2
sudo mysql -e "CREATE DATABASE hellokakinada CHARACTER SET utf8mb4; CREATE USER 'hk'@'127.0.0.1' IDENTIFIED BY 'a-long-random-password'; GRANT ALL ON hellokakinada.* TO 'hk'@'127.0.0.1'"
sudo mkdir -p /srv/hk && sudo chown $USER /srv/hk && cd /srv/hk && unzip hellokakinada-2.0.zip && cd hellokakinada
for p in backend frontend admin; do npm ci --prefix $p; done
```

Copy each `.env.example` and fill it in:

- `backend/.env`: `NODE_ENV=production`, `TRUST_PROXY=1`, https addresses, a new `APP_SECRET` (`openssl rand -hex 32`), and real providers. For a service you do not have yet, set `PAYMENT_PROVIDER=off` or `WHATSAPP_PROVIDER=off`. SMS cannot be off.
- `frontend/.env.local` and `admin/.env.local`: `NEXT_PUBLIC_…` values are fixed when you build, so build again after changing them.

The API refuses to start with a stand-in provider, a missing key or an http address, and says which one.

```bash
npm run generate --prefix backend && npm run migrate --prefix backend
ADMIN_MOBILE=your-mobile ADMIN_PASSWORD=a-long-password npm run seed --prefix backend    # also gives the Owner role any new permissions
npm run build --prefix frontend && npm run build --prefix admin
pm2 start deploy/ecosystem.config.cjs && pm2 save && pm2 startup
sudo cp deploy/hk-proxy.conf /etc/nginx/ && sudo cp deploy/nginx.conf /etc/nginx/sites-enabled/hellokakinada
sudo nginx -t && sudo systemctl reload nginx && sudo certbot --nginx -d admin.hellokakinada.in -d api.hellokakinada.in
```

If Prisma's own engine cannot be downloaded on a machine, `npm run migrate:sql --prefix backend` applies the same files.

### On the Business plan instead

Follow `DEPLOY-HOSTINGER-VERCEL.md`: website and API on Hostinger, admin panel on Vercel.

## 4. Connect the outside services

| Service | Address to enter there |
|---|---|
| MSG91, Webhook (New), On Report Received | `https://api.hellokakinada.in/v1/webhooks/msg91` with header `x-webhook-secret` |
| Razorpay, Webhooks: `payment.captured`, `payment.failed`, `refund.processed`, `refund.failed` | `https://api.hellokakinada.in/v1/webhooks/payments` |
| Meta, WhatsApp, Webhooks: `messages`, `message_template_status_update`, `message_template_quality_update`, `phone_number_quality_update`, `account_update` | `https://api.hellokakinada.in/v1/webhooks/whatsapp` |
| Google Sheet | Follow the five lines at the top of `backend/deploy/google-sheets/Code.gs` |

Open **Integrations** in the admin panel and press **Check now** on each. Only then is it proven. Pay once with Razorpay test keys, refund it, then switch to live keys.

Photos to Cloudflare R2: fill in the `S3_…` values, run `npm run photos:move --prefix backend`, then set `STORAGE_PROVIDER=s3` and restart.

## 5. Bring the WordPress data over (rehearsal)

**From the admin panel (same server as WordPress).** Set `WP_ROOT=/home/<account>/domains/hellokakinada.in/public_html` on the API, restart it, and open Admin, Old website. "Count what is there" lists what WordPress holds; "Import everything" copies it. The API takes the database settings from WordPress's own `wp-config.php` by itself and opens a **read-only** connection to the live database, so this route does not need a copy. Setting `WP_ROOT` is the owner's consent to that. Remove it after the last import. To use a restored copy instead, set `WP_DATABASE_URL` and `WP_UPLOADS`. It is safe to repeat, and carries on if it was cut off. People copied from WordPress get no email from the new site until they have signed in there.

**By hand, from a restored copy:**

1. In hPanel, download the newest database backup of the live site (the largest one listed for hellokakinada.in) and the folder `wp-content/uploads`. This only reads from the live site.
2. Load it into a separate database on the VPS: `gunzip -c backup.sql.gz | mysql wp_copy`.
3. Look first: `WP_DATABASE_URL=mysql://…/wp_copy npm run import:wp --prefix backend -- --inspect`. It lists every field the site really uses, every unusual table, and saves old code snippets. The popup and the Google Sheet address may be among them.
4. Import: add `WP_UPLOADS=/srv/hk/wp-uploads` and leave out `--inspect`. It ends with a table of counts and writes `import-report.json`. Every difference is explained there.
5. Go through the listed issues, a few listings, and the dashboards.

To start over, drop the new database and repeat. The WordPress copy is never changed.

## 6. Prove the old addresses

```bash
npm run check:urls --prefix backend -- https://hellokakinada.in/sitemap_index.xml https://new.hellokakinada.in
```

Every broken address must be fixed or given a redirect under Pages and redirects.

## 7. Go live (about an hour, late evening)

1. Put a notice on WordPress and stop new submissions.
2. Take a last database backup and uploads copy, and repeat step 5 into a fresh database.
3. Point `hellokakinada.in` and `www` at the VPS, run certbot for them, and rebuild the website with the real address.
4. Repeat step 6 against the live address. Submit the sitemap in Google Search Console.
5. Register, post a listing, approve it, pay and refund ₹1 on a test plan.

**Going back:** point DNS at WordPress again. Keep WordPress running for at least 30 days. Records made on the new site in between stay in its database.

## 8. Every day after

- `backend/deploy/backup.sh` every night from cron, copied off the server. `backend/deploy/restore-check.sh` once a month.
- Watch `https://api.hellokakinada.in/health` with any uptime service.
- The Integrations page turns red if background work stops.
- Updating: back up, `npm ci` in each folder, `npm run generate`, `npm run migrate`, build, `pm2 reload all`.

## 9. The apps

You need Google Play and Apple developer accounts, an Expo account, and a Firebase project for Android alerts.

```bash
cd app && npm ci && npx eas-cli login && npx eas-cli init
npx eas-cli build --platform android     # then ios
```

- Set `ANDROID_PACKAGE` to the package of the app already in Play Console, if there is one, and use its signing key. This cannot be changed later.
- Put the signing fingerprint from Play Console into `ANDROID_SHA256`, and your Apple team into `APPLE_TEAM_ID`, on the website server. Listing links then open in the app.
- Try on real phones: SMS code fill-in, photo upload, alerts, links, slow and lost connections.
- On iPhone the app does not sell or mention plans, because Apple restricts that. On Android it opens the website. Check Google's current billing rules before release.
