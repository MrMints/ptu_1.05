import assert from "node:assert/strict";
import test from "node:test";
import { calculateOriginalWishHealing, originalWishHealingAmount } from "../src/util/wish-healing.js";

test("original Wish rounds down half of the recipient maximum HP", () => {
    const casterMaxHp = 80;
    const recipientMaxHp = 101;
    const recipientHp = 20;
    const amount = originalWishHealingAmount(recipientMaxHp);

    assert.equal(amount, 50);
    assert.equal(recipientHp + amount, 70);
    assert.notEqual(amount, Math.floor(casterMaxHp / 2));
});

test("original Wish handles the bounds of nonnegative safe integer HP", () => {
    assert.equal(originalWishHealingAmount(0), 0);
    assert.equal(originalWishHealingAmount(1), 0);
    assert.equal(originalWishHealingAmount(Number.MAX_SAFE_INTEGER), 4_503_599_627_370_495);
});

test("original Wish rejects invalid maximum HP without coercion", () => {
    const invalid = [
        -1, 101.5, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1,
        undefined, null, "101", true, 101n, [101],
    ];
    for (const value of invalid) {
        assert.throws(() => originalWishHealingAmount(value), RangeError);
    }
});

test("original Wish limits the gain to the gap below the supplied ceiling", () => {
    const maxSafe = Number.MAX_SAFE_INTEGER;
    const cases = [
        [90, 101, 101, 50, 11, 101],
        [101, 101, 101, 50, 0, 101],
        [20, 50, 35, 25, 15, 35],
        [20, 101, 101, 50, 50, 70],
        [maxSafe - 1, maxSafe, maxSafe, 4_503_599_627_370_495, 1, maxSafe],
    ];
    for (const [currentHp, realMaxHp, effectiveCeiling, amount, gain, finalHp] of cases) {
        const input = Object.freeze({ currentHp, realMaxHp, effectiveCeiling, isFainted: false });
        assert.deepEqual(calculateOriginalWishHealing(input), {
            status: "supported", amount, gain, finalHp,
        });
    }
});

test("original Wish leaves unsupported ceiling and fainting states unresolved", () => {
    const base = { currentHp: 20, realMaxHp: 50, effectiveCeiling: 35, isFainted: false };
    const unsupported = [
        { currentHp: 0, realMaxHp: 101, effectiveCeiling: 101, isFainted: false },
        { currentHp: 0, realMaxHp: 0, effectiveCeiling: 0, isFainted: false },
        { ...base, currentHp: 36 },
        { ...base, effectiveCeiling: undefined },
        { ...base, effectiveCeiling: 51 },
        { ...base, isFainted: true },
        { ...base, isFainted: undefined },
        { ...base, isFainted: 0 },
    ];
    for (const input of unsupported) {
        assert.deepEqual(calculateOriginalWishHealing(Object.freeze(input)), { status: "unsupported" });
    }
    assert.deepEqual(calculateOriginalWishHealing(), { status: "unsupported" });
});

test("original Wish ceiling calculation rejects invalid HP numbers without coercion", () => {
    const base = { currentHp: 20, realMaxHp: 50, effectiveCeiling: 35, isFainted: false };
    const invalid = [-1, 20.5, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1, "20", null];
    for (const field of ["currentHp", "realMaxHp", "effectiveCeiling"]) {
        for (const value of invalid) {
            assert.deepEqual(calculateOriginalWishHealing({ ...base, [field]: value }), {
                status: "unsupported",
            });
        }
    }
});
