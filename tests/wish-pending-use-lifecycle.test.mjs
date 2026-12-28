import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstat, open } from "node:fs/promises";
import test from "node:test";

const MOVE = {
    path: "src/module/item/move/document.js",
    lf: { bytes: 11522, sha256: "50316b67c4205b3b40061e85bfc9a86bd364b9f8102f2f7d22e68ba73e3c853a" },
    crlf: { bytes: 11761, sha256: "1aa25d719719bd3d8007c038e4b735a2ccc11420d5899bc0bfd204e7533fe051" },
};
const HELPER = {
    path: "src/util/wish.js",
    lf: { bytes: 36835, sha256: "1aaa207b7542cfce9cf3bc15aecca24ac0de328feed3a54fd4369b4699264e67" },
    crlf: { bytes: 37542, sha256: "ae701cc436eb5beb8814d90e230f338cb8500c8679ac561d261f4d34b69a8ad0" },
};
const HEALING = {
    path: "src/util/wish-healing.js",
    lf: { bytes: 1136, sha256: "4acc4977cc623946f81676c8dd3ec28276ee6ba9bf27f25f68bb6be1fc2bafa4" },
    crlf: { bytes: 1164, sha256: "b4eb3b9c16079707d6a58ef38a93b500ddb6b0a13b1d0193947031c8e08191f3" },
};
const CONFIRM = {
    lf: { bytes: 3974, sha256: "3c06671f992ab69f9a535b796193a95ee0e5a282c3b9d46105488b2604e95ccc" },
    crlf: { bytes: 4045, sha256: "803aec3706671cba6ac2ae0e0db3471451fb15ea4c043862aa2e1953a1f8fbaf" },
};
const RECORD = {
    lf: { bytes: 263, sha256: "e6f36a50d1af0c7f9f4b2ebc9e086148a1b04171dc449539b19c318a902a9f5e" },
    crlf: { bytes: 266, sha256: "5e9b3a0963b96a6010298efca256912eb9fc175d3ddaddbceb3e07905f19bf37" },
};
const ORIGINAL = "Compendium.ptu.moves.Item.IhG2cFq2x7jzUzg8";
const FLAG = "pendingOriginalWishUse";
const FLAG_PATH = "flags.ptu." + FLAG;
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function verify(bytes, bindings, label) {
    const pin = bytes.length === bindings.lf.bytes ? bindings.lf : bindings.crlf;
    assert.equal(bytes.length, pin.bytes, label + " length");
    assert.equal(createHash("sha256").update(bytes).digest("hex"), pin.sha256, label + " SHA-256");
}

function sameFile(a, b) {
    return a.dev === b.dev && a.ino === b.ino && a.size === b.size &&
        a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
}

async function readPinned(pin) {
    const url = new URL("../" + pin.path, import.meta.url);
    const before = await lstat(url, { bigint: true });
    assert.ok(before.isFile() && !before.isSymbolicLink());
    const extent = before.size === BigInt(pin.lf.bytes) ? pin.lf.bytes : pin.crlf.bytes;
    assert.equal(before.size, BigInt(extent), pin.path + " extent");
    const bytes = Buffer.alloc(extent);
    const file = await open(url, "r");
    try {
        assert.ok(sameFile(before, await file.stat({ bigint: true })), pin.path);
        let offset = 0;
        while (offset < bytes.length) {
            const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
            assert.ok(bytesRead > 0, pin.path + " short read");
            offset += bytesRead;
        }
        assert.ok(sameFile(before, await file.stat({ bigint: true })), pin.path);
    } finally {
        await file.close();
    }
    const after = await lstat(url, { bigint: true });
    assert.ok(after.isFile() && sameFile(before, after), pin.path);
    verify(bytes, pin, pin.path);
    const source = utf8.decode(bytes);
    assert.ok(Buffer.from(source, "utf8").equals(bytes));
    return source;
}

