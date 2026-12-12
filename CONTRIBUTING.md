# Contributing to specui

## Maintenance

This repository is maintained by one person in their free time. Issues and pull requests are welcome and are read, but there is no promised response time, and some will not be answered. A repository that has not changed for a long time is not abandoned: it is finished or waiting.

## Issues

- Search the existing issues first, and open one issue per problem.
- Say the version (the commit), the browser, whether the project you opened is local or over SSH, and the OpenSpec layout it uses (changes, status lines, or both).
- A problem that cannot be repeated is closed after a reasonable wait.

## Pull requests

- Keep them small and about one thing. For anything big (a new view, a new library, a rewrite) open an issue first, so the work is not lost.
- The tests must pass, in both parts: `npm test` in `backend/` and in `frontend/`, and `npm run build` in `frontend/`.
- Conventions: names in English, text for the user in Spanish, Angular signals and `OnPush`, styles only from the design tokens (`var(--…)`), and remote commands that also work with a `fish` login shell.
- No formatting-only changes in files you are not touching.
- By sending a pull request you agree that your work is under the licence of this repository (Apache-2.0). There is no CLA.

## What is probably not accepted

- Dependencies on paid services.
- Anything that sends the user's files or data out without being asked for.
- Applying deltas or archiving changes: that is done by the `openspec` CLI, not by this tool.
- Storing passwords, keys or passphrases: SSH authentication stays in the system `ssh`.

## Security

Do not report a vulnerability in a public issue: see [SECURITY.md](SECURITY.md).

## Conduct

Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
