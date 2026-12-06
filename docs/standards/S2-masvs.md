# S2: OWASP Mobile Application Security Verification Standard 2.1.0

Imported by `node scripts/standards.ts --import masvs` on 2026-12-06 from <https://github.com/OWASP/masvs/releases/download/v2.1.0/OWASP_MASVS.cdx.json> (kept as `sources/masvs-2.1.0.cdx.json`, SHA-256 `abedfcdf6cbd38ffa30a2ae6fc9f98ad7cddff59f0ad35932117559a2a27e0ae`). 24 rows. Licence: CC BY-SA 4.0, OWASP Foundation.

Each row is mapped to the matrix controls that prove it, or to `exception: <why>`. Only the mapping column is edited by hand; `npm run check` re-parses the kept file and fails if a row, a count or a hash changes, or a mapping names no control.

| ID | Level | Requirement | Echo mapping |
|---|---|---|---|
| MASVS-STORAGE-1 |  | The app securely stores sensitive data. | D02-08, D02-10, D08-18 |
| MASVS-STORAGE-2 |  | The app prevents leakage of sensitive data. | D02-08, D08-18 |
| MASVS-CRYPTO-1 |  | The app employs current strong cryptography and uses it according to industry best practices. | D08-22, D08-18 |
| MASVS-CRYPTO-2 |  | The app performs key management according to industry best practices. | D08-22, D02-10 |
| MASVS-AUTH-1 |  | The app uses secure authentication and authorization protocols and follows the relevant best practices. | D08-08, D08-18 |
| MASVS-AUTH-2 |  | The app performs local authentication securely according to the platform best practices. | D02-11 |
| MASVS-AUTH-3 |  | The app secures sensitive operations with additional authentication. | D02-11, D08-07 |
| MASVS-NETWORK-1 |  | The app secures all network traffic according to the current best practices. | D08-18 |
| MASVS-NETWORK-2 |  | The app performs identity pinning for all remote endpoints under the developer's control. | D08-18 |
| MASVS-PLATFORM-1 |  | The app uses IPC mechanisms securely. | D02-12, D02-13 |
| MASVS-PLATFORM-2 |  | The app uses WebViews securely. | D09-20 |
| MASVS-PLATFORM-3 |  | The app uses the user interface securely. | D08-18 |
| MASVS-CODE-1 |  | The app requires an up-to-date platform version. | D02-20 |
| MASVS-CODE-2 |  | The app has a mechanism for enforcing app updates. | D11-16 |
| MASVS-CODE-3 |  | The app only uses software components without known vulnerabilities. | D11-15 |
| MASVS-CODE-4 |  | The app validates and sanitizes all untrusted inputs. | D01-02, D08-18 |
| MASVS-RESILIENCE-1 |  | The app validates the integrity of the platform. | D15-06, D08-18 |
| MASVS-RESILIENCE-2 |  | The app implements anti-tampering mechanisms. | D15-06, D08-18 |
| MASVS-RESILIENCE-3 |  | The app implements anti-static analysis mechanisms. | D15-06, D08-18 |
| MASVS-RESILIENCE-4 |  | The app implements anti-dynamic analysis techniques. | D15-06, D08-18 |
| MASVS-PRIVACY-1 |  | The app minimizes access to sensitive data and resources. | D09-21, D09-26 |
| MASVS-PRIVACY-2 |  | The app prevents identification of the user. | D05-15 |
| MASVS-PRIVACY-3 |  | The app is transparent about data collection and usage. | D09-06, D15-01 |
| MASVS-PRIVACY-4 |  | The app offers user control over their data. | D09-03, D09-07, D09-08 |
