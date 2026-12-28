# PTU 1.05 Classic v1.0.0-alpha.2

**Private test candidate • December 27, 2026 • Foundry VTT v13.351**

Use a new, empty local user-data directory and a throwaway world. Keep this build away from campaign data, previous installations and Forge. The proposed update URLs will only work after publication. This is an offline build. Windows and Foundry launch, gameplay, transfers and migrations still need independent verification.

## What to check

- The build carries forward the Seven Fixes baseline and 415 reviewed source changes across eight packs. Twelve additional Struggle accuracy corrections bring the changed document count to 427. Original document IDs remain in place.
- Treat the 11 maneuvers as actions. Six require accuracy and five use manual resolution. Opposed checks, action costs, conditional access and special outcomes remain manual. Check the updated Intercepts and Manipulate. Grapple has a list of modifier selectors for Wrap.
- Learn the general Hidden Power entry. Record the first d20 result, reroll 19 or 20, and retain the type for that Pokémon. The 18 forms are references. Apply any specific authorized exception separately.
- Use generated Struggle attacks. Base AC 4 and DB 4 become AC 3 and DB 5 at Expert Combat under the standard rule. No same-type bonus applies. Check that Telekinetic leaves ordinary melee available beside the Focus-range choices.
- Dilettante Rank 1 uses manual choices. Choose one of 22 Edges and one of 18 General Features, including the four Training options. Waive only Skill prerequisites. Record each direct Skill substitution separately. Neither choice is automatically granted.
- Use the Mentor Feature to award 3 Tutor Points once per Pokémon after checking ownership and prior awards, including transfers. The Pokémon Edge helper is a marker with no new automatic points. Existing copies can already contribute points. Never add them twice.
- The PTU browser and standard pack drops filter references. Saved items are not rewritten. Arbitrary macros, stripped provenance, imports and every nested grant path have not been certified. Manual rules still apply.

## Publication remains pending

This build retains inherited records for compatibility, including unsupported content from Generation 9 or later. Content filtering remains incomplete. The fixed audit cohort is separate from the full compendium inventory. The completed Core audit preserves two historical exceptions. No release tag or public download is implied by this manifest. Do not use a normal source checkout as a replacement for the packaged build.

Core references include pp. 33, 60, 86, 88, 108, 200–205, 236–243, 305, 399 and 413. Optional revisions remain separate. No rulebooks or world data are included.

## Evidence before publication

The candidate contains 6,877 archive entries. Of these, 6,835 match the Seven Fixes input byte for byte. Eight rebuilt packs passed two readbacks from fresh copies. The version in the staged manifest agrees with the embedded manifest and the proposed release tag. No tag has been created.

| Proposed asset | Bytes | SHA-256 |
| --- | ---: | --- |
| `system.json` | 4728 | `d2bf92414517019c5e22e23e55e19294b5cc2c0b1e12aa77fc89bc2df71683a5` |
| `system.zip` | 1115086554 | `0344efa59277a89a99f55b4231e522e268a37e6aec409ae84ee4e91d17f94cec` |

The [completed 61-record audit](../../validation/2026-12-27-core-61.md) describes the checked rules and the two historical exceptions. This documentation branch does not contain the standalone test ZIP. A standard development build will not reproduce the candidate.

## Release checks

**27 December 2026 · Held for content corrections.** The results below apply to the two asset hashes above. The three saved parts and assembly kit were retrieved again and verified against the recorded checksums. The Python assembler reproduced the ZIP byte for byte and refused to overwrite it on a second run.

| Check | Result |
| --- | --- |
| Archive and manifest | All 6,877 entries matched the recorded digest of paths and contents. The external and internal manifests match. All declared scripts, styles, modules, languages and 15 pack paths are present. The version and proposed v-prefixed URLs agree. |
| Compendiums | All 10,185 keys were preserved. Compared with Seven Fixes, 427 values changed across eight packs and 9,758 stayed identical. Readback matched the 23 corrected records and 38 unchanged records in the completed review. |
| Isolated behavior | The packaged code passed 896 skill and capability combinations, 7,168 generated attacks, 40 Dilettante choices and two unchanged controls. The 59 Move references and one marker were blocked on both tested standalone paths. |
| Supported content | Failed. All 124 [source exclusions](../../data/record-source-classification.json) remain in the packs. The [three standalone guards](../../data/supported-content-scope.json) worked in isolation. The [supported-content check](../../../tools/content-scope.mjs) refuses the candidate. |
| New Move selection | Failed. With default source settings, the packaged Move browser returned Asteroid Shot and both spellings of Bubble Beam in simulated GM and player contexts. Both drop and compendium import checks accepted these records. |
| Native verification | Deferred. The target is Foundry 13.351. The manifest retains its inherited 13.350 verified marker. Windows assembly, installation, transfers and migrations were not exercised. |

### Source exclusions and new selection

The original source reviews mark 122 species, one effect and one reference as excluded. All 124 IDs and document hashes match the extracted packs. The runtime scope list covers two of these species and the effect. With the default source settings, the packaged Species tab returned the other 120 excluded species in both simulated GM and player contexts. The evidence comes from the [original three](../../data/record-source-review/known-exclusions.json), [113 species](../../data/record-source-review/species-scope.json), [seven additional species](../../data/record-source-review/species-unmatched.json) and [one reference](../../data/record-source-review/references-c.json).

The isolated generator also allowed Applin (`species.A0sBewaxj0epSaUU`) to reach Dipplin at level 20 with a random draw of 0.99, and Hydrapple at level 40. Turning off evolution preserved Applin. These tests stopped before actor creation. Across the packs, nine other records have 11 direct UUID links to excluded targets. Check those references before changing a release copy.

The supported-content inventory separately reports 87 dependencies awaiting approval. All 87 targets exist and have [prior relationship reviews](../../data/record-dependency-review.json). Sixty-nine target hashes are unchanged and 18 Move targets changed in the candidate. Source review and release approval remain separate.

### Reproduce the content findings

Using a disposable extraction of the ZIP above, inspect the Moves pack by document ID. Run the [browser](../../../src/module/apps/compendium-browser/tabs/moves.js) against the packaged pack index with the default source settings. Check both the drop and compendium import paths. The offline check used the packaged methods with simulated Foundry objects.

- `moves.5tMneV1YLxv83bsb` is Asteroid Shot. It must be excluded from new selection. Three species reference the ID.
- `moves.0O3ntZlEtOYU7vqT` is Bubble Beam with Damage Base 8 (Core p. 432). Its older spelling, `moves.MkQLfqYsti5jwzTm`, appears as a second choice with Damage Base 7. Eleven species and two Features link to the older ID. Preserve those references and saved copies while reconciling the two entries.

### Release metadata

Alpha 1 is the published test release. [PR 5](https://github.com/MrMints/ptu_1.05/pull/5) also targets Alpha 1. The development branch still builds 4.4.3. Its draft workflow expects an unprefixed version in the download URL and a dated changelog heading with a hyphen. The candidate uses a v-prefixed tag and a parenthesized date. Running that workflow against the development branch would not reproduce this candidate.

Keep existing install links in place until the replacement assets are approved and publicly reachable. Recheck content scope, references, the dated changelog, both manifests and new checksums after any rebuild. A release decision is separate from closing the audit.
