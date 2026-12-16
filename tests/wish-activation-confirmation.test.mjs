import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstat, open } from "node:fs/promises";
import test from "node:test";
import { createContext, runInContext } from "node:vm";

const MOVE_SOURCE = {
    url: new URL("../src/module/item/move/document.js", import.meta.url),
    lf: { bytes: 11522, sha256: "50316b67c4205b3b40061e85bfc9a86bd364b9f8102f2f7d22e68ba73e3c853a" },
    crlf: { bytes: 11761, sha256: "1aa25d719719bd3d8007c038e4b735a2ccc11420d5899bc0bfd204e7533fe051" },
};
const CONFIRMATION = {
    lf: { bytes: 3974, sha256: "3c06671f992ab69f9a535b796193a95ee0e5a282c3b9d46105488b2604e95ccc" },
    crlf: { bytes: 4045, sha256: "803aec3706671cba6ac2ae0e0db3471451fb15ea4c043862aa2e1953a1f8fbaf" },
};
const ORIGINAL = "Compendium.ptu.moves.Item.IhG2cFq2x7jzUzg8";
const digest = value => createHash("sha256").update(value).digest("hex");
const stamp = stat => [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs];

// Bind the complete bytes and evaluate only the exact confirmation method.
async function readMethod() {
    const before = await lstat(MOVE_SOURCE.url, { bigint: true });
    assert.ok(before.isFile() && !before.isSymbolicLink());
    const encoding = before.size === BigInt(MOVE_SOURCE.lf.bytes) ? "lf" : "crlf";
    const pin = MOVE_SOURCE[encoding];
    assert.equal(before.size, BigInt(pin.bytes));
    const file = await open(MOVE_SOURCE.url, "r");
    try {
        assert.deepEqual(stamp(await file.stat({ bigint: true })), stamp(before));
        const raw = Buffer.alloc(pin.bytes);
        const { bytesRead } = await file.read(raw, 0, raw.length, 0);
        assert.equal(bytesRead, raw.length);
        assert.deepEqual(stamp(await file.stat({ bigint: true })), stamp(before));
        assert.deepEqual(stamp(await lstat(MOVE_SOURCE.url, { bigint: true })), stamp(before));
        assert.equal(digest(raw), pin.sha256);

        const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(raw);
        assert.ok(Buffer.from(source, "utf8").equals(raw));
        const eol = encoding === "lf" ? "\n" : "\r\n";
        const close = eol + "    }";
        const comment = "    /** Confirm an already-adjudicated original Wish use. */" + eol;
        const signature = "    async confirmOriginalWishActivation() {";
        const following = "    /** @override */" + eol + "    async use(options = {}) {";
        const start = source.indexOf(comment + signature);
        assert.ok(start >= 0);
        assert.equal(source.indexOf(comment + signature, start + 1), -1);
        const end = source.indexOf(close + eol + eol + following, start);
        assert.ok(end > start, "complete confirmation method before the Move action");
        const confirmation = source.slice(start, end + close.length);
        assert.equal(Buffer.byteLength(confirmation), CONFIRMATION[encoding].bytes);
        assert.equal(digest(confirmation), CONFIRMATION[encoding].sha256);
        return source.slice(start + comment.length + 4, end + close.length);
    } finally {
        await file.close();
    }
}

