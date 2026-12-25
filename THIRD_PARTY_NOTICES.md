# Third-party notices

MAX is one independent agent. It does not vendor the complete Kunomax or Aurotrone repositories. It selects and adapts a limited number of components and retains the applicable upstream license notices below.

## Kunomax

- Repository: https://github.com/aaravjaat72-hash/kunomax
- Selected areas reviewed: memory store, memory tool, persistence and memory threat scanning.
- License: MIT
- Copyright: Copyright (c) 2025 Nous Research
- License text: [THIRD_PARTY_LICENSES/KUNOMAX-MIT.txt](THIRD_PARTY_LICENSES/KUNOMAX-MIT.txt)

The curated-memory implementation in MAX is a Node.js rewrite informed by the selected Kunomax memory design. No upstream account credentials, OAuth client IDs, tokens or private user data are included. The upstream MIT notice includes an additional warning against reusing Nous Research OAuth client credentials; that warning is retained in the license file.

## Aurotrone

- Repository: https://github.com/aaravjaat72-hash/V2-auro
- Selected areas reviewed: browser extension and browser/CDP agent integration.
- License: MIT
- Copyright: Copyright (c) 2026 OpenClaw Foundation
- License text: [THIRD_PARTY_LICENSES/AUROTRONE-MIT.txt](THIRD_PARTY_LICENSES/AUROTRONE-MIT.txt)

MAX's browser adapter is a limited local CDP implementation adapted for this project's single-tool-registry model. The complete upstream Aurotrone source tree is not included.

## Other dependencies

MAX's current core uses Node.js built-ins and has no vendored dependency tree. Any future external package must be recorded in the package manifest and its required license notices preserved.

## MAX-authored material

The root [LICENSE](LICENSE) applies only to original MAX-authored source, configuration and documentation. It does not supersede the licenses of adapted third-party components listed above.
