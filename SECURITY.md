# Security policy

## Supported versions

Security fixes are made for the latest release.

## Reporting a vulnerability

Please do not open a public issue. Use **Security → Report a vulnerability** in
this repository. Describe the problem, how to reproduce it and what an attacker
could do. Never include real tokens or passwords.

## How RepoPulse handles sensitive data

- `GITHUB_TOKEN` is read on the server, sent only to `https://api.github.com`,
  and never stored in the database, logged or sent to the browser.
- RepoPulse only reads from GitHub. A read-only token is enough.
- `npm start` and `npm run dev` listen on `127.0.0.1` only.
- `REPOPULSE_PASSWORD` protects every page and API endpoint with HTTP Basic
  authentication. It does not limit login attempts, so use a long random
  password, and use HTTPS, because Basic credentials are not encrypted.
- Private repositories are refused and hidden unless a password is set. Their
  data is stored unencrypted in the SQLite file.
- Writes that a browser sends from another website are refused.

Without a password, anyone who can reach the server can use it. Do not expose
such an instance to a network you do not trust.