function fixture(method, answer = () => true) {
    const prompts = [];
    const unexpected = [];
    const permissionCalls = [];
    let ids = 0;
    let canUpdate = true;
    const forbidden = () => {
        unexpected.push("mutation or ordinary Move use");
        assert.fail("Unexpected mutation or ordinary Move use");
    };
    const writes = { update: forbidden, updateSource: forbidden, setFlag: forbidden, unsetFlag: forbidden,
        createEmbeddedDocuments: forbidden, deleteEmbeddedDocuments: forbidden };
    const hp = value => Object.freeze({ health: Object.freeze({ value }) });
    const user = { id: "fixture-gm", isGM: true, targets: new Set() };
    const caster = { ...writes, uuid: "Actor.caster", items: new Map(), primaryUpdater: user, system: hp(80) };
    const recipient = {
        ...writes,
        uuid: "Actor.recipient",
        name: "<Recipient & ally>",
        system: hp(20),
        canUserModify(by, action) {
            permissionCalls.push([by, action]);
            return by === user && action === "update" && canUpdate;
        },
    };
    const other = { ...recipient, uuid: "Actor.other" };
    const target = { actor: recipient, document: { ...writes, uuid: "Scene.fixture.Token.recipient" } };
    const otherTarget = { actor: other, document: { ...writes, uuid: "Scene.fixture.Token.other" } };
    user.targets.add(target);
    const combatant = { id: "fixture-combatant", actor: caster };
    const combat = { ...writes, uuid: "Combat.fixture", started: true, round: 2, turn: 0,
        combatant, turns: [combatant] };
    const game = { user, combat };
    const dialog = { confirm(options) { prompts.push(options); return answer(); } };
    const foundry = {
        applications: { api: { DialogV2: dialog } },
        utils: { randomID() { return "fixture-attestation-" + ++ids; } },
    };
    const context = createContext({ game, foundry });
    const PTUMove = runInContext("(class PTUMove {\n" + method + "\n})", context,
        { filename: "wish-activation-confirmation:move", timeout: 1_000 });
    assert.equal(Function.prototype.toString.call(PTUMove.prototype.confirmOriginalWishActivation), method);
    const move = Object.assign(Object.create(PTUMove.prototype), {
        ...writes, use: forbidden, id: "fixture-move", uuid: "Actor.caster.Item.fixture-move", type: "move", actor: caster,
        sourceId: ORIGINAL, _stats: Object.freeze({ compendiumSource: ORIGINAL }), flags: Object.freeze({}),
        system: Object.freeze({ frequency: "Daily x2", uses: Object.freeze({ value: 1 }) }),
    });
    caster.items.set(move.id, move);

    function snapshot() {
        return JSON.stringify({
            user: [game.user?.id, game.user?.isGM, [...user.targets].map(t => [t.actor?.uuid, t.document?.uuid])],
            caster: [caster.uuid, caster.system, caster.primaryUpdater?.id, [...caster.items.keys()]],
            recipient: [recipient.uuid, recipient.system, recipient.name, canUpdate],
            other: [other.uuid, other.system],
            combat: [game.combat?.uuid, game.combat?.started, game.combat?.round, game.combat?.turn,
                game.combat?.combatant?.id, game.combat?.combatant?.actor?.uuid, game.combat?.turns.map(c => c.id)],
            move: [move.id, move.uuid, move.type, move.sourceId, move._stats, move.flags, move.system],
        });
    }

    async function attestWithoutMutation() {
        const before = snapshot();
        const result = await move.confirmOriginalWishActivation();
        assert.equal(snapshot(), before);
        assert.deepEqual(unexpected, []);
        return result;
    }

    return { move, caster, recipient, target, otherTarget, combat, user, game, foundry, prompts, permissionCalls,
        unexpected, snapshot, attestWithoutMutation, ids: () => ids, revoke() { canUpdate = false; } };
}

const plain = value => ({ ...value });

