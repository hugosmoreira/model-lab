# Third-party notices and distribution inventory

Model Lab's own source is covered by [LICENSE](LICENSE), copyright 2026 Hugo
Moreira. Dependencies and bundled programs retain their own licenses. The OCI
image's `MIT` label describes Model Lab; it does not relicense the image's contents.

## Unreleased Linux/amd64 image reviewed on 2026-12-17

**Distribution review is open.** Use the `packagedLicenseInventory` and
`expatNotices` fields from the exact image's release report. The
[advisory review](docs/CONTAINER_ADVISORY_REVIEW.md) records the tested build.
The [redistribution review](docs/REDISTRIBUTION_REVIEW.md) matches the browser
notice, native package metadata and three npm notices to this build. It records
the remaining source, permission and attribution decisions.

- Node 22.24.0 retains its bundled terms in `/usr/local/LICENSE`. Playwright
  1.66.0 launches Chrome Headless Shell 159.0.8154.107. Its
  `/ms-playwright/159.0.8154.107/linux-x64/chrome-headless-shell-linux64/LICENSE.headless_shell`
  has SHA-256 `fe9fd59e07a27efa69c816d4726b68564df93cd4b666eb81ac75df9dd61e2f92`.
  Confirm redistribution terms and assemble covered source for this exact build.
  The September Chrome 153 source records apply only to that older build.
- The runtime retains the Wolfi package database and 104 SPDX files in
  `/var/lib/db/sbom/`. Collect and verify matching license texts and any
  required sources and relinking materials before distribution.
