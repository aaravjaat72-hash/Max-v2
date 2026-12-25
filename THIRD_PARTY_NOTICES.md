# Third-party notices

MAX v2 incorporates source code from the repositories below. Their source files retain their original license and copyright notices.

## Aurotrone

- Source snapshot: `V2-auro`
- Upstream project: [aurotrone/aurotrone](https://github.com/aurotrone/aurotrone)
- MAX source path: `modules/aurotrone/`
- License: MIT
- Copyright notice in upstream license: Copyright (c) 2026 OpenClaw Foundation

The MIT license applies to imported Aurotrone material. Preserve its original `LICENSE`, `THIRD_PARTY_NOTICES.md`, package manifests and all additional upstream notices. MAX does not claim ownership of this upstream material.

## Kunomax Agent

- Source snapshot: `kunomax`
- Upstream project: [aurotrone/kunomax](https://github.com/aurotrone/kunomax)
- MAX source path: `modules/kunomax/`
- License: MIT
- Copyright notice in upstream license: Copyright (c) 2025 Nous Research

The MIT license applies to imported Kunomax material. Preserve its original `LICENSE` and all additional notices.

The upstream Kunomax license also includes a notice concerning third-party OAuth credentials. MAX must use its own provider credentials and must not reuse upstream service credentials, OAuth client IDs or private account material.

## Other dependencies

Both incorporated codebases contain many third-party dependencies. Their package manifests, lockfiles and bundled license/notice files must be retained. Each dependency remains governed by its own license. This file is not a substitute for those dependency notices.

## MAX-authored material

The root `LICENSE` applies only to original MAX-authored code and documentation. It does not change the license of material under `modules/aurotrone/`, `modules/kunomax/` or any other third-party component with its own license.
