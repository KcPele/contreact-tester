# Backend Testing Platform — Success Measures

Date: 2026-07-22
Status: product proposal
Parent roadmap: `2026-07-22-backend-testing-automation-roadmap.md`

## Adoption

- Time from OpenAPI import to first passing automated suite.
- Percentage of active projects with at least one CI run and scheduled run.
- Weekly active test authors versus test consumers.
- Reuse rate of environments, assertions, and workflow fragments.
- Percentage of endpoints with at least one enabled automated test.

## Quality outcomes

- Regressions caught before deployment.
- Median time to reproduce and diagnose a failed test.
- API operation, status, schema, role, and negative-case coverage.
- Flaky-test rate and mean quarantine age.
- Breaking API changes blocked before release.
- AI-suggested cases accepted, edited, rejected, and promoted to regression.

## Reliability and trust

- UI/CLI result parity.
- Runner infrastructure failure rate.
- Percentage of failures with a successful deterministic replay.
- Secret-redaction incidents, with a target of zero.
- Unauthorized or policy-exceeding security/load runs, with a target of zero.
- AI runs with complete model, prompt, cost, and tool-call provenance.
- AI recommendations that cite the deterministic evidence they explain.

## Business readiness

- Private-runner adoption.
- Organizations using RBAC, audit, SSO, and approval controls.
- Number of release pipelines using a quality gate.
- Test executions, monitored endpoints, and retained run history per project.
- Organization spend by deterministic execution and AI assistance.

## Product recommendation

The strongest near-term positioning is:

> **A collaborative backend and smart-contract quality workbench that turns
> live API exploration into reproducible automated suites, CI gates, and
> hybrid backend/on-chain tests.**

The first competitive milestone is not supporting every protocol. It is
making the workflow already present in Contract Tester—authenticate, call a
backend, bind returned values, call a contract, inspect results—fully
assertable, repeatable, headless, and reportable.

Once that core is trusted, OpenAPI-driven generation, monitoring, security,
performance, enterprise governance, and supervised AI automation can share
the same durable platform instead of becoming disconnected tools.
