# Web Graphify knowledge implementation plan

Goal: use the same Graphify 0.9.121 version as Android, while preserving UA and the existing release path.

- Install the pinned official skill, Ponytail and selected Superpowers skills in the existing discovery layout.
- Exclude release archives, vendor assets, generated output and sensitive material.
- Reuse Android bootstrap and integrity checks adapted to the web-src tree.
- Generate the web graph on GitHub Actions and validate nodes, edges, confidence, portable paths, privacy exclusions and freshness.
- Upload only portable graph/manifest/coverage as workflow artifacts; persist verified output on the dedicated setup branch.
- Compare against Android release/onboarding-v29121-promotion (not outdated main). Use bounded queries for each feature, verify code and Supabase contracts; no feature implementation or database modifications in this change.
- Existing Web UA graph, APK, Pages workflow, application source and production remain untouched.
- CI success and actual generated graph are required before declaring the setup complete.
