# Security

If you find a security problem in Murekast, please report it privately, not in a public issue:

**[Report a vulnerability](https://github.com/Shiaulis/murekast/security/advisories/new)** (GitHub's private reporting; only the owner sees it).

Say what you did, what happened and what you expected. Please don't test against other people's data, and don't flood the demo at `murekast.telbin.dev`: its form sends real email and has a daily cap.

Murekast comes with no support and no promised response time. Reports are read, and a real problem in the code on `main` gets fixed there; there are no versions or releases to patch.

What the app does to protect itself is described in the README ("Adding to it": scripts and outside files, forms, suspected spam, held requests) and in [src/protection.ts](src/protection.ts).
