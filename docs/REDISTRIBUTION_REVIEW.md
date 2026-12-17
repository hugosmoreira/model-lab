# Linux/amd64 redistribution review

**2026-12-17 · Hold container publication.** This inventory covers local
image `sha256:0f180c94cca8bfef700f46b30e0e5c7bbb635684ea4edbbe4c0ca45735aa8874`.
Its [security checks](CONTAINER_ADVISORY_REVIEW.md) passed. The separate
distribution review still needs a decision on browser terms, corresponding
source and attribution. No registry digest has been issued for this review.

## Chrome Headless Shell 159.0.8154.107

The [version manifest](https://googlechromelabs.github.io/chrome-for-testing/159.0.8154.107.json)
identifies the [Linux archive](https://storage.googleapis.com/chrome-for-testing-public/159.0.8154.107/linux64/chrome-headless-shell-linux64.zip).
The download matched the [runner pin](../runners/build-arena/browser-runtime.json).
The archive and installed image contain the same 2,293,456-byte
`LICENSE.headless_shell`. Its notices contain the tagged Chromium license
and references to FFmpeg, WebKit, Symphonia, the LGPL and the MPL.

| Checked input | SHA-256 |
| --- | --- |
| Linux archive | `1d9dc38e80e56bf5e2924cb884b0a28323657c10def0a600649c95b48a245fad` |
| Installed and archived notices | `fe9fd59e07a27efa69c816d4726b68564df93cd4b666eb81ac75df9dd61e2f92` |
| [Chromium LICENSE](https://chromium.googlesource.com/chromium/src/+/2a7b1f031fc4b877e64bbd3fd319b8ebe3d95db2/LICENSE) | `368cca1106be99d39ecd32a38d8305585d802a475effb66380b91ffc9bcf709b` |
| [DEPS](https://chromium.googlesource.com/chromium/src/+/2a7b1f031fc4b877e64bbd3fd319b8ebe3d95db2/DEPS) | `530508c4370e497b44557e040c9f526297be15004db490a1facdd1a023cd23b5` |
| [Headless build recipe](https://chromium.googlesource.com/chromium/src/+/2a7b1f031fc4b877e64bbd3fd319b8ebe3d95db2/headless/BUILD.gn) | `5b3111e622dfb2bf8b1dd09ce7bb914587156540a5885bc17acc3a8e66fe7fb3` |

The [release tag](https://chromium.googlesource.com/chromium/src/+/refs/tags/159.0.8154.107)
resolved to `2a7b1f031fc4b877e64bbd3fd319b8ebe3d95db2`. DEPS pins
[FFmpeg](https://chromium.googlesource.com/chromium/third_party/ffmpeg/+/50888952b9399d6f95316f19916d1a8ba31765d5).
These references identify candidate sources. The build flags, complete
component set and a usable source or relinking package remain unverified.
Do not reuse the September Chrome 153 records for this build.

**Decision required.** A [Chrome for Testing maintainer](https://github.com/GoogleChromeLabs/chrome-for-testing/issues/21)
points to the [Chrome terms](https://www.google.com/chrome/terms/) and
[Google terms](https://policies.google.com/terms?hl=en-US). That discussion
predates the [separate shell download](https://developer.chrome.com/docs/automation-and-testing/headless-chrome-shell).
Confirm permission for redistribution of this exact binary inside a public
image. If that cannot be established, evaluate a separately built Chromium
shell with a documented source and build chain. Require the same version floor,
checksum verification, browser isolation, rendering and offline tests for any replacement.

## Native packages

The [105-row inventory](native-package-sources.csv) joins the installed APK
name and version to each SPDX document's described package. All 104 distro
license declarations matched the APK records. Recipe references come from
`DESCRIBED_BY`. For 96 packages the file also lists HTTPS sources from
`GENERATED_FROM`. A reference alone does not verify accessibility, patches,
build inputs or the completeness of corresponding source.

- Eight documents lacked a direct source URL in that relationship. Check
  `PQC-MLDSA`, `PQC-MLKEM`, `PQC-RFC-10024`, `PQC-SLHDSA`, `wolfi-base`,
  `wolfi-baselayout`, `wolfi-keys` and `wolfi-openssl-cbom` against their
  packaging recipes and classify the files they actually install.
- The remaining package, `libexpat1-2.11.0_p1-r0`, uses the local
  [APKBUILD](../scripts/container/APKBUILD). Its two source URLs are from
  the [Dockerfile](../Dockerfile), which pins both inputs by SHA-256.
  Preserve the MIT notice, source patch and build material with that package.
- Thirty-eight declared expressions mention GPL, LGPL or MPL, including choices
  and exceptions. Determine the actual terms per installed component, including
  [GPLv2](https://opensource.org/license/gpl-2-0), [GPLv3](https://spdx.org/licenses/GPL-3.0-only.html),
  [LGPLv2.1](https://opensource.org/license/lgpl-2-1), [MPL 2.0](https://www.mozilla.org/en-US/MPL/2.0/)
  and the [GCC exception](https://spdx.org/licenses/GCC-exception-3.1.html).
  Collect the applicable source, modifications, build scripts and any required
  relinking materials. Verify a durable delivery method for the actual recipients.
- The [inventory script](../scripts/image_license_inventory.mjs) matched
  system notice files for Expat and Noto Emoji. Its filename check cannot
  establish notice coverage. Reconcile the other packages, including the
  eleven [OFL](https://openfontlicense.org/open-font-license-official-text/)
  declarations, against their upstream notices and retained attributions.

## JavaScript package notices

Of 37 installed pnpm packages, four lack a root filename match.

| Package | Evidence and remaining work |
| --- | --- |
| [@esbuild/linux-x64 0.28.2](https://registry.npmjs.org/@esbuild/linux-x64/0.28.2) | Its published revision matches the [esbuild license](https://github.com/evanw/esbuild/blob/609683d892977362a0f99026cb74b96263d728a9/LICENSE.md). The retained [supplement](../licenses/npm/esbuild-0.28.2-LICENSE.txt) has SHA-256 `b40ec5baec7bb34fa5b1c09521fa3cd52d5fad7adafed74932a2010d3612a681`. |
| [@next/env](https://registry.npmjs.org/@next/env/15.5.31) and [@next/swc-linux-x64-gnu](https://registry.npmjs.org/@next/swc-linux-x64-gnu/15.5.31) | Both declare MIT in the Next.js repository. The [15.5.31 license](https://github.com/vercel/next.js/blob/v15.5.31/license.md) and installed `next/license.md` match SHA-256 `ee765244e2d59f5234d474f62e0766fa0c8b99af967fdd4c0cb8dcb0c76ea224`. Check nested native components separately. |
| [client-only 0.0.1](https://registry.npmjs.org/client-only/0.0.1) | The package declares MIT and links to React. It lacks author, repository, revision and a complete notice. Retain the [archive review](../licenses/npm/RECONCILIATION.md) and obtain publisher-backed attribution or select a dependency with complete provenance. |

Before requesting release approval, repeat the [image inventory](../THIRD_PARTY_NOTICES.md)
and Docker checks on the exact candidate. Bind all notices, source delivery
instructions, applicable permission decisions and fresh scan reports to its
immutable identity. Any change to shipped files requires a new verification.
