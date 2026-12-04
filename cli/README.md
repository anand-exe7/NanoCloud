# `sentinel-cloud` CLI

One-command CLI for **Sentinel** — start your self-hosted mini-cloud in Docker (with persistent volumes) and deploy any GitHub repository straight from your terminal.

## Quickstart

```bash
# 1. Start Sentinel in Docker (auto-generates secrets + persistent volumes)
npx sentinel-cloud up

# 2. Sign up (first user becomes Owner) or log in
npx sentinel-cloud signup
# or: npx sentinel-cloud login http://localhost:3000

# 3. Deploy any GitHub repo and get an instant public HTTPS URL
npx sentinel-cloud deploy https://github.com/Mirudull-D/jubilant-memory --public
```

## Day-to-day commands

```bash
sentinel apps                                      # list reachable apps
sentinel deploy my-app --branch v2-good            # redeploy a branch
sentinel logs my-app -f                            # stream redacted timestamped logs
sentinel env my-app set DATABASE_URL=postgres://.. # set encrypted env var
sentinel tunnel my-app on --token eyJ... --public-url https://app.example.com
sentinel autopsies my-app                          # view crash autopsies & playbooks
sentinel rollback my-app                           # roll back to previous version
sentinel down                                      # stop container (keeps volumes)
```

## Local dev install (from this repo)

```bash
npm link ./cli
sentinel --help
```