test("Original Wish activation confirmation", { timeout: 5_000 }, async t => {
    const method = await readMethod();

    await t.test("explicit affirmation binds the original use and creates one attestation ID", async () => {
        const f = fixture(method);
        const result = await f.attestWithoutMutation();
        assert.deepEqual(plain(result), {
            outcome: "confirmed",
            confirmationId: "fixture-attestation-1",
            sourceId: ORIGINAL,
            moveUuid: f.move.uuid,
            casterUuid: f.caster.uuid,
            recipientUuid: f.recipient.uuid,
            recipientTokenUuid: f.target.document.uuid,
            combatUuid: f.combat.uuid,
            combatantId: f.combat.combatant.id,
            round: 2,
            turn: 0,
            userId: f.user.id,
        });
        assert.equal(f.ids(), 1);
        assert.deepEqual(f.permissionCalls, [[f.user, "update"], [f.user, "update"]]);
        assert.equal(f.prompts.length, 1);
        const [prompt] = f.prompts;
        assert.deepEqual(Object.keys(prompt).sort(), ["content", "rejectClose", "window"]);
        assert.equal(prompt.rejectClose, false);
        assert.match(prompt.content, /&lt;Recipient &amp; ally&gt; Actor\.recipient/);
        assert.match(prompt.content, /does not roll, spend or refund uses, or heal/);
        assert.ok(!prompt.content.includes(f.recipient.name));
    });

    await t.test("decline and dismissal cancel without issuing an attestation", async () => {
        for (const [reply, reason] of [[false, "declined"], [null, "closed"]]) {
            const f = fixture(method, () => reply);
            assert.deepEqual(plain(await f.attestWithoutMutation()), { outcome: "cancelled", reason });
            assert.equal(f.prompts.length, 1);
            assert.equal(f.prompts[0].rejectClose, false);
            assert.equal(f.ids(), 0);
        }
    });

    await t.test("unexpected responses and rejection stay unsupported", async () => {
        for (const reply of [1, "true", undefined, {}]) {
            const f = fixture(method, () => reply);
            const result = await f.attestWithoutMutation();
            assert.equal(result.outcome, "unsupported");
            assert.equal(result.reason, "unexpected-response");
            assert.equal(result.response, reply);
            assert.equal(f.ids(), 0);
        }
        const error = new Error("fixture prompt failure");
        const f = fixture(method, () => Promise.reject(error));
        const result = await f.attestWithoutMutation();
        assert.equal(result.outcome, "unsupported");
        assert.equal(result.reason, "confirmation-error");
        assert.equal(result.error, error);
        assert.equal(f.ids(), 0);
    });

    await t.test("invalid source, authority, recipient or occurrence stays unsupported before prompting", async () => {
        const invalid = [
            ["unqualified provenance", f => { f.move._stats = {}; }],
            ["conflicting provenance", f => { f.move.flags = { core: { sourceId: "Item.other" } }; }],
            ["unowned copy", f => f.caster.items.clear()],
            ["non-GM", f => { f.user.isGM = false; }],
            ["different primary updater", f => { f.caster.primaryUpdater = { id: "other-gm" }; }],
            ["no target", f => f.user.targets.clear()],
            ["multiple targets", f => f.user.targets.add(f.otherTarget)],
            ["self target", f => { f.target.actor = f.caster; }],
            ["target without token identity", f => { f.target.document = {}; }],
            ["recipient not writable", f => f.revoke()],
            ["combat not started", f => { f.combat.started = false; }],
            ["different active combatant", f => { f.combat.combatant.actor = f.recipient; }],
            ["inconsistent turn", f => { f.combat.turn = 1; }],
        ];
        for (const [label, change] of invalid) {
            const f = fixture(method);
            change(f);
            assert.equal((await f.attestWithoutMutation()).outcome, "unsupported", label);
            assert.equal(f.prompts.length, 0, label);
            assert.equal(f.ids(), 0, label);
        }
    });

    await t.test("a later affirmative reply cannot reuse changed target, permission or turn context", async () => {
        const changes = [
            f => { f.user.targets = new Set([f.otherTarget]); },
            f => { f.user.targets = new Set([{ actor: f.recipient, document: f.otherTarget.document }]); },
            f => f.revoke(),
            f => { f.combat.round += 1; },
            f => { f.caster.primaryUpdater = { id: "other-gm" }; },
        ];
        for (const change of changes) {
            let reply;
            const f = fixture(method, () => new Promise(resolve => { reply = resolve; }));
            const pending = f.move.confirmOriginalWishActivation();
            let intentionallyChanged;
            try {
                assert.equal(f.prompts.length, 1);
                assert.match(f.prompts[0].content, /Actor\.recipient/);
                change(f);
                intentionallyChanged = f.snapshot();
            } finally {
                reply?.(true);
            }
            assert.deepEqual(plain(await pending), { outcome: "unsupported", reason: "context-changed" });
            assert.equal(f.snapshot(), intentionallyChanged);
            assert.deepEqual(f.unexpected, []);
            assert.equal(f.prompts.length, 1);
            assert.equal(f.ids(), 0);
        }
    });
});
