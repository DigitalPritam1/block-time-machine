# Security policy

## Supported versions

Only the latest release on `main` receives fixes while the project is at 0.x.

## Reporting a problem

Please do not open a public issue for a security problem. Email
**contact@digitalpritam.in** with a description, the affected version and a
minimal reproduction. You should get an answer within 7 days.

## Scope

Block Time Machine runs registration files you give it as code, with your
user's permissions, the same way `node file.mjs` would. Only run it on
registration files you trust. Fixture files are only read and parsed, and
the HTML report escapes all fixture content; a fixture that executes script
in the report, or a run that writes to a fixture, is a security bug.
