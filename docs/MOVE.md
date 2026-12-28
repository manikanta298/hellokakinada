# Moving to a cloud server, and running several copies

Everything the site needs is in this repository, so it can leave Hostinger for any server that runs Docker (Hostinger VPS, AWS, Google Cloud, DigitalOcean and others). Nothing in the code depends on Hostinger.

## What runs
`deploy/docker-compose.yml` starts: a load balancer (Caddy) that also gets the HTTPS certificates, two copies of the API, two of the website, the admin panel, the background worker and the database. The database cannot be reached from the internet.

A copy that stops is left out by the balancer, and its visitors go to another one. Copies share sign-ins, limits and alerts through the database.

    docker compose up -d --build                        start, or update after git pull
    docker compose up -d --scale api=4 --scale web=3    more copies when it is busy

Measured on 28 Dec 2026 on a 2-core test machine, three API copies behind Caddy, 100 visitors at once: one copy was killed and brought back during the run, and none of the 5,575 requests failed. All copies shared the same two cores with the database, so more copies did not mean much more speed there. Speed grows with more cores or servers.

## Moving day
1. New server: 2 cores and 4 GB at least, Ubuntu, Docker installed. Allow only ports 22, 80 and 443. Sign in with an SSH key, not a password.
2. `git clone` the repository there. Copy `deploy/.env.example` to `deploy/.env` and fill it in. `APP_SECRET` must be the same as on the old server.
3. A day before, set the DNS lifetime (TTL) of the names to 300 seconds.
4. On the old site press “Visitors can only look” on the Security page, so nothing new comes in during the copy.
5. Export the database in hPanel (phpMyAdmin) and download the `UPLOAD_DIR` folder. Copy both to the server.
6. `./move-in.sh backup.sql.gz /path/to/uploads`. It refuses if the new database already has members. Compare the numbers it prints.
7. The copied database remembers “Visitors can only look”. Switch it off in the new admin panel.
8. Point the names (`hellokakinada.in`, `www`, `api`, `admin`) to the new server. Keep the old one for a week.
9. Put `backup.sh` in cron, and copy the backups to another place too.

## The app
The app calls one fixed address. If that is our own name (`api.hellokakinada.in`), a move needs only the DNS change and no update from anyone's phone. So the real name must be linked before the app goes to the Play Store.

## More than one server
Move photos to R2 or S3 first (`STORAGE_PROVIDER=s3`), use a managed MySQL or MariaDB (remove `db`, set `DATABASE_URL`), then run the same images on several servers behind the cloud's own load balancer. If two balancers stand in front of the API, set `TRUST_PROXY=2`.

## Cloudflare
Free plan in front of any of these: it hides the server's address and absorbs large floods, which no single server can. With it, `TRUST_PROXY` goes up by one. Open `/v1/my-address`: it must show your own address. Turn on Attack protection in Settings only after that check.

Not yet proven: the Docker images have not been built, because the workspace where this was written cannot reach Docker Hub. The compose file and scripts were checked for errors only. Do a trial run on the new server before moving day.