function extractMethods(move) {
    const eol = move.includes("\r\n") ? "\r\n" : "\n";
    const blank = eol + eol;
    const confirmStart = "    /** Confirm an already-adjudicated original Wish use. */" + eol;
    const useStart = blank + "    /** @override */" + eol + "    async use(options = {}) {";
    const recordStart = blank + "    /** Record a GM-confirmed original Wish use. Replay only inspects an earlier receipt. */" + eol;
    const tail = eol + "}" + blank + "export { PTUMove }";
    for (const mark of [confirmStart, useStart, recordStart, tail]) {
        assert.equal(move.split(mark).length, 2, "unique Move method boundary " + mark);
    }
    const from = move.indexOf(confirmStart);
    const confirmEnd = move.indexOf(useStart);
    const recordFrom = move.indexOf(recordStart);
    const recordEnd = move.indexOf(tail);
    assert.ok(from < confirmEnd && confirmEnd < recordFrom && recordFrom < recordEnd);
    const confirmation = move.slice(from, confirmEnd);
    const record = move.slice(recordFrom + blank.length, recordEnd);
    verify(Buffer.from(confirmation, "utf8"), CONFIRM, "existing confirmation method");
    verify(Buffer.from(record, "utf8"), RECORD, "new recording method");
    return { confirmation, record };
}

function moduleUrl(source, fragment = "") {
    return "data:text/javascript;base64," + Buffer.from(source, "utf8").toString("base64") + fragment;
}

function fixtureLoader(methods, helper, healing) {
    let graph = 0;
    const specifier = '"./wish-healing.js"';
    assert.equal(helper.split(specifier).length, 2);
    const linkedHelper = helper.replace(specifier, JSON.stringify(moduleUrl(healing)));
    return async () => {
        // A fresh module graph also models losing client-local write evidence on reload.
        const helperUrl = JSON.stringify(moduleUrl(linkedHelper, "#fixture-" + ++graph));
        const { makeMove } = await import(moduleUrl(
            "import { recordOriginalWishUse } from " + helperUrl + ";\n"
            + "export function makeMove(game, foundry) {\n"
            + "    return class PTUMove {\n"
            + methods.confirmation + "\n" + methods.record + "\n"
            + "    };\n}\n",
        ));
        return makeMove;
    };
}

function deferred() {
    let resolve;
    const promise = new Promise(done => { resolve = done; });
    return { promise, resolve };
}

