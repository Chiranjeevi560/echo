# G6: OpenSSF Scorecard checks v5.7.0

Imported by `node scripts/standards.ts --import scorecard` on 2026-12-06 from <https://raw.githubusercontent.com/ossf/scorecard/v5.7.0/docs/checks/internal/checks.yaml> (kept as `sources/scorecard-v5.7.0-checks.yaml`, SHA-256 `9690a648d8c043d5ccb074be2138c03f268387e7141901a616b13f837f356610`). 20 rows. Licence: Apache-2.0, OpenSSF Scorecard Authors.

Each row is mapped to the matrix controls that prove it, or to `exception: <why>`. Only the mapping column is edited by hand; `npm run check` re-parses the kept file and fails if a row, a count or a hash changes, or a mapping names no control.

| ID | Level | Requirement | Echo mapping |
|---|---|---|---|
| Maintained | High | Determines if the project is "actively maintained". | D11-09 |
| Dependency-Update-Tool | High | Determines if the project uses a dependency update tool. | D11-19, D11-21 |
| Binary-Artifacts | High | Determines if the project has generated executable (binary) artifacts in the source repository. | D11-19 |
| Branch-Protection | High | Determines if the default and release branches are protected with GitHub's branch protection settings. | D11-19 |
| CI-Tests | Low | Determines if the project runs tests before pull requests are merged. | D11-09 |
| CII-Best-Practices | Low | Determines if the project has an OpenSSF (formerly CII) Best Practices Badge. | exception: the OpenSSF Best Practices badge is applied for by the owner's account (owner task, ADR 0026) |
| Code-Review | High | Determines if the project requires human code review before pull requests (aka merge requests) are merged. | D11-19 |
| Contributors | Low | Determines if the project has a set of contributors from multiple organizations (e.g., companies). | exception: measures how many organisations contribute; not a control a one-owner project can engineer |
| Fuzzing | Medium | Determines if the project uses fuzzing. | D11-17 |
| Packaging | Medium | Determines if the project is published as a package that others can easily download, install, easily update, and uninstall. | exception: Echo publishes no package to a registry |
| Pinned-Dependencies | Medium | Determines if the project has declared and pinned the dependencies of its build process. | D11-01, D11-02 |
| SAST | Medium | Determines if the project uses static code analysis. | D11-20 |
| SBOM | Medium | Determines if the project maintains a Software Bill of Materials. | D11-12 |
| Security-Policy | Medium | Determines if the project has published a security policy. | D08-24, D08-10 |
| Signed-Releases | High | Determines if the project cryptographically signs release artifacts. | D11-13 |
| Token-Permissions | High | Determines if the project's workflows follow the principle of least privilege. | D11-02 |
| Vulnerabilities | High | Determines if the project has open, known unfixed vulnerabilities. | D11-15 |
| Dangerous-Workflow | Critical | Determines if the project's GitHub Action workflows avoid dangerous patterns. | D11-20 |
| License | Low | Determines if the project has defined a license. | exception: the repository's licence is the owner's decision; it stays public only until shortly before launch (ADR 0026 decision 6) |
| Webhooks | Critical | This check validates if the webhook defined in the repository has a token configured. | D11-19 |
