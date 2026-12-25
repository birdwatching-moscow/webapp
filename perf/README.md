# Performance tests (k6)

Spec: `dev/specs/performance-testing/spec.md`. k6 runs in Docker (`grafana/k6`, pinned in `perf/scripts/run-k6.mjs`), so there is nothing to install apart from Docker Desktop.

## Safety rules

- **Never production.** Every run refuses `birdwatching.moscow` / `www.birdwatching.moscow` and any host in `PERF_BLOCKED_HOSTS` (comma-separated).
- **Heavy runs are local.** Staging shares the VPS and Postgres with production.
  - `perf:checkout` runs only against a local app.
  - `perf:browse` (load profile) runs against staging only with `PERF_ALLOW_REMOTE_LOAD=1`, and only before launch.
  - `perf:smoke` (1 visitor, 1 min) is fine against staging at any time.
- **Local DB only.** `perf:seed`, `perf:checkout` (its DB check) and `perf:cleanup` refuse any `DATABASE_URL` that isn't `localhost` / `127.0.0.1`.
- **Test data is tagged** (`@perf.test` emails, `perf-` slugs, guide «Perf Guide»). Cleanup deletes nothing else.
- **No real payments.** `perf:seed` runs only when the app uses the Robokassa stub (`ROBOKASSA_MODE` unset or `stub`, the default) or Robokassa's `test` mode (`IsTest=1`, no money moves); `live` is refused.
- `perf/.data/users.json` holds session cookies for the test users. It is gitignored; don't share it.

## Local run

```bash
docker compose up -d                  # Postgres
NODE_ENV=production pnpm build        # the shell has NODE_ENV=development, which breaks the build
pnpm start                            # app on http://localhost:3000 (applies migrations to the local DB first)

pnpm perf:seed                        # fresh test data + 50 buyers + walk with 10 seats
pnpm perf:checkout                    # the rush, then the DB check (verify-checkout)
pnpm perf:browse                      # visitor browsing, load profile (~5 visitors/s for 5 min)
pnpm perf:cleanup                     # remove all perf data
```

- **Re-seed before every `perf:checkout`:** each winner's seat stays held for 15 minutes. The runner refuses a seed that was already used.
- **Different numbers:** `PERF_BUYERS=80 PERF_SEATS=20 pnpm perf:seed`.
- **Other address:** the k6 container reaches your app at `http://host.docker.internal:3000` by default. Set `BASE_URL` to use another one.

## Staging smoke

Staging is behind basic auth: pass the same values as the `STAGING_URL` / `STAGING_USER` / `STAGING_PASS` repository secrets.

```bash
BASE_URL=https://<staging host> STAGING_USER=… STAGING_PASS=… pnpm perf:smoke
```

## Profiles

| `PROFILE` | Use | Latency limits |
|---|---|---|
| `smoke` | 1 visitor for 1 min, any non-production host | yes |
| `load` | ~5 visitors/s for 5 min, local (staging only with `PERF_ALLOW_REMOTE_LOAD=1`, before launch) | yes |
| `ci` | GitHub Actions: 3 visits; the checkout rush keeps its counts | no: shared runners are too noisy |

`PROFILE` from the environment wins over the npm script's own profile, so `PROFILE=ci pnpm perf:smoke` runs `ci`.

## CI

`.github/workflows/perf.yml` runs on every PR into `staging` and `main`, and can also be started by hand. It builds the app in the runner with its own Postgres, `ROBOKASSA_MODE=stub` and a one-off `AUTH_SECRET`, then runs `perf:seed`, `perf:checkout` and `perf:smoke` with `PROFILE=ci`. It never contacts staging or production. On failure, the app log is attached to the run.

## Other k6 scripts

`perf/k6/check-email.js` is the earlier `/api/auth/check-email` test against staging. Run it by hand from GitHub: Actions → *k6 Load Test*.

## Reading the results

k6 prints a summary at the end. A run **fails** (non-zero exit, `✗` next to a threshold) when:

| Scenario | Threshold |
|---|---|
| browse | more than 1% failed requests; fewer than 99% of checks passed (status 200 and the page has an `<h1>`); any skipped walk/expedition page (`skipped_detail` > 0, i.e. a listing had no items); p95 of any page ≥ 500 ms: total time locally, **server time** (`http_req_waiting`, time to first byte) against a remote host, because the rest is your network |
| checkout-rush | `checkout_ok` ≠ min(buyers, seats); `checkout_full` ≠ the rest; any `checkout_other` (5xx, 401, …); checkout p95 ≥ 1000 ms |

- **`verify-checkout`** then checks the DB: exactly that many held orders and seats, nothing over capacity, no paid tickets, one order per buyer.
- **`skipped_detail`** counts visits where a listing had no items (for example no upcoming walks on staging). Any skip fails the run: the walk and expedition pages were not tested.
- **The run stops before it starts** when the home page doesn't answer 200. A 401 tells you to set, or fix, `STAGING_USER` / `STAGING_PASS`.

Don't loosen a threshold to get a green run. A breach is a finding: record it in the PR.
