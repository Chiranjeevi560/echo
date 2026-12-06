# Security policy

Echo is a small team. We want to hear about any weakness in Echo, and we will not take action against anyone who
looks for one in good faith and follows this policy. It is served at `/security-policy` and named in
`/.well-known/security.txt` (RFC 9116) on every Echo server.

## How to report

- **Preferred:** GitHub's private vulnerability reporting for this repository:
  https://github.com/Chiranjeevi560/echo/security/advisories/new
- Or the `Contact:` address in `/.well-known/security.txt` on the server you tested.

Please include what you found, where (the URL or file), the steps to reproduce it, and what an attacker could do with
it. A short report is fine; we will ask if we need more. Do not put other people's data in a report.

## What we promise

- We reply within **3 business days**, and tell you what we will do within **10 business days**.
- We fix what you report: within **30 days** for critical and high severity, within **90 days** for the rest, and we
  tell you when it is fixed.
- We disclose together. We publish an advisory when the fix is out, crediting you if you wish. If a fix takes longer
  than **90 days**, you may publish your findings after telling us, as in Google Project Zero's policy.
- We have no paid bounty yet. We say so plainly rather than promise one.

## Safe harbour

If you act in good faith and within this policy, we consider your research authorised, we will not pursue or support
legal action against you, and we will tell anyone who does that you acted with our permission. Good faith means that
you:

- test only against your own account, or accounts whose owners agreed;
- stop as soon as you reach anyone else's data, keep none of it, and tell us;
- do not disrupt Echo for others: no denial of service, spam, or automated load beyond what a person would make;
- do not use social engineering, phishing or physical access against our people or our providers;
- give us a reasonable time to fix the problem before telling anyone else.

This does not bind third parties we do not control, such as our hosting or sign-in providers; their own policies
apply to their systems.

## Scope

In scope: the Echo API and web app, the Echo phone apps, the browser extension, and this repository's code.
Out of scope: reports from automated scanners with no shown impact, missing best-practice headers with no shown
impact, and issues in third-party services that are not caused by Echo's use of them.

## Supported versions

Only the newest release of each Echo app and the server running at its origin receive fixes.
