# Security policy

## Reporting a vulnerability

Please do not open a public issue for a security problem. Use the private report of this repository instead: **Security** tab, then **Report a vulnerability** (or <https://github.com/privadosIA/specui/security/advisories/new>).

Say what is affected, how to repeat it and, if you can, what you think the impact is. The repository is maintained by one person in their free time, so there is no promised response time; a report is read as soon as possible.

## Supported version

Only the last commit of `main`.

## What to know before running it

SpecUI is a local tool for one person. It has no authentication of its own:

- The server listens on `127.0.0.1` by default and answers `403` to any request whose `Origin` is not local. Any process on your machine can call the API.
- If you set the listening interface to something other than loopback (in Settings, or with `HOST`), anyone who can reach the port can read and edit the projects you point it at. Do that only on a network you trust.
- Every path is checked against the chosen working folder, and files are written only after checking they did not change on disk.
- Remote folders use your system `ssh` and `~/.ssh/config`. SpecUI never stores passwords, keys or passphrases.
