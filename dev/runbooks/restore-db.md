# Restore the production database from an off-site backup

Use this when the prod database or the whole VPS is lost, and once a quarter as a drill (restore into a scratch database, then drop it). Backups are made by `scripts/ops/backup-prod-db.sh`; how they are stored is in [`../infrastructure.md`](../infrastructure.md) («Off-site copy», «Off-site backup setup»).

| Copy | Where | Kept |
|---|---|---|
| Every 3 h | Selectel S3, pool `ru-3`, bucket `bm-db-backups-spb` | 14 days |
| Monthly | Yandex Object Storage, bucket `bm-db-backups-monthly` | 12 months |

Files are named `prod-YYYY-MM-DDTHH-MM-<random>.sql.gz.age` (UTC). The newest name is the one to restore.

## What you need
- The **age private key**: password manager, entry «BM backup age key» (at least two people have it). Without it the backups cannot be decrypted.
- Access to the **Selectel panel** or the **Yandex Cloud console** with your own account. The server's keys are upload-only: they cannot list or download backups.
- `age` v1.4 or newer (the key is post-quantum, older versions fail with `age-plugin-pq … not found`). Windows: `C:\age\age\age.exe`; Linux: the release binary in `~/bin`.
- A PostgreSQL server with `psql`/`createdb` of the same major version as prod (a new VPS, or the existing one).

## 1. Download the newest backup
- **Selectel** (preferred, newest): my.selectel.ru → S3 → Buckets → `bm-db-backups-spb` → Objects → sort by date → download the newest `prod-….sql.gz.age`.
- **Yandex** (if Selectel is unavailable): console → Object Storage → `bm-db-backups-monthly` → download the newest object. Up to a month old.
- Copy it to the machine that will run the restore, e.g. `scp prod-….sql.gz.age deploy@<server>:/tmp/`.

## 2. Decrypt and unpack
Put the private key into a file only for the time of the restore:
```bash
umask 077
nano /tmp/bm-backup-key.txt                      # paste the whole entry from the password manager
age -d -i /tmp/bm-backup-key.txt prod-….sql.gz.age | gunzip > /tmp/restore.sql
rm /tmp/bm-backup-key.txt
head -n 5 /tmp/restore.sql                       # "-- PostgreSQL database dump"
```

## 3. Load into a fresh database
Drill — a scratch database next to prod:
```bash
createdb -h localhost -U <db-user> bm_restore_check
psql -h localhost -U <db-user> -d bm_restore_check -v ON_ERROR_STOP=1 -f /tmp/restore.sql
```
Real recovery — on a new server, create the prod database and user first ([`DEPLOY.md`](../../DEPLOY.md) «Setting up a new server → Databases»), load the dump into it the same way, then deploy the app (its `prisma migrate deploy` sees the migrations already applied), restore `.env.production` from the team's local copies and point DNS at the new server.

## 4. Verify
Compare row counts with production (drill) or with what you expect (recovery):
```bash
psql -h localhost -U <db-user> -d bm_restore_check -c '
  SELECT (SELECT count(*) FROM "User")      AS users,
         (SELECT count(*) FROM "Order")     AS orders,
         (SELECT count(*) FROM "OrderItem") AS order_items,
         (SELECT count(*) FROM "Ticket")    AS tickets,
         (SELECT count(*) FROM "Walk")      AS walks,
         (SELECT count(*) FROM "Expedition") AS expeditions;'
```
Row counts in the backup can be lower than prod by at most the last 3 hours of activity. For the lost hours, the operations list in the Robokassa cabinet is the reference: orders paid after the backup time must be recreated or reconciled by hand.

## 5. Clean up
```bash
dropdb -h localhost -U <db-user> bm_restore_check   # drill only
rm /tmp/restore.sql /tmp/prod-*.sql.gz.age          # plaintext personal data
```
Write the date, the backup used and the time it took into the team chat — that is the drill record.
