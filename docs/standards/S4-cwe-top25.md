# S4: CWE Top 25 Most Dangerous Software Weaknesses (MITRE CWE view 1435) 2025

Imported by `node scripts/standards.ts --import cwe-top25` on 2026-12-06 from <https://cwe.mitre.org/data/csv/1435.csv.zip> (kept as `sources/cwe-top25-2025.csv`, SHA-256 `a0c3c340c27a9b0fee208e18df5ee8f9b1a83bbb0ba5afc1af34d2bd0d9dc550`). 25 rows. Licence: CWE Terms of Use, The MITRE Corporation.

Each row is mapped to the matrix controls that prove it, or to `exception: <why>`. Only the mapping column is edited by hand; `npm run check` re-parses the kept file and fails if a row, a count or a hash changes, or a mapping names no control.

| ID | Level | Requirement | Echo mapping |
|---|---|---|---|
| CWE-20 |  | Improper Input Validation | D01-07, D11-20 |
| CWE-22 |  | Improper Limitation of a Pathname to a Restricted Directory | D11-20 |
| CWE-77 |  | Improper Neutralization of Special Elements used in a Command | exception: the server runs no shell or interpreter on request input (no child_process or eval in apps/api) |
| CWE-78 |  | Improper Neutralization of Special Elements used in an OS Command | exception: the server runs no operating-system command on request input (no child_process in apps/api) |
| CWE-79 |  | Improper Neutralization of Input During Web Page Generation | D03-08, D11-20 |
| CWE-89 |  | Improper Neutralization of Special Elements used in an SQL Command | D11-20, D08-01 |
| CWE-94 |  | Improper Control of Generation of Code | D03-08, D11-20 |
| CWE-120 |  | Buffer Copy without Checking Size of Input | exception: memory-safety weakness; Echo runs no unmanaged code (TypeScript, SQL and the platform runtimes only); native modules are mapped with MASVS in Wave 6 (D08-18) |
| CWE-121 |  | Stack-based Buffer Overflow | exception: memory-safety weakness; Echo runs no unmanaged code (TypeScript, SQL and the platform runtimes only); native modules are mapped with MASVS in Wave 6 (D08-18) |
| CWE-122 |  | Heap-based Buffer Overflow | exception: memory-safety weakness; Echo runs no unmanaged code (TypeScript, SQL and the platform runtimes only); native modules are mapped with MASVS in Wave 6 (D08-18) |
| CWE-125 |  | Out-of-bounds Read | exception: memory-safety weakness; Echo runs no unmanaged code (TypeScript, SQL and the platform runtimes only); native modules are mapped with MASVS in Wave 6 (D08-18) |
| CWE-200 |  | Exposure of Sensitive Information to an Unauthorized Actor | D13-01, D10-05 |
| CWE-284 |  | Improper Access Control | D08-01, D08-02 |
| CWE-306 |  | Missing Authentication for Critical Functionality | D11-20, D08-07 |
| CWE-352 |  | Cross-Site Request Forgery | D08-11 |
| CWE-416 |  | Use After Free | exception: memory-safety weakness; Echo runs no unmanaged code (TypeScript, SQL and the platform runtimes only); native modules are mapped with MASVS in Wave 6 (D08-18) |
| CWE-434 |  | Unrestricted Upload of File with Dangerous Type | exception: Echo accepts no file uploads; media handling is mapped when cards carry images |
| CWE-476 |  | NULL Pointer Dereference | exception: memory-safety weakness; Echo runs no unmanaged code (TypeScript, SQL and the platform runtimes only); native modules are mapped with MASVS in Wave 6 (D08-18) |
| CWE-502 |  | Deserialization of Untrusted Data | D01-07 |
| CWE-639 |  | Authorization Bypass Through User-Controlled Key | D08-01, D10-05, D11-20 |
| CWE-770 |  | Allocation of Resources Without Limits or Throttling | D08-09, D04-12 |
| CWE-787 |  | Out-of-bounds Write | exception: memory-safety weakness; Echo runs no unmanaged code (TypeScript, SQL and the platform runtimes only); native modules are mapped with MASVS in Wave 6 (D08-18) |
| CWE-862 |  | Missing Authorization | D08-01, D11-20 |
| CWE-863 |  | Incorrect Authorization | D08-01, D08-07 |
| CWE-918 |  | Server-Side Request Forgery | D08-13 |
