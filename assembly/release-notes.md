**Test only · Foundry VTT 13.351 · PTU 1.05 Classic v1.0.0-alpha.2**

Use a fresh local user-data folder and a new disposable world. Keep existing systems and campaign data separate. Do not migrate a world or install this build on The Forge.

## Install in Foundry

In **Setup → Game Systems → Install System**, use this [raw GitHub manifest](https://raw.githubusercontent.com/MrMints/ptu_1.05/a11c8da6014fb9d83f8c99d5f38427ce1153f3da/system.json) in **Manifest URL** and click **Install**.

```text
https://raw.githubusercontent.com/MrMints/ptu_1.05/a11c8da6014fb9d83f8c99d5f38427ce1153f3da/system.json
```

For manual setup, use the [complete system ZIP](https://github.com/MrMints/ptu_1.05/releases/download/v1.0.0-alpha.2/system.zip) and [checksums](https://github.com/MrMints/ptu_1.05/releases/download/v1.0.0-alpha.2/SHA256SUMS.txt). No earlier PTU installation is required. GitHub's automatic source archives only contain the release documentation and manifest.

## Changes

- Retained 427 earlier corrections and added 28 changes to rules and species.
- Resolved 87 dependency decisions and repaired 25 habitat tables. Withheld 127 records from the installer.
- Fixed 31 Type Booster and Plate links and retired the obsolete duplicate Confide result. Confide remains TM100, priced at 1,000.
- Added advisory browser and sheet labels. See the [catalog index](https://github.com/MrMints/ptu_1.05/blob/a11c8da6014fb9d83f8c99d5f38427ce1153f3da/Catalog.csv) for individual entries.

## Limits

Among 7,268 packaged entries, 3,891 require manual decisions and 329 remain on gameplay hold. Unsupported inherited records can still appear. Only approved PTU 1.05 content through Generation 8 is in scope. Check effects manually, including Training and Orders expiry.

Both builds produced identical ZIPs. Offline checks covered 15 packs, 124,395 distinct active links, 2,298 table references and 7,168 attack cases. Native launch, Windows, multiplayer, migrations and upgrades remain untested. The manifest minimum is 13.345 and its inherited verification marker is 13.350.

The attached ZIP is the exact R3 test build. Its private-staging wording describes the state before this prerelease. This is a public test distribution only.

**ZIP SHA-256** `13c3a7f754e508711f0f7987b7bcb2e097bc3f9a32de5e8515aad49507e38428`

Unofficial fork of [Pokémon Carbon](https://github.com/animenerdfreddurst/pokemon_carbon). [Credits and ownership](https://github.com/MrMints/ptu_1.05/blob/a11c8da6014fb9d83f8c99d5f38427ce1153f3da/CREDITS.md)