async function fixture(loadMove, options = {}) {
    const prompts = [];
    const writes = [];
    const unexpected = [];
    const prompted = deferred();
    let ids = 0;
    let permission = true;
    let answer = () => true;
    if (options.answer) answer = options.answer;

    const prohibit = label => () => {
        unexpected.push(label);
        assert.fail("Unexpected method " + label);
    };
    const blocked = {
        updateSource: prohibit("updateSource"),
        setFlag: prohibit("setFlag"),
        unsetFlag: prohibit("unsetFlag"),
        createEmbeddedDocuments: prohibit("createEmbeddedDocuments"),
        updateEmbeddedDocuments: prohibit("updateEmbeddedDocuments"),
        deleteEmbeddedDocuments: prohibit("deleteEmbeddedDocuments"),
    };
    const hp = (value, max) => Object.freeze({ health: Object.freeze({ value, max }) });
    const user = { id: "fixture-gm", isGM: true, targets: new Set() };
    const caster = {
        ...blocked, update: prohibit("caster.update"), delete: prohibit("caster.delete"),
        id: "caster", uuid: "Actor.caster", items: new Map(), primaryUpdater: user, system: hp(80, 80),
        flags: { ptu: { unrelated: "caster flag" } },
    };
    const recipient = {
        ...blocked, delete: prohibit("recipient.delete"),
        id: "recipient", uuid: "Actor.recipient", name: "Synthetic recipient", system: hp(20, 101),
        flags: { ptu: { unrelated: "recipient flag" }, fixture: { unaffected: true } },
        canUserModify(by, action) { return permission && by === user && action === "update"; },
        getFlag(scope, name) {
            assert.equal(scope, "ptu");
            assert.equal(name, FLAG);
            return this.flags.ptu[name];
        },
        async update(changes) {
            writes.push({ receiver: this, changes: structuredClone(changes) });
            assert.strictEqual(this, recipient);
            assert.deepEqual(Object.keys(changes), [FLAG_PATH], "only the pending flag is submitted");
            const apply = (receipt = changes[FLAG_PATH]) => { this.flags.ptu[FLAG] = structuredClone(receipt); };
            if (options.update) return options.update({ recipient: this, changes, apply });
            apply();
            return this;
        },
    };
    const other = {
        ...blocked, id: "other", uuid: "Actor.other", system: hp(33, 55),
        update: prohibit("other.update"), delete: prohibit("other.delete"),
    };
    const scene = { id: "fixture-scene", uuid: "Scene.fixture-scene", tokens: new Map() };
    function token(id, actor) {
        const document = {
            ...blocked, update: prohibit(id + ".update"), delete: prohibit(id + ".delete"),
            id, uuid: scene.uuid + ".Token." + id, actor, actorLink: true, parent: scene,
        };
        scene.tokens.set(id, document);
        return document;
    }
    const casterToken = token("caster-token", caster);
    const recipientToken = token("recipient-token", recipient);
    const otherToken = token("other-token", other);
    const target = { actor: recipient, document: recipientToken };
    const otherTarget = { actor: other, document: otherToken };
    user.targets.add(target);
    const combatant = { id: "fixture-combatant", actor: caster, token: casterToken };
    const combat = {
        ...blocked, update: prohibit("combat.update"), delete: prohibit("combat.delete"),
        uuid: "Combat.fixture", started: true, combatant, turns: [combatant], round: 2, turn: 0,
    };
    const game = {
        user, combat, world: { id: "fixture-world" }, system: { id: "ptu" },
        sessionId: "fixture-client-session", socket: { id: "fixture-socket", connected: true },
        actors: new Map([[caster.id, caster], [recipient.id, recipient], [other.id, other]]),
        scenes: new Map([[scene.id, scene]]),
    };
    const foundry = {
        applications: { api: { DialogV2: { confirm(config) {
            prompts.push(config);
            prompted.resolve();
            return answer();
        } } } },
        utils: { randomID: () => "fixture-id-" + ++ids },
    };
    const makeMove = await loadMove();
    const Move = makeMove(game, foundry);
    const move = Object.assign(Object.create(Move.prototype), {
        ...blocked, use: prohibit("ordinary Move use"), update: prohibit("move.update"),
        id: "fixture-move", uuid: "Actor.caster.Item.fixture-move", actor: caster, type: "move",
        sourceId: ORIGINAL, _stats: { compendiumSource: ORIGINAL }, flags: { ptu: { custom: "keep" } },
        system: Object.freeze({ frequency: "Daily x2", uses: Object.freeze({ value: 1 }) }),
    });
    caster.items.set(move.id, move);

    function actorAndMoveState() {
        const { [FLAG]: ignored, ...recipientPtu } = recipient.flags.ptu;
        return structuredClone({
            caster: { system: caster.system, flags: caster.flags, ownedIds: [...caster.items.keys()] },
            recipient: { system: recipient.system, flags: { ...recipient.flags, ptu: recipientPtu } },
            other: other.system,
            move: { id: move.id, sourceId: move.sourceId, system: move.system, flags: move.flags },
        });
    }

    return {
        move, user, caster, recipient, scene, casterToken, recipientToken, otherTarget, target, game, combat,
        prompts, writes, unexpected, prompted: prompted.promise, actorAndMoveState,
        revoke() { permission = false; },
        setSaved(receipt) { recipient.flags.ptu[FLAG] = structuredClone(receipt); },
        saved() { return recipient.flags.ptu[FLAG]; },
    };
}

function noWrite(f, prompts) {
    assert.equal(f.prompts.length, prompts);
    assert.deepEqual(f.writes, []);
    assert.deepEqual(f.unexpected, []);
}

