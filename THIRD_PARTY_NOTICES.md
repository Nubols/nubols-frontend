# Third-party notices

The root MIT license covers Nubols' own code. Third-party components retain
their original copyright and license terms.

## Distributed assets

- **Nubols spiral mark**: adapted from Galaxy 4, Scientificons collection,
  uploaded by SVG Repo under CC0-1.0. Original: https://www.svgrepo.com/svg/54167/galaxy.
  Geometry comparison and file checksums are in `licenses/nubols-mark.json`.

- **Courier Prime**: SIL Open Font License 1.1. The font's original copyright,
  reserved names and terms are preserved in `licenses/CourierPrime-OFL.txt`.
- **Provider icons from LobeHub Icons**: MIT, copyright 2023 LobeHub.
  See `licenses/LobeHub-MIT.txt`. Pinned upstream revisions, individual source
  URLs and checksums are recorded in `licenses/provider-icons.json`.
- **KaTeX stylesheet and fonts**: MIT, copyright Khan Academy and other
  contributors. Bundled into the library CSS to render math. See
  `licenses/KaTeX-MIT.txt`.
- **Azure, Amazon Bedrock and Vertex AI icons from OpenCode**: MIT, copyright 2025
  opencode. See `licenses/OpenCode-MIT.txt` and the individual provenance records.
- **Meituan icon from Simple Icons**: CC0-1.0. See
  `licenses/SimpleIcons-CC0.txt` and the individual provenance record.

Provider and company names and logos identify integrations. They are not Nubols
assets and do not imply endorsement. Changes to display colors or SVG attributes
do not replace upstream notices.

## Package dependencies

The library externalizes its JavaScript dependencies; consumers install them
through their own package manager. Their packages contain their original license
files. Exact direct dependency versions, declared license identifiers and source
repositories for this snapshot are listed in
`licenses/npm-direct-dependencies.json`; `bun.lock` pins the complete dependency
graph. Preserve applicable notices when redistributing a compiled host that
bundles these dependencies. Review and regenerate the inventory when updating
dependencies; a declared license identifier alone is not a dependency audit.

Nubols' shaders and screenshots are project assets; the spiral mark has the
CC0 origin recorded above. UI reference
screenshots use the repository's mock transport, not captured customer sessions.
