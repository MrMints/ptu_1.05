# PTU 1.05 Classic · Alpha 2

**v1.0.0-alpha.2 · Test only · Foundry VTT 13.351**

Use a fresh Foundry user-data folder and a new disposable world. Keep this alpha separate from existing PTU systems, campaign data and The Forge. Skip world migrations.

## Install in Foundry

Open **Setup → Game Systems → Install System**. Paste the [raw GitHub manifest](https://raw.githubusercontent.com/MrMints/ptu_1.05/v1.0.0-alpha.2/system.json) into **Manifest URL**, then click **Install**.

```text
https://raw.githubusercontent.com/MrMints/ptu_1.05/v1.0.0-alpha.2/system.json
```

Confirm the title shows **PTU 1.05 Classic v1.0.0-alpha.2 (TEST ONLY)** before creating a world. If your regular worlds appear, stop and switch to an empty user-data folder.

For a manual installation, use the [complete system.zip](https://github.com/MrMints/ptu_1.05/releases/download/v1.0.0-alpha.2/system.zip) and [checksums](SHA256SUMS.txt). Close Foundry and extract the ZIP so that `Data/systems/ptu/system.json` is directly inside the new system folder. No earlier PTU installation is needed. GitHub's generated source archives contain release documentation and the manifest only.

## Changes and test limits

- Alpha 2 includes 427 earlier corrections and 28 more rule and species changes. It withholds 127 entries and repairs 25 habitat tables.
- All 32 missing item links are resolved. Held Items points to the matching boosters and plates. Confide appears once as TM100 at roll 32, priced at 1,000.
- The PTU browser and system compendium sheets show test-use labels. See the [catalog index](Catalog.csv) for individual entries. Amber labels indicate manual decisions or a scope hold. An asterisk flags a link to such an entry.
- The 7,268 packaged entries include 3,891 that require manual adjudication and 329 held from supported gameplay. The labels are advisory. Unsupported inherited entries may still appear. Only approved PTU 1.05 content through Generation 8 is in scope. Track Training and Orders expiry manually.

The package matches the verified R3 test ZIP byte for byte. Its internal references to private staging and pending publication describe the build before distribution. The [GitHub prerelease](https://github.com/MrMints/ptu_1.05/releases/tag/v1.0.0-alpha.2) provides the installation assets. This public alpha carries no production or campaign approval.

Offline verification covered all 15 compendiums, 124,395 distinct active source-target pairs, 2,298 roll-table links and 7,168 generated attack cases. Foundry 13.351 is the intended test target. The manifest declares minimum 13.345 and retains its inherited 13.350 verification marker. Native Foundry, Windows, multiplayer, migrations and upgrades remain untested on this build.

[Changes](CHANGELOG.md) · [Credits and ownership](CREDITS.md)
