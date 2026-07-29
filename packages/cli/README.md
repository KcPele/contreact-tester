# contract-tester-cli

Runs [Contract Tester](https://github.com/) API test projects headlessly, and
serves a mock API generated from their response schemas.

Nothing to install:

```bash
pnpm dlx contract-tester-cli run testing/
```

## Commands

```bash
contract-tester run <project> [options]      # execute; exits 1 on failure
contract-tester mock <project> [--port n]    # serve a mock from the schemas
contract-tester unpack <manifest> <dir>      # split into reviewable files
contract-tester pack <dir> <manifest>        # recombine
```

`<project>` is either an exported manifest file or an unpacked directory.

## Configuration

The target and any secrets come from the environment — a committed project
never carries a host or a credential.

```bash
export CT_BASE_URL_BACKEND_BASE_URL=https://api.example.com
export CT_SECRET_<ALIAS>=…
```

Export a project from the app under **Testing → Project → Export**. The
**Run in CI** tab shows the exact commands with your variable name filled in.

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Every assertion passed |
| 1 | A case failed or errored — fails a CI build |
| 2 | Could not start: bad arguments, invalid project, or missing configuration |


Note: this needs to be published to npm