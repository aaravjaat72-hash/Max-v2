# Third-party notices

MAX v2 imports source code from the following repositories. The original
license files are retained in the corresponding engine directories.

## Aurotrone

- Source snapshot: `V2-auro`
- Upstream project: [aurotrone/aurotrone](https://github.com/aurotrone/aurotrone)
- Local import path: `engines/aurotrone/`
- License: MIT
- Copyright notice in upstream license: Copyright (c) 2026 OpenClaw Foundation

The upstream MIT license applies to the imported Aurotrone material. The
original `LICENSE`, `THIRD_PARTY_NOTICES.md`, package manifests and other
upstream notices must remain intact. MAX does not claim ownership of this
source.

## Kunomax Agent

- Source snapshot: `kunomax`
- Upstream project: [aurotrone/kunomax](https://github.com/aurotrone/kunomax)
- Local import path: `engines/kunomax/`
- License: MIT
- Copyright notice in upstream license: Copyright (c) 2025 Nous Research

The upstream MIT license applies to the imported Kunomax material. The
original `LICENSE` and other notices must remain intact.

The upstream Kunomax license also contains a notice about third-party OAuth
credentials. MAX must use its own provider credentials and must not reuse
upstream service credentials, OAuth client IDs or private account material.

## Other dependencies

Both engines include many third-party dependencies. Their package manifests,
lockfiles and any bundled license/notice files are retained with the source.
Each dependency remains subject to its own license. This file is not a
substitute for those dependency notices.

## MAX-authored material

The root `LICENSE` applies only to original MAX-authored files. It does not
change the license of code under `engines/aurotrone/`, `engines/kunomax/`,
or any other third-party component with its own license.
