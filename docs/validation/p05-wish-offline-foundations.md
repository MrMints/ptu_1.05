# P05 Original Wish verification

## Rule and GM workflow

For the standard Original Wish Move (`Compendium.ptu.moves.Item.IhG2cFq2x7jzUzg8`), the recipient recovers half its real maximum HP, rounded down, at the end of the caster’s next turn. Healing is limited by the recipient’s current effective HP ceiling. A recipient at 20/101 with a ceiling of 101 therefore recovers 50 HP. The Move is on PTU 1.05 Core p. 413, with rounding on p. 219 and HP, injury and recovery rules on pp. 248, 250 and 252. [PTU 1.05 Core](https://mirror.j0e.ca/dnd/pokemon/Core%20Ruleset.pdf)

In combat, select one distinct linked recipient, choose **Use** on the caster’s owned Original Wish and confirm the named recipient as GM. Confirmation records a pending receipt on that Actor. Use ordinary **Next Turn** to advance. The tracker follows the identified caster and combatant across the round boundary. PTU’s initiative update can reorder the tracker without consuming a turn when the round, active combatant and complete Actor/token membership still match. At the qualifying turn end, one recipient Actor update resolves the receipt and includes the new HP value when HP increases.

## Native verification

The following cases used the GM workflow on Foundry 13.351 with PTU 4.4.3. Each cast and its observed advances ran in one uninterrupted client session. The caster began at 33 HP.

| Case | Observed result |
| --- | --- |
| Stable within-round | Eevee acted first. Snorlax stayed at 20/101 after the cast and through the opening of Eevee’s round-2 turn. It reached 70/101 when that turn ended and stayed there at the next advance. Fresh readback after client reload confirmed the resolved receipt and 33 HP on Eevee. |
| Stable rollover | Kangaskhan’s initiative stayed at 9.06 ahead of Eevee’s 6.04. The round-1 cast left the recipient at 20/101 through the start of Eevee’s round-2 turn. The round-2 to round-3 rollover ended that turn and raised Kangaskhan to 70/101. A later turn end and fresh readback after reload confirmed the resolved result. Eevee stayed at 33 HP. |
| Interrupted reorder | Snorlax’s initiative changed from 20 to 3 at the receipt write. Round 2 opened on Eevee with the receipt pending at 20/101. The run stopped before Eevee’s turn ended. A later native export matched the held pending export byte for byte. The due turn was untested in this encounter. |
| Pre-repair reorder failure | In a separate encounter, Eevee’s first initiative was 6.19. Snorlax changed from 20 to 3 after the cast and stayed at 20/101 when round 2 opened on Eevee. When that turn ended, Snorlax was still at 20/101 with the same pending receipt. The run stopped at that failure. |
| Repaired reorder | In a fresh encounter, Eevee’s first initiative was 6.13. One cast reordered Snorlax from 20 to 3 while Eevee stayed active. The post-cast export and round-2 Eevee-opening export were byte-identical at 20/101 with the receipt pending. At the end of that turn, the same receipt resolved at 70/101. One more ordinary advance produced a byte-identical resolved export. Eevee’s entire final Actor export matched its 33-HP pre-cast export. |

The stable cases were accepted on November 23, 2026. The fresh reorder case was accepted on November 28, 2026 local time. The two temporary runtime files used for the repaired trial were restored to their original disk and served bytes, and the GM client reconnected. The earlier two reorder encounters were preserved.

## Offline coverage

The early foundations checkpoint exercised recipient update forwarding (one check), GM confirmation (six), the pending-use lifecycle (ten), and the within-round bridge (fourteen). Those counts describe the earlier revisions. The present five suites cover the following behavior.

- The real Actor update methods forward the synthetic receipt and supplied HP together. The test binds the unchanged foundation Actor and rules helper before extracting the relevant methods. [Recipient update test](../../tests/wish-recipient-update-payload.test.mjs)
- The GM confirmation checks the owned standard Move, caster, distinct recipient, combat and authority. Declining, dismissing or changing the target leaves the inputs intact. [Confirmation test](../../tests/wish-activation-confirmation.test.mjs)
- Pending receipt creation preserves HP and unrelated data, detects equivalent or conflicting replays and reconciles uncertain updates. [Pending-use lifecycle](../../tests/wish-pending-use-lifecycle.test.mjs)
- Settlement requires the correlated ordinary forward update and the outgoing combatant’s end-turn acknowledgment. The suite exercises stable and reordered turns, duplicate delivery and abstention on manual changes, uncertain callbacks, overlap, missing acknowledgment or replaced membership. [Turn and settlement test](../../tests/wish-forward-occurrence.test.mjs)
- Healing arithmetic covers integer rounding, the effective ceiling, invalid values and unsupported fainting states. [Healing amount test](../../tests/wish-healing-amount.test.mjs)

## Scope and manual adjudication

Acceptance covers the standard source-backed Move, a distinct linked recipient, and the three completed GM cases above. Self-targeting, replacement Pokémon, cross-client guarantees, storage atomicity and asynchronous hook subscriber completion remain unverified. If a receipt is left pending after an uncertain update or turn, reconcile the saved receipt, recipient HP and actual due turn before making a manual adjustment. PTU 05 remains open.
