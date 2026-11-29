/**
 * Original Wish (Compendium.ptu.moves.Item.IhG2cFq2x7jzUzg8).
 * PTU 1.05 Core pp. 413 (Wish) and 219 (rounding).
 */
export function originalWishHealingAmount(recipientMaxHp) {
    if (!Number.isSafeInteger(recipientMaxHp) || recipientMaxHp < 0) {
        throw new RangeError("Recipient maximum HP must be a nonnegative safe integer.");
    }
    return Math.floor(recipientMaxHp / 2);
}

/**
 * Calculate a non-fainted recipient's gain against an explicit HP ceiling.
 * PTU 1.05 Core pp. 248, 250, 252, 413, and 219.
 */
export function calculateOriginalWishHealing(input) {
    const { currentHp, realMaxHp, effectiveCeiling, isFainted } = input ?? {};
    if (isFainted !== false ||
        ![currentHp, realMaxHp, effectiveCeiling].every(Number.isSafeInteger) ||
        currentHp <= 0 || currentHp > effectiveCeiling || effectiveCeiling > realMaxHp) {
        return { status: "unsupported" };
    }

    const gap = effectiveCeiling - currentHp;
    const amount = originalWishHealingAmount(realMaxHp);
    const gain = Math.min(amount, gap);
    return { status: "supported", amount, gain, finalHp: currentHp + gain };
}
