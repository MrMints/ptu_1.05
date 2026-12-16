# PTU 1.05 Classic v1.0.0-alpha.1 — TEST ONLY

**Not ready for campaign use.** This repository snapshot contains only release documentation and checksums. GitHub's generated **Source code** archives are not the Foundry system. Use the deliberately attached `system.json` and `system.zip` assets once the prerelease is published.

## Install in Foundry

1. Open a separate Foundry VTT 13.351 installation profile or user-data folder. Never install over your current PTU system or use a live world. Do not use Forge for this test.
2. In **Setup → Game Systems → Install System**, paste the version-specific Manifest URL: `https://github.com/MrMints/ptu_1.05/releases/download/v1.0.0-alpha.1/system.json`. This URL is only usable after the prerelease is published. Foundry should then fetch the attached `system.zip`; no previous PTU installation is needed.
3. Confirm the system title says **TEST ONLY**, then create a new disposable world. If your normal worlds appear, stop and close the test instance. For manual setup, verify [the checksums](SHA256SUMS.txt); extract the ZIP to the new empty `Data/systems/ptu` directory with its `system.json` directly inside. Do not overwrite any working files.

Foundry v13.351 is the intended test target. The manifest declares minimum v13.345 and inherits a verified marker of v13.350. This exact build was checked offline, not launched or tested in Foundry or Windows.

## Included in this test

- Inactive Evasion modifiers are ignored for Pokémon and Trainers.
- Inactive Rage no longer blocks rolled Status Moves.
- Speed stages adjust existing positive Trainer movement grants.
- The Original Wish confirmation explains the Core rule; the GM still resolves it.
- Starter Training rechecks the current Trainer and requester before creating a grant.
- Agility Training suppresses the normal advisory only when the free-starter exception is supported by saved evidence.

Full Echoes of the Future, later offline fixes, the full rules audit and upgrade validation are not included. Inherited development compendiums still contain unsupported and unverified records, including Generation 9 or later. This is not a migration or production release.

[Credits and ownership](CREDITS.md) · [Checksums](SHA256SUMS.txt)