- The locally built `libexpat1-2.11.0_p1-r0` retains the MIT notice, changelog,
  build script, APKBUILD, [upstream patch](https://github.com/libexpat/libexpat/pull/1537)
  and source hashes in `/usr/share/doc/libexpat1/`.
- Of 37 installed pnpm packages, four have no file matching the root notice
  rule below. Check the applicable notices for `@esbuild/linux-x64@0.28.2`,
  `@next/env@15.5.31`, `@next/swc-linux-x64-gnu@15.5.31` and `client-only@0.0.1`.
  A missing filename match alone does not establish missing terms.

## Historical Debian inventory and release checklist

The following sections record the active filesystem of the Linux/amd64 candidate inspected
on 2026-09-18, image
`sha256:c6c3b6ef2ef58879b92447e5db0bdf90d32a26dd8d456eb23d8b5b0abf8d21e2`.
It uses Node 22.23.2, Playwright 1.63.0 and the official CfT headless-shell
153.0.8010.52 asset. The final release report must bind these records to the
publication digest. This image's supplemental notices and all four Expat license,
source and build-provenance files were verified. All-layer inspection confirms
the unused Sharp bundle and older Expat libraries are absent. The image records
a development snapshot, not an exact-commit release certification.

## Where the retained notices are

The candidate contains 37 installed pnpm packages, reduced from 335 by a frozen
production reinstall before runtime packaging. All 37 report license metadata;
four have no notice file matching
the inventory's package-root filename rule. This rule does not inspect source
headers or README text and is not, by itself, a finding that a license is absent.

| Distributed material | Location inside the image |
| --- | --- |
| JavaScript packages and platform bindings | `/app/node_modules/.pnpm/<package-resolution>/node_modules/<package>/`; retain their `LICENSE*`, `COPYING*`, `NOTICE*`, copyright files and embedded source notices |
| Node and its bundled components | `/usr/local/LICENSE` |
| Chromium headless shell and its component notices | `/ms-playwright/153.0.8010.52/linux-x64/chrome-headless-shell-linux64/LICENSE.headless_shell` (2,257,005 bytes; SHA-256 `b92247f7a44c14627ef5cbbe0aa6dcca4e4422b7c05e6f2c660054061a5e3da7`) |
| Debian libraries, utilities and fonts | `/usr/share/doc/<package>/copyright`; 172 such files were recorded, with referenced texts also under `/usr/share/common-licenses/` |
| Supplemental notices verified in this image | `/app/licenses/` and `/app/THIRD_PARTY_NOTICES.md`; 151 indexed files; [collection provenance](licenses/README.md) |

The image's JSON inventory records exact package versions, paths and notice
SHA-256 hashes. Generate it from the candidate, with networking disabled:

```sh
docker run --rm --network none --read-only --workdir /app \
  --entrypoint node IMAGE_DIGEST scripts/image_license_inventory.mjs > image-licenses.json
```

The inventory does not enumerate every nested Rust/C/C++ component. Global npm,
Corepack and `/pnpm` are absent from this candidate's active filesystem.
The runtime retains `tsx` for the CLI and TypeScript for Next's configuration
loader. ESLint, Prettier, Tailwind build tools and `stable-hash` are excluded
from every runtime image layer. The full development checkout still installs
its development dependencies and retains their notices.
Sharp and its `@img/sharp-*` bindings, Xvfb and the separate Playwright FFmpeg
program have been removed from the runtime. The saved-layer inventory confirms
Sharp and older Expat binaries are absent from all 14 image layers. The browser
still has its own FFmpeg component.

## Components requiring particular attention

| Component in this candidate | Recorded license and source reference | Distribution action |
| --- | --- | --- |
| CfT `chrome-headless-shell@153.0.8010.52` | Shipped Chromium BSD-style license plus collected component terms; [exact artifact/source evidence](licenses/chrome-headless-shell-153.0.8010.52/README.md) | Retain the complete notice. Establish the applicable headless-shell product terms and covered-source delivery route before binary publication. |
| `libexpat1@2.8.4-0modellab1` | MIT; unmodified [upstream 2.8.4](https://github.com/libexpat/libexpat/releases/tag/R_2_8_4), SHA-256 `656ae1cc8da3b4ea513bb4e254f33e6243938084c0ec6239da873376b09985a7` | The local same-ABI package replaces Debian's older parser. `/usr/share/doc/libexpat1/` retains `copyright`, `changelog`, `build-recipe.sh` and `source-provenance.txt`; final-image checks verify their hashes. |
| `caniuse-lite@1.0.30001806` | CC-BY-4.0; package author Ben Briggs; [Browserslist source](https://github.com/browserslist/caniuse-lite) and [Can I Use data](https://caniuse.com/) | Retain attribution and license notice. Record any changes to distributed data. Model Lab has not intentionally modified this installed package. |
| Debian base and Chromium dependencies | Mixed licenses. Inspected Debian notices include GPL-family terms in Bash/coreutils and MPL-2.0 in NSS. | Preserve the complete notices; record installed package/source versions and the applicable source delivery arrangements for the exact base image. |

MPL source availability and notice requirements are described in
[MPL 2.0 sections 3.1–3.4](https://www.mozilla.org/en-US/MPL/2.0/).
Attribution and change notices for the data package follow
[CC BY 4.0 section 3](https://creativecommons.org/licenses/by/4.0/legalcode.en).
These references supplement the actual component licenses; this index is not a
replacement for their full text or a completed source-distribution package.

The former development inventory also included MPL-licensed axe-core and
lightningcss, BlueOak-licensed minimatch and Python-licensed argparse. Their
standalone pnpm packages are absent from the current production inventory.
Keep all remaining package and embedded-component notices when copying or
trimming the image; a root-package count does not enumerate nested components.

## Open checks before publishing the container

1. **Complete browser distribution evidence.** The exact official headless-shell
   license and Chromium commit/DEPS are retained. The CfT dashboard's Apache
   license does not license its downloads; the maintainer's general CfT terms
   clarification predates the separate headless-shell asset. Resolve that
   product-terms scope and the covered-source/relinking arrangements for the
   actual browser build. The [browser evidence](licenses/chrome-headless-shell-153.0.8010.52/README.md)
   identifies the exact source commit and embedded FFmpeg revision, avoiding a
   generic source-version guess.
2. **Finish package notice reconciliation.** Exact upstream license texts for
   esbuild, the Next.js family and unrs-resolver are retained in
   [licenses/npm](licenses/npm/manifest.json). Esrecurse and imurmurhash already
   supplied full license terms in READMEs; those sections are now retained
   separately. Humanfs's Apache text is supplied from the same repository
   revision. The [eight-package follow-up](licenses/npm/RECONCILIATION.md)
   retained full declared terms and attribution for six packages, including
   byte-matched historical Keyv and DefinitelyTyped releases. Two precise
   upstream omissions remain: `client-only@0.0.1` has an MIT declaration but no
   author, full license or source revision; `stable-hash@0.0.5` names Shu Ding
   and MIT but its published archive and exact repository revision omit the
   full permission text. Published evidence is retained; no grant was invented.
   `stable-hash` is now absent from every runtime image layer, so its omission
   remains a development-checkout concern, not a blocker for this image.
   `client-only` is the one remaining installed-package notice gap; the other
   three root-filename checks have retained exact-version supplemental notices.
3. **Publish verifiable distribution evidence.** Attach the final image inventory,
   notice collection and version-matched source delivery information to the
   release. Verify recipients can retrieve the required material. Recheck if
   dependencies, base image, browser build, packaging or bundled tools change.

## Retained historical and optional-checkout evidence

The earlier candidate included Sharp's libvips bundle and Playwright's separate
FFmpeg program. They are absent from the current active runtime filesystem.
The 28 collected libvips archives, 87 original notices, four patches and complete
pinned packaging source remain useful for checkout installs or a future image
that restores Sharp. They are not evidence that the removed binary is still
shipped. Build the ignored review packet with
`python licenses/build_source_review_packet.py`; it includes per-file and archive
SHA-256 indexes and [specific unresolved build/source gaps](licenses/sharp-libvips-1.3.3/SOURCE_REVIEW_GAPS.md).
No source archive was uploaded or included in the image. These libvips-specific
gaps are not gates for an image proven to exclude the bundle from all layers.

Source publication and binary publication are separate release decisions. A
source-only GitHub release can present this code and the retained notices for
review without attaching a prebuilt container. The open checks above remain
gates for the proposed GHCR image; a source tag must not imply they passed. No
dependency was relicensed, and this review does not mark the binary distribution
ready for publication.
