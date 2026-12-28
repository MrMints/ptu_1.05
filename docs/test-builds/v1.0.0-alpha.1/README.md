# PTU 1.05 Classic v1.0.0-alpha.1 — TEST ONLY

**Not ready for use.** Do not install this over your normal PTU system, open or import a campaign, upgrade a world, or use it on Forge. This is the offline Recovery Seven Fixes behavior with alpha metadata, not a complete rules conversion.

## What is available here

**This is a version overlay and test guide, not a downloadable system ZIP, a GitHub Release, or a tag.** Nothing here installs on its own. You need the exact Recovery Seven Fixes ZIP already delivered privately; if you have the four parts, reconstruct them with those instructions first. Do not substitute your installed PTU, a source ZIP, or another version.

## Windows: disposable local Foundry v13.351 test

1. Open [`system.json`](system.json) and use GitHub’s **Download raw file** button. Save it as `system.json`, not as an HTML page or `system.json.txt`. In PowerShell, use `Get-FileHash -LiteralPath 'path\to\file' -Algorithm SHA256` to verify both inputs:

   | File | SHA-256 |
   | --- | --- |
   | Exact private `PTU-Recovery-Seven-Fixes.zip` | `66e5c579c9b26290fa3a3439b2756cfdecc07bd9bfd5830a14c4a0f83fb225c2` |
   | Alpha overlay `system.json` | `a477d78f947874fafa93805283adc59db387fdd8ec4b75ef0d2a455a1eb7c07c` |

   Stop if either hash differs. Allow at least 4 GB free if you are keeping the four parts, joined ZIP, and extracted files.

2. Close Foundry. Under a new short local folder you own (not OneDrive, a junction, or your regular Foundry data), create an empty `Data\systems\ptu` directory. Use **Extract All** on the verified Seven Fixes ZIP into that directory. Its original `system.json` should sit directly under `Data\systems\ptu` and hash to `9ab4e4ace0ee542a83cbfc7b18b4cc5b3bc3b84515aaf85219ebb98860ad74f2`. **Replace only that newly extracted file** with the matching alpha overlay, then recheck the copied file against the alpha hash from step 1. If the root is not new or the original hash does not match, stop. Example path: `C:\PTUAlpha1\Data\systems\ptu\system.json`.
3. Use a separate desktop shortcut to the licensed Foundry v13.351 executable. Append `--dataPath="C:\PTUAlpha1" --noupnp` to the executable's quoted target (adjust to your own new folder). The data path is the parent of `Data`. This is the documented [Foundry temporary command-line path](https://foundryvtt.com/article/configuration/); keep your normal shortcut unchanged. Keep the test local with no port forwarding.
4. On Setup, check the **TEST ONLY** system title and version `1.0.0-alpha.1`, then create a brand-new throwaway world. Stop if your real worlds appear or Foundry asks to migrate an existing world. To undo the test, close Foundry and go back to your normal shortcut. The unused test folder can be reviewed and discarded separately; do not remove the real Data folder.

No manifest URL or automatic update route is provided. The inherited compatibility fields are minimum 13.345 and declared verified 13.350; 13.351 is the intended test target, not a fresh test claim. ZIP structure and unchanged files were checked offline; Windows launch, compatibility, rendering, and gameplay were not tested.

## Included

1. Pokémon inactive Evasion modifiers are not applied.
2. The inherited Rage modifier is not applied to rolled Status Moves when inactive.
3. Trainer inactive Evasion modifiers are not applied.
4. Existing positive Trainer movement grants receive the Speed-stage adjustment.
5. The Original Wish confirmation explains its Core rule and leaves adjudication/frequency manual.
6. Learner Starter Training grant rechecks the current canonical Trainer and requesting user's authority before dispatch.
7. Agility Training shows the free-starter prerequisite exception only with matching saved grant evidence.

**Not included:** complete Echoes of the Future, full source/errata/Move audits, later XP/quote/zero damage/inventory/level-up fixes, synthetic Move correction, and complete system compatibility validation. Inherited development compendiums, including out-of-scope Generation 9 records, are still present in the private base. They are not supported or included in this overlay. This package is not a migration or upgrade path.

