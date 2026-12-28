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

This build retains inherited records for compatibility, including unsupported content from Generation 9 or later. Content filtering remains incomplete. The fixed audit cohort is separate from the full compendium inventory. The historical audit still lacks the original membership proof for two non-Move rows. No release tag or public download is implied by this manifest. Do not use a normal source checkout as a replacement for the packaged build.

Core references include pp. 33, 60, 86, 88, 108, 200–205, 236–243, 305, 399 and 413. Optional revisions remain separate. No rulebooks or world data are included.

## Evidence before publication

The candidate contains 6,877 archive entries. Of these, 6,835 match the Seven Fixes input byte for byte. Eight rebuilt packs passed two readbacks from fresh copies. The version in the staged manifest agrees with the embedded manifest and the proposed release tag. No tag has been created.

| Proposed asset | Bytes | SHA-256 |
| --- | ---: | --- |
| `system.json` | 4728 | `d2bf92414517019c5e22e23e55e19294b5cc2c0b1e12aa77fc89bc2df71683a5` |
| `system.zip` | 1115086554 | `0344efa59277a89a99f55b4231e522e268a37e6aec409ae84ee4e91d17f94cec` |

The [61-record audit](../../validation/2026-12-27-core-61.md) describes the checked rules and outstanding evidence. This documentation branch does not contain the standalone test ZIP. A standard development build will not reproduce the candidate.

Before publication, reconcile unsupported content, validate the exact candidate on an isolated Foundry installation, and record the release decision. If any asset changes, repeat the checks and replace both hashes. Do not redirect existing installers to an absent tag.