test("separate GM confirmation records one guarded original Wish pending receipt", { timeout: 5_000 }, async t => {
    const methods = extractMethods(await readPinned(MOVE));
    const [helper, healing] = await Promise.all([readPinned(HELPER), readPinned(HEALING)]);
    const loadMove = fixtureLoader(methods, helper, healing);

    await t.test("records only the versioned recipient flag after the actual confirmation", async () => {
        const f = await fixture(loadMove);
        const before = f.actorAndMoveState();
        const result = await f.move.recordConfirmedOriginalWishUse();
        const receipt = {
            schemaVersion: 1, status: "pending", confirmationId: "fixture-id-1", sessionId: "fixture-id-2",
            sourceId: ORIGINAL, moveUuid: f.move.uuid, casterUuid: f.caster.uuid,
            recipientUuid: f.recipient.uuid, recipientTokenUuid: f.recipientToken.uuid,
            combatUuid: f.combat.uuid, combatantId: f.combat.combatant.id, round: 2, turn: 0, userId: f.user.id,
            worldId: f.game.world.id, systemId: "ptu", sceneUuid: f.scene.uuid, casterTokenUuid: f.casterToken.uuid,
        };
        assert.deepEqual(result, { outcome: "recorded", receipt });
        assert.deepEqual(f.saved(), receipt);
        assert.equal(f.writes.length, 1);
        assert.strictEqual(f.writes[0].receiver, f.recipient);
        assert.deepEqual(f.writes[0].changes, { [FLAG_PATH]: receipt });
        assert.equal(f.prompts.length, 1);
        assert.equal(f.prompts[0].rejectClose, false);
        assert.match(f.prompts[0].content, /already-adjudicated use of original Wish/);
        assert.match(f.prompts[0].content, /does not roll, spend or refund uses, or heal/);
        assert.deepEqual(f.actorAndMoveState(), before);
        assert.deepEqual(f.unexpected, []);
    });

    await t.test("recognizes equivalent replay and reports a fresh conflict without another write", async () => {
        const f = await fixture(loadMove);
        const { receipt, outcome } = await f.move.recordConfirmedOriginalWishUse();
        assert.equal(outcome, "recorded");
        const replay = structuredClone(receipt);
        assert.deepEqual(await f.move.recordConfirmedOriginalWishUse(replay), { outcome: "already-recorded", receipt });
        assert.deepEqual(await f.move.recordConfirmedOriginalWishUse(), {
            outcome: "conflict", reason: "recipient-already-pending", receipt,
        });
        const forged = { ...replay, confirmationId: "different-attestation" };
        assert.equal((await f.move.recordConfirmedOriginalWishUse(forged)).outcome, "reconciliation");
        assert.deepEqual(f.saved(), receipt);
        assert.equal(f.prompts.length, 1);
        assert.equal(f.writes.length, 1);
        assert.deepEqual(f.unexpected, []);
    });

    await t.test("decline, close and unsupported responses do not store a receipt", async () => {
        for (const [answer, outcome, reason] of [
            [false, "cancelled", "declined"],
            [null, "cancelled", "closed"],
            ["yes", "unsupported", "unexpected-response"],
        ]) {
            const f = await fixture(loadMove, { answer: () => answer });
            const before = f.actorAndMoveState();
            const result = await f.move.recordConfirmedOriginalWishUse();
            assert.equal(result.outcome, outcome);
            assert.equal(result.reason, reason);
            assert.equal(f.saved(), undefined);
            assert.deepEqual(f.actorAndMoveState(), before);
            noWrite(f, 1);
        }
    });

    await t.test("invalid original provenance, authority, link, token or combat context stops before prompting", async () => {
        const invalid = [
            f => { f.move.sourceId = "Compendium.ptu.moves.Item.alternative"; },
            f => { f.move._stats = {}; },
            f => { f.move.flags.core = { sourceId: "Item.conflicting" }; },
            f => { f.move.flags.ptu.selectedVersion = "unmapped"; },
            f => { f.caster.items.clear(); },
            f => { f.user.isGM = false; },
            f => { f.caster.primaryUpdater = { id: "other-gm" }; },
            f => f.revoke(),
            f => { f.game.socket.connected = false; },
            f => { f.user.targets.add(f.otherTarget); },
            f => { f.recipientToken.actorLink = false; },
            f => { f.game.actors.delete(f.recipient.id); },
            f => { f.scene.tokens.delete(f.recipientToken.id); },
            f => { f.casterToken.uuid = f.recipientToken.uuid; },
            f => { f.combat.combatant.token = null; },
            f => { f.combat.round = 0; },
            f => { f.combat.turn = 1; },
        ];
        for (const change of invalid) {
            const f = await fixture(loadMove);
            change(f);
            const before = f.actorAndMoveState();
            assert.equal((await f.move.recordConfirmedOriginalWishUse()).outcome, "unsupported");
            assert.deepEqual(f.actorAndMoveState(), before);
            assert.equal(f.saved(), undefined);
            noWrite(f, 0);
        }
    });

    await t.test("revalidates the target, occurrence, authority and session after the prompt", async () => {
        const changes = [
            ["unsupported", f => { f.user.targets = new Set([f.otherTarget]); }],
            ["unsupported", f => { f.combat.round++; }],
            ["unsupported", f => f.revoke()],
            ["unsupported", f => { f.caster.primaryUpdater = { id: "other-gm" }; }],
            ["reconciliation", f => { f.casterToken.uuid += "-changed"; }],
            ["reconciliation", f => { f.game.world = { id: "changed-world" }; }],
            ["reconciliation", f => { f.game.sessionId = "changed-session"; }],
            ["reconciliation", f => { f.game.socket.id = "changed-connection"; }],
        ];
        for (const [outcome, change] of changes) {
            const answer = deferred();
            const f = await fixture(loadMove, { answer: () => answer.promise });
            const pending = f.move.recordConfirmedOriginalWishUse();
            await f.prompted;
            try { change(f); }
            finally { answer.resolve(true); }
            assert.equal((await pending).outcome, outcome);
            assert.equal(f.saved(), undefined);
            noWrite(f, 1);
        }
    });

    await t.test("keeps unknown, changed and reloaded receipts for manual reconciliation", async () => {
        const f = await fixture(loadMove);
        const { outcome, receipt } = await f.move.recordConfirmedOriginalWishUse();
        assert.equal(outcome, "recorded");
        const reloaded = await fixture(loadMove);
        reloaded.setSaved(receipt);
        for (const replay of [undefined, structuredClone(receipt)]) {
            const result = await reloaded.move.recordConfirmedOriginalWishUse(replay);
            assert.equal(result.outcome, "reconciliation");
            assert.equal(result.reason, "untracked-receipt");
            assert.deepEqual(reloaded.saved(), receipt);
        }
        noWrite(reloaded, 0);

        const absentAfterReload = await fixture(loadMove);
        assert.equal((await absentAfterReload.move.recordConfirmedOriginalWishUse(receipt)).outcome, "reconciliation");
        noWrite(absentAfterReload, 0);

        const manual = { ...receipt, confirmationId: "changed-outside-this-session" };
        f.setSaved(manual);
        assert.equal((await f.move.recordConfirmedOriginalWishUse(receipt)).reason, "saved-receipt-changed");
        assert.equal((await f.move.recordConfirmedOriginalWishUse()).outcome, "reconciliation");
        assert.equal(f.writes.length, 1);
        assert.equal(f.prompts.length, 1);
        assert.deepEqual(f.saved(), manual);
        assert.deepEqual(f.unexpected, []);
    });

    await t.test("a resolved receipt after reload permits a new confirmation but never replays recovery", async () => {
        const f = await fixture(loadMove);
        const { receipt } = await f.move.recordConfirmedOriginalWishUse();
        const terminal = { ...receipt, status: "resolved" };
        const reloaded = await fixture(loadMove);
        reloaded.setSaved(terminal);
        assert.equal((await reloaded.move.recordConfirmedOriginalWishUse(receipt)).outcome, "reconciliation");
        noWrite(reloaded, 0);
        assert.equal((await reloaded.move.recordConfirmedOriginalWishUse()).outcome, "recorded");
        assert.equal(reloaded.saved().status, "pending");
        assert.equal(reloaded.writes.length, 1);

        const malformed = await fixture(loadMove);
        malformed.setSaved({ ...terminal, extra: true });
        assert.equal((await malformed.move.recordConfirmedOriginalWishUse()).outcome, "reconciliation");
        noWrite(malformed, 0);
    });

    await t.test("a concurrent request cannot issue a second write to that recipient", async () => {
        const started = deferred();
        const finish = deferred();
        const f = await fixture(loadMove, { async update({ recipient, apply }) {
            started.resolve();
            await finish.promise;
            apply();
            return recipient;
        } });
        const first = f.move.recordConfirmedOriginalWishUse();
        await started.promise;
        let second;
        try { second = await f.move.recordConfirmedOriginalWishUse(); }
        finally { finish.resolve(); }
        assert.deepEqual(second, { outcome: "conflict", reason: "write-in-progress" });
        assert.equal((await first).outcome, "recorded");
        assert.equal(f.prompts.length, 1);
        assert.equal(f.writes.length, 1);
        assert.deepEqual(f.unexpected, []);
    });

    await t.test("uncertain updates never trigger retry, rollback, clear or another write", async () => {
        for (const update of [
            () => undefined,
            ({ apply }) => { apply(); return undefined; },
            ({ recipient }) => recipient,
            ({ recipient, apply }) => { apply(); return { uuid: recipient.uuid }; },
            ({ changes, recipient, apply }) => {
                apply({ ...changes[FLAG_PATH], confirmationId: "unexpected-saved-receipt" });
                return recipient;
            },
            ({ apply }) => { apply(); throw new Error("fixture response failure"); },
        ]) {
            const f = await fixture(loadMove, { update });
            const before = f.actorAndMoveState();
            const result = await f.move.recordConfirmedOriginalWishUse();
            assert.equal(result.outcome, "reconciliation");
            assert.match(result.reason, /^update-(?:unverified|error)$/);
            const saved = structuredClone(f.saved());
            for (const replay of [undefined, result.receipt]) {
                assert.equal((await f.move.recordConfirmedOriginalWishUse(replay)).reason, "previous-write-unverified");
                assert.deepEqual(f.saved(), saved);
            }
            assert.equal(f.writes.length, 1);
            assert.equal(f.prompts.length, 1);
            assert.deepEqual(f.actorAndMoveState(), before);
            assert.deepEqual(f.unexpected, []);
        }
    });

    await t.test("a session or authority change after dispatch cannot confirm or repeat the write", async () => {
        const changes = [
            f => { f.game.socket.id = "reconnected"; },
            f => { f.caster.primaryUpdater = { id: "other-gm" }; },
        ];
        for (const change of changes) {
            const started = deferred();
            const finish = deferred();
            const f = await fixture(loadMove, { async update({ recipient, apply }) {
                apply();
                started.resolve();
                await finish.promise;
                return recipient;
            } });
            const pending = f.move.recordConfirmedOriginalWishUse();
            await started.promise;
            try { change(f); }
            finally { finish.resolve(); }
            const result = await pending;
            assert.equal(result.outcome, "reconciliation");
            assert.equal(result.reason, "update-unverified");
            assert.equal((await f.move.recordConfirmedOriginalWishUse(result.receipt)).outcome, "reconciliation");
            assert.deepEqual(f.saved(), result.receipt);
            assert.equal(f.writes.length, 1);
            assert.equal(f.prompts.length, 1);
            assert.deepEqual(f.unexpected, []);
        }
    });
});
