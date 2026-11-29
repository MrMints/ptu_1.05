import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstat, open } from "node:fs/promises";
import test from "node:test";

const INPUTS = [
    {
        path: "src/module/combat/document.js",
        lf: { bytes: 13410, sha256: "79b37b0e1c84199d94add78b3805084f7571e49c21952d028e3301f8ab963f98" },
        crlf: { bytes: 13720, sha256: "24b19abc13710b10e2822de4ce13e397603435fca04f4f486a9d8f16d8a3be78" },
    },
    {
        path: "src/module/combat/combatant.js",
        lf: { bytes: 7690, sha256: "1b015176545c758e40132184f5c39d1b95d0d57d622896ef1719e92eeb5699e9" },
        crlf: { bytes: 7911, sha256: "b5925bebcb7b87c96ef0698b8dfe62a4adbba47d104e3866e2ec07833c12c7df" },
    },
    {
        path: "src/util/wish.js",
        lf: { bytes: 36835, sha256: "1aaa207b7542cfce9cf3bc15aecca24ac0de328feed3a54fd4369b4699264e67" },
        crlf: { bytes: 37542, sha256: "ae701cc436eb5beb8814d90e230f338cb8500c8679ac561d261f4d34b69a8ad0" },
    },
    {
        path: "src/util/wish-healing.js",
        lf: { bytes: 1136, sha256: "4acc4977cc623946f81676c8dd3ec28276ee6ba9bf27f25f68bb6be1fc2bafa4" },
        crlf: { bytes: 1164, sha256: "b4eb3b9c16079707d6a58ef38a93b500ddb6b0a13b1d0193947031c8e08191f3" },
    },
    {
        path: "src/module/item/move/document.js",
        lf: { bytes: 11522, sha256: "50316b67c4205b3b40061e85bfc9a86bd364b9f8102f2f7d22e68ba73e3c853a" },
        crlf: { bytes: 11761, sha256: "1aa25d719719bd3d8007c038e4b735a2ccc11420d5899bc0bfd204e7533fe051" },
    },
];
const MARKER = "ptuWishForwardTicket";
const ORIGINAL = "Compendium.ptu.moves.Item.IhG2cFq2x7jzUzg8";
const PENDING = "pendingOriginalWishUse";
const PENDING_PATH = "flags.ptu." + PENDING;
const HP_PATH = "system.health.value";
const utf8 = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
let fixtureId = 0;

function sameFile(a, b) {
    return a.dev === b.dev && a.ino === b.ino && a.size === b.size &&
        a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
}

async function readPinned(pin) {
    const url = new URL("../" + pin.path, import.meta.url);
    const before = await lstat(url, { bigint: true });
    assert.ok(before.isFile() && !before.isSymbolicLink(), pin.path);
    const binding = before.size === BigInt(pin.lf.bytes) ? pin.lf : pin.crlf;
    assert.equal(before.size, BigInt(binding.bytes), pin.path + " extent");
    const bytes = Buffer.alloc(binding.bytes);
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
    const final = await lstat(url, { bigint: true });
    assert.ok(final.isFile() && sameFile(before, final), pin.path);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), binding.sha256, pin.path + " SHA-256");
    const source = utf8.decode(bytes);
    assert.ok(Buffer.from(source, "utf8").equals(bytes), pin.path);
    return source;
}

function moduleUrl(source) {
    return "data:text/javascript;base64," + Buffer.from(source, "utf8").toString("base64");
}

function link(source, specifier, url, quote = '"') {
    const from = quote + specifier + quote;
    const to = JSON.stringify(url);
    assert.equal(source.split(from).length, 2, "unique import " + specifier);
    const linked = source.replace(from, to);
    assert.equal(linked.replace(to, from), source);
    return linked;
}

async function bindClass(source, name, base, parameters) {
    const classHead = "class " + name + " extends " + base + " {";
    const eol = source.includes("\r\n") ? "\r\n" : "\n";
    const classTail = eol + eol + "export { " + name + " }";
    assert.equal(source.split(classHead).length, 2);
    assert.equal(source.split(classTail).length, 2);
    const start = source.indexOf(classHead);
    const end = source.indexOf(classTail, start);
    assert.ok(end > start && end + classTail.length === source.length);
    const imports = source.slice(0, start);
    const classBody = source.slice(start, end);
    assert.equal(imports + classBody + classTail, source);
    // Bind the original full class to explicit native boundaries, preserving every method body.
    const linked = imports + "export function make(" + parameters.join(", ") + ") {\n" +
        classBody + "\nreturn " + name + ";\n}\n";
    return (await import(moduleUrl(linked))).make;
}

async function loadSubject() {
    const [combat, combatant, wish, healing, move] = await Promise.all(INPUTS.map(readPinned));
    const wishUrl = moduleUrl(link(wish, "./wish-healing.js", moduleUrl(healing)));
    const conditionUrl = moduleUrl("export const PTUCondition = new Proxy({}, { get() { " +
        "throw new Error('Unexpected condition-library call'); } });");
    const itemUrl = moduleUrl("export class PTUItem {}" +
        "export const PTUCondition = { HandleConfusion: (_move, actor) => actor.checkConfusion() };");
    const miscUrl = moduleUrl("export function sluggify() { throw new Error('Unexpected sluggify'); }");
    const moveCode = link(link(link(move, "../index.js", itemUrl, "'"),
        "../../../util/misc.js", miscUrl, "'"), "../../../util/wish.js", wishUrl);
    // PTUItem is provided by the source's linked import. The class receives real-world boundaries.
    const moveClass = await bindClass(moveCode, "PTUMove", "PTUItem", ["game", "foundry", "ui"]);
    return {
        wish: await import(wishUrl),
        makeCombat: await bindClass(link(combat, "../../util/wish.js", wishUrl), "PTUCombat", "Combat",
            ["Combat", "game", "foundry", "Hooks", "CONFIG", "Promise"]),
        makeCombatant: await bindClass(link(link(combatant, "../../util/wish.js", wishUrl),
            "../item/index.js", conditionUrl), "PTUCombatant", "Combatant", ["Combatant", "game", "Hooks"]),
        makeMove: moveClass,
    };
}

function deferred() {
    let resolve, reject;
    const promise = new Promise((pass, fail) => { resolve = pass; reject = fail; });
    return { promise, resolve, reject };
}

function createFixture(subject, options = {}) {
    const operations = [];
    const bodies = [];
    const hooks = [];
    const documentUpdates = [];
    const baseUpdates = [];
    const events = [];
    const unexpected = [];
    const prompts = [];
    const writes = [];
    const notices = [];
    const failWrite = label => () => {
        unexpected.push(label);
        assert.fail("Unexpected " + label);
    };
    const user = { id: "fixture-gm", isGM: true, targets: new Set() };
    const game = {
        user, world: { id: "fixture-world-" + ++fixtureId }, system: { id: "ptu" }, sessionId: "fixture-client",
        socket: { id: "fixture-connection", connected: true }, combats: new Map(),
        settings: { get(scope, key) {
            assert.deepEqual([scope, key], ["ptu", "leagueBattle"]);
            return false;
        } },
        i18n: { localize: key => key },
        ptu: {
            effectTracker: {
                async refresh() { events.push("refresh"); },
                onEncounterEnd() { events.push("encounter-end"); },
            },
            tokenPanel: { refresh() { events.push("token-panel"); } },
        },
    };
    const nextRoundResult = Object.freeze({ normalRoundResult: true });
    let roundCalls = 0;
    let ids = 0;
    const foundry = {
        utils: { randomID: () => "fixture-ticket-" + ++ids },
        applications: { api: { DialogV2: { confirm(value) {
            prompts.push(value);
            return options.answer ?? true;
        } } } },
    };
    const config = { time: { turnTime: 6 } };
    const nativeHooks = {
        callAll(name, ...args) {
            hooks.push({ name, args });
            if (name === "combatTurn") options.onCombatTurn?.(...args);
            if (name === "combatRound") options.onCombatRound?.(...args);
            if (name === "ptu.endTurn") {
                events.push("end:" + (args[0]?.id ?? "none"));
                options.onEndHook?.(...args);
            }
            if (name === "ptu.startTurn") events.push("start:" + args[0].id);
        },
    };
    // Observe the real detached microtask's promise. Its scheduling and rejection stay native.
    const observedPromise = {
        resolve(value) {
            const ready = Promise.resolve(value);
            return { then(callback) {
                const task = ready.then(callback);
                bodies.push(task);
                task.catch(() => {});
                return task;
            } };
        },
        all(values) { return Promise.all(values); },
    };

    class NativeCombat {
        constructor() {
            this.id = "fixture";
            this.uuid = "Combat.fixture";
            this.started = true;
            this.settings = { skipDefeated: false };
            this.round = 1;
            this.turn = 0;
            this.previous = null;
            this.combatants = new Map();
            this.turns = [];
        }
        get combatant() { return this.turns[this.turn]; }
        _sortCombatants(a, b) { return b.initiative - a.initiative; }
        _onUpdate(changes, operationOptions, userId) {
            baseUpdates.push({ changes, operationOptions, userId });
        }
        _onDelete() {
            game.combats.delete(this.id);
            game.combat = null;
        }
        nextRound() {
            roundCalls++;
            if (options.nativeRound) {
                const changes = { round: this.round + 1, turn: 0 };
                const operation = { direction: 1, worldTime: { delta: this.getTimeDelta(this.round, this.turn, changes.round, 0) } };
                nativeHooks.callAll("combatRound", this, changes, operation);
                return this.update(changes, operation).then(() => this);
            }
            return Promise.resolve(nextRoundResult);
        }
        getTimeDelta(round, turn, nextRound, nextTurn) {
            return (nextRound - round) * 60 + (this.turns.length - turn + nextTurn) * config.time.turnTime;
        }
        async updateEmbeddedDocuments(type, updates) {
            assert.equal(type, "Combatant");
            const active = this.combatant;
            const updated = updates.map(update => {
                assert.deepEqual(Object.keys(update).sort(), ["_id", "initiative"]);
                const member = this.combatants.get(update._id);
                member.initiative = update.initiative;
                return member;
            });
            this.turns = this.combatants.contents.sort((a, b) => this._sortCombatants(a, b));
            if (options.embeddedPreservesActive) this.turn = this.turns.indexOf(active);
            await options.afterSort?.(this);
            return updated;
        }
        update(changes, operationOptions = {}) {
            if (!Object.hasOwn(changes, "round")) {
                // Build 351 can preserve the index in the embedded update, making this correction a no-op.
                if (this.turn !== changes.turn) {
                    this.previous = { round: this.round, turn: this.turn, combatantId: this.combatant.id };
                    this.turn = changes.turn;
                    const deliver = (options = operationOptions) => this._onUpdate({ ...changes }, { ...options }, user.id);
                    if (options.onCorrection) options.onCorrection(deliver, operationOptions, this);
                    else deliver();
                    return Promise.resolve(this);
                }
                return Promise.resolve(undefined);
            }
            const settlement = deferred();
            const operation = {
                changes: { ...changes },
                options: { ...operationOptions },
                resolve: settlement.resolve,
                reject: settlement.reject,
                apply: () => {
                    this.previous = { round: this.round, turn: this.turn, combatantId: this.combatant.id };
                    this.round = operation.changes.round;
                    this.turn = operation.changes.turn;
                },
                deliver: ({ patch = { turn: this.turn }, delivered = operation.options, by = user.id } = {}) =>
                    this._onUpdate(patch, delivered, by),
            };
            operations.push(operation);
            if (options.onSubmit) options.onSubmit(operation);
            return settlement.promise;
        }
    }

    class NativeCombatant {
        constructor(fields) { Object.assign(this, fields); }
        update(patch) {
            documentUpdates.push({ id: this.id, patch: { ...patch } });
            const fields = Object.keys(patch);
            assert.equal(fields.length, 1, "existing turn flag update");
            const name = fields[0];
            assert.ok(["flags.ptu.roundOfLastTurn", "flags.ptu.roundOfLastTurnEnd"].includes(name));
            const apply = () => { this.flags.ptu[name.split(".").at(-1)] = patch[name]; };
            if (options.onCombatantUpdate) return options.onCombatantUpdate(this, patch, apply);
            apply();
            return Promise.resolve(this);
        }
    }

    const Combat = subject.makeCombat(NativeCombat, game, foundry, nativeHooks, config, observedPromise);
    const Combatant = subject.makeCombatant(NativeCombatant, game, nativeHooks);
    const combat = new Combat();
    game.combat = combat;
    game.combats.set(combat.id, combat);
    const members = (options.ids ?? ["a", "b", "c"]).map(id => {
        const actor = {
            uuid: "Actor." + id, primaryUpdater: user, system: Object.freeze({ health: { value: 20 } }),
            rules: [], conditions: { active: [] }, reset() {},
            update: failWrite("Actor.update"), setFlag: failWrite("Actor.setFlag"), unsetFlag: failWrite("Actor.unsetFlag"),
        };
        const token = { uuid: "Scene.fixture.Token." + id, actor };
        const member = new Combatant({
            id, uuid: combat.uuid + ".Combatant." + id, actor, token, combat,
            flags: { ptu: { roundOfLastTurn: 0, roundOfLastTurnEnd: 0 } },
        });
        combat.combatants.set(id, member);
        return member;
    });
    combat.turns = [...members];
    Object.defineProperty(combat.combatants, "contents", { get: () => [...combat.combatants.values()] });

    let move, caster, recipient, target;
    if (options.wishCasterIndex !== undefined) {
        const idx = options.wishCasterIndex;
        const scene = { id: "wish-scene", uuid: "Scene.wish-scene", tokens: new Map() };
        game.actors = new Map();
        game.scenes = new Map([[scene.id, scene]]);
        for (const [index, member] of members.entries()) {
            const { actor, token } = member;
            const total = index === idx ? 80 : 101;
            actor.id = member.id;
            actor.name = member.id;
            actor.items = new Map();
            actor.system = { health: { value: 20, total, max: total } };
            actor.flags = { ptu: {} };
            actor.canUserModify = (by, action) => by === user && action === "update";
            actor.getFlag = (scope, name) => actor.flags[scope]?.[name];
            actor.getFilteredRollOptions = () => options.confused ? ["condition:confused"] : [];
            actor.checkConfusion = () => options.confusionSuccess;
            actor.update = async patch => {
                writes.push({ id: actor.id, patch: structuredClone(patch) });
                const apply = () => {
                    actor.flags.ptu[PENDING] = { ...actor.flags.ptu[PENDING], ...structuredClone(patch[PENDING_PATH]) };
                    if (Object.hasOwn(patch, HP_PATH)) actor.system.health.value = patch[HP_PATH];
                };
                if (patch[PENDING_PATH].status === "resolved") {
                    events.push("heal:" + actor.id);
                    if (options.onHeal) return options.onHeal(actor, patch, apply);
                }
                apply();
                if (patch[PENDING_PATH].status === "pending") await options.onPending?.();
                return actor;
            };
            game.actors.set(actor.id, actor);
            Object.assign(token, { id: member.id, parent: scene, actorLink: true });
            scene.tokens.set(token.id, token);
            member.flags.ptu.roundOfLastTurn = index <= idx ? 1 : 0;
            member.flags.ptu.roundOfLastTurnEnd = index < idx ? 1 : 0;
        }
        combat.turn = idx;
        caster = members[idx].actor;
        const recipientMember = members[idx === 0 ? 1 : 0];
        recipient = recipientMember.actor;
        target = { actor: recipient, document: recipientMember.token };
        user.targets.add(target);
        const Move = subject.makeMove(game, foundry, { notifications: {
            info: message => notices.push(message), warn: message => notices.push(message),
        } });
        move = Object.assign(new Move(), {
            name: "Wish", id: "wish", uuid: caster.uuid + ".Item.wish", actor: caster, type: "move",
            referenceEffect: "", system: { frequency: "Daily x2", damageBase: "--" },
            sourceId: ORIGINAL, _stats: { compendiumSource: ORIGINAL }, flags: { ptu: {} },
        });
        caster.items.set(move.id, move);
    }

    function advance() {
        const result = combat.nextTurn();
        result.catch(() => {});
        return { result, operation: operations.at(-1) };
    }

    function evidence() { return subject.wish.getWishForwardEvidence(combat); }
    return { combat, members, game, operations, bodies, hooks, events, documentUpdates, baseUpdates, unexpected,
        nextRoundResult, rounds: () => roundCalls, advance, evidence, move, caster, recipient, target,
        prompts, writes, notices };
}

function deliver(step) {
    step.operation.apply();
    assert.equal(step.operation.deliver(), undefined, "ordinary _onUpdate returns void");
}

async function resolveOperation(fixture, step, value = fixture.combat) {
    step.operation.resolve(value);
    assert.strictEqual(await step.result, value);
}

async function ordinaryCompletion(fixture, step) {
    deliver(step);
    await resolveOperation(fixture, step);
    await fixture.bodies.at(-1);
}

function assertAbstained(fixture, reason) {
    const evidence = fixture.evidence();
    assert.equal(evidence.outcome, "abstained");
    assert.equal(evidence.reason, reason);
    assert.deepEqual(fixture.unexpected, []);
}

function endCount(fixture) {
    return fixture.hooks.filter(hook => hook.name === "ptu.endTurn").length;
}

function deliverBuild351(fixture, step, requireMarker = true) {
    const { round, turn } = fixture.combat;
    const request = step.operation.options;
    if (requireMarker) assert.ok(request[MARKER], "The production forward request submitted an occurrence marker");
    const delivered = {
        direction: request.direction,
        worldTime: { delta: request.worldTime?.delta ?? request.advanceTime },
    };
    if (Object.hasOwn(request, MARKER)) delivered[MARKER] = request[MARKER];
    const patch = {};
    step.operation.apply();
    if (fixture.combat.round !== round) patch.round = fixture.combat.round;
    if (fixture.combat.turn !== turn) patch.turn = fixture.combat.turn;
    step.operation.deliver({ patch, delivered });
    return { patch, delivered };
}

async function advanceBuild351(fixture, requireMarker = true) {
    const step = fixture.advance();
    deliverBuild351(fixture, step, requireMarker);
    await resolveOperation(fixture, step);
    await fixture.bodies.at(-1);
}

async function reorderFixture(subject, options = {}) {
    const f = createFixture(subject, { ids: ["snorlax", "eevee"], wishCasterIndex: 1, nativeRound: true, ...options });
    const [snorlax, eevee] = f.members;
    snorlax.initiative = 20;
    eevee.initiative = 6.19;
    f.caster.system.health.value = 33;
    f.combat.turn = 0;
    snorlax.flags.ptu.roundOfLastTurnEnd = 0;
    eevee.flags.ptu.roundOfLastTurn = 0;
    await advanceBuild351(f);
    assert.strictEqual(f.combat.combatant, eevee);
    return f;
}

test("original Wish across the receipt-triggered initiative reorder", async t => {
    const subject = await loadSubject();
    for (const timing of ["during the receipt write", "after the receipt write"]) {
        await t.test(timing, async () => {
            const duringWrite = timing.startsWith("during");
            const sorted = deferred();
            const release = deferred();
            let recalculating;
            const recalculate = () => f.combat.setMultipleInitiatives([{ id: "snorlax", value: 3 }]);
            const f = await reorderFixture(subject, {
                // Actor._onUpdate starts the initiative recalculation without awaiting it.
                onPending: duringWrite ? () => { recalculating = recalculate(); } : undefined,
                afterSort: duringWrite ? () => { sorted.resolve(); return release.promise; } : undefined,
                embeddedPreservesActive: !duringWrite,
            });
            const use = f.move.use();
            if (duringWrite) {
                await sorted.promise;
                try {
                    await new Promise(resolve => setImmediate(resolve));
                    assert.strictEqual(f.combat.combatant.actor, f.recipient, "The old numeric index temporarily points at Snorlax");
                    assert.equal(f.recipient.getFlag("ptu", PENDING).status, "pending");
                } finally {
                    release.resolve();
                }
                await recalculating;
            }
            const { receipt, outcome } = await use;
            if (!duringWrite) await recalculate();
            await Promise.all(f.bodies);
            assert.equal(f.prompts.length, 1);
            assert.deepEqual(f.writes[0], { id: "snorlax", patch: { [PENDING_PATH]: receipt } });
            assert.deepEqual(f.combat.turns.map(member => [member.id, member.initiative]), [["eevee", 6.19], ["snorlax", 3]]);
            assert.deepEqual([f.combat.round, f.combat.turn, f.combat.combatant.id], [1, 0, "eevee"]);
            assert.equal(receipt.turn, 1, "The original cast coordinate stays on the receipt");
            assert.deepEqual(f.events.filter(event => event.startsWith("end:")), ["end:snorlax"]);
            assert.equal(f.recipient.system.health.value, 20);
            assert.deepEqual(f.recipient.getFlag("ptu", PENDING), receipt);
            f.game.user.targets.clear();

            // Deliver the real request even if its marker is absent, so a regression reports the native due result.
            await advanceBuild351(f, false);
            assert.deepEqual([f.combat.round, f.combat.combatant.id], [2, "eevee"]);
            assert.equal(f.recipient.system.health.value, 20, "No healing at the start of the next caster turn");
            assert.deepEqual(f.recipient.getFlag("ptu", PENDING), receipt);
            assert.equal(f.writes.length, 1);
            await advanceBuild351(f, false);
            assert.deepEqual([f.combat.round, f.combat.combatant.id], [2, "snorlax"]);
            assert.equal(f.recipient.system.health.value, 70, "Wish must heal when the round-two Eevee turn ends");
            assert.equal(outcome, "recorded");
            const terminal = { ...receipt, status: "resolved" };
            assert.deepEqual(f.writes[1], { id: "snorlax", patch: { [PENDING_PATH]: terminal, [HP_PATH]: 70 } });
            assert.deepEqual(f.recipient.getFlag("ptu", PENDING), terminal);
            assert.equal(f.evidence().outgoing, "acknowledged");
            assert.equal(f.evidence().from.combatantId, "eevee");
            assert.ok(f.operations.slice(1, 3).every(operation => operation.options[MARKER]));

            await advanceBuild351(f, false);
            assert.deepEqual(f.recipient.getFlag("ptu", PENDING), terminal);
            assert.equal(f.recipient.system.health.value, 70);
            assert.equal(f.caster.system.health.value, 33);
            assert.equal(f.writes.length, 2);
        });
    }

    async function expectStillPending(f, receipt) {
        await advanceBuild351(f, false);
        await advanceBuild351(f, false);
        assert.equal(f.recipient.system.health.value, 20);
        assert.deepEqual(f.recipient.getFlag("ptu", PENDING), receipt);
        assert.equal(f.writes.length, 1);
        assert.equal(f.evidence().outcome, "abstained");
    }

    for (const [label, afterSort] of [
        ["token replacement under the same UUID", combat => {
            const member = combat.combatants.get("snorlax");
            member.token = { ...member.token };
        }],
        ["participant replacement under the same ID", combat => {
            const original = combat.combatants.get("eevee");
            const replacement = Object.assign(Object.create(Object.getPrototypeOf(original)), original);
            combat.combatants.set(original.id, replacement);
            combat.turns[combat.turns.indexOf(original)] = replacement;
        }],
        ["Actor replacement under the same UUID", combat => {
            const member = combat.combatants.get("snorlax");
            member.actor = { ...member.actor };
            member.token.actor = member.actor;
        }],
        ["an unlisted Combatant in the collection", combat => {
            combat.combatants.set("extra", { id: "extra" });
        }],
        ["an overlapping initiative operation", async combat => {
            if (combat.combatants.get("snorlax").initiative === 3) {
                await combat.setMultipleInitiatives([{ id: "snorlax", value: 4 }]);
            }
        }],
        ["a changed last-turn flag during the sort", combat => {
            combat.combatants.get("snorlax").flags.ptu.roundOfLastTurnEnd = 0;
        }],
    ]) {
        await t.test("abstains after " + label, async () => {
            const f = await reorderFixture(subject, { afterSort });
            const { receipt } = await f.move.use();
            await f.combat.setMultipleInitiatives([{ id: "snorlax", value: 3 }]);
            await expectStillPending(f, receipt);
        });
    }

    for (const [label, onCorrection] of [
        ["untagged manual turn delivery", deliver => deliver({})],
        ["duplicate correction", deliver => { deliver(); deliver(); }],
        ["missing correction callback", () => {}],
        ["time-advancing correction", (deliver, options) => deliver({ ...options, worldTime: { delta: 6 } })],
        ["incorrect previous combatant", (deliver, _options, combat) => {
            combat.previous.combatantId = "wrong";
            deliver();
        }],
    ]) {
        await t.test("abstains on " + label, async () => {
            const f = await reorderFixture(subject, { onCorrection });
            const { receipt } = await f.move.use();
            await f.combat.setMultipleInitiatives([{ id: "snorlax", value: 3 }]);
            await expectStillPending(f, receipt);
        });
    }

    await t.test("a session change during the reorder leaves the receipt pending", async () => {
        const f = await reorderFixture(subject, { afterSort: () => { f.game.socket.id = "different-socket"; } });
        const { receipt } = await f.move.use();
        await f.combat.setMultipleInitiatives([{ id: "snorlax", value: 3 }]);
        await expectStillPending(f, receipt);
    });

    await t.test("an ordinary forward entry overlapping the sort stays unqualified", async () => {
        const f = await reorderFixture(subject, { afterSort: () => advanceBuild351(f, false) });
        const { receipt } = await f.move.use();
        await f.combat.setMultipleInitiatives([{ id: "snorlax", value: 3 }]);
        await expectStillPending(f, receipt);
        assertAbstained(f, "overlapping-entry");
    });

    await t.test("a manual turn edit after the permutation cannot advance Wish", async () => {
        const f = await reorderFixture(subject);
        const { receipt } = await f.move.use();
        await f.combat.setMultipleInitiatives([{ id: "snorlax", value: 3 }]);
        await f.combat.update({ turn: 1 });
        await f.bodies.at(-1);
        await expectStillPending(f, receipt);
        assertAbstained(f, "untagged-context-change");
    });

    await t.test("a direct Next Round from a nonfinal index cannot substitute for exhausted Next Turn", async () => {
        const f = await reorderFixture(subject);
        const { receipt } = await f.move.use();
        await f.combat.setMultipleInitiatives([{ id: "snorlax", value: 3 }]);
        const step = { result: f.combat.nextRound(), operation: f.operations.at(-1) };
        assert.equal(Object.hasOwn(step.operation.options, MARKER), false);
        deliverBuild351(f, step, false);
        await resolveOperation(f, step);
        await f.bodies.at(-1);
        await expectStillPending(f, receipt);
    });

    await t.test("a combatRound hook reopening an eligible turn revokes the rollover", async () => {
        const f = await reorderFixture(subject, { onCombatRound: () => { f.members[0].flags.ptu.roundOfLastTurnEnd = 0; } });
        const { receipt } = await f.move.use();
        await f.combat.setMultipleInitiatives([{ id: "snorlax", value: 3 }]);
        await expectStillPending(f, receipt);
        assert.equal(Object.hasOwn(f.operations[1].options, MARKER), false);
    });

    await t.test("missing outgoing acknowledgment at the due turn prevents healing and retry", async () => {
        const f = await reorderFixture(subject);
        const { receipt } = await f.move.use();
        await f.combat.setMultipleInitiatives([{ id: "snorlax", value: 3 }]);
        await advanceBuild351(f);
        const eevee = f.members[1];
        const endTurn = eevee.endTurn;
        eevee.endTurn = function (options) { return endTurn.call(this, options); };
        await expectStillPending(f, receipt);
        assertAbstained(f, "outgoing-completion-missing");
    });
});

test("within-round Wish bridge correlates a native update with the actual outgoing body", { timeout: 8_000 }, async t => {
    const subject = await loadSubject();

    await t.test("actual completion and operation fulfillment are separately observed before eligibility", async () => {
        const inCondition = deferred();
        const finishCondition = deferred();
        const asyncSubscriber = deferred();
        let hookSaw;
        const f = createFixture(subject, {
            onCombatTurn(_combat, _changes, operationOptions) {
                assert.equal(Object.hasOwn(operationOptions, MARKER), false, "tag follows synchronous listeners");
            },
            onEndHook() {
                hookSaw = f.evidence().outgoing;
                return asyncSubscriber.promise;
            },
        });
        f.members[0].actor.conditions.active.push({
            async onTurnEnd({ token }) {
                assert.strictEqual(token, f.members[0].token);
                inCondition.resolve();
                await finishCondition.promise;
            },
        });
        const step = f.advance();
        assert.equal(step.operation.options[MARKER], "fixture-ticket-1");
        deliver(step);
        await inCondition.promise;
        try {
            assert.equal(f.evidence().outcome, "pending");
            assert.equal(f.evidence().operation, "pending");
            assert.equal(f.evidence().outgoing, "called");
            assert.equal(f.events.includes("start:b"), false);
        } finally {
            finishCondition.resolve();
        }
        try {
            await f.bodies[0];
            assert.equal(hookSaw, "called");
            assert.equal(f.evidence().outgoing, "acknowledged");
            assert.equal(f.evidence().operation, "pending");
            assert.deepEqual(f.events.slice(0, 2), ["end:a", "start:b"]);
            assert.equal(f.evidence().outcome, "pending");
        } finally {
            asyncSubscriber.resolve();
            await resolveOperation(f, step);
        }
        const complete = f.evidence();
        assert.equal(complete.outcome, "completed");
        assert.equal(complete.operation, "fulfilled");
        assert.deepEqual(complete.from, {
            combatUuid: f.combat.uuid, round: 1, turn: 0, combatantId: "a",
            combatantUuid: f.members[0].uuid, actorUuid: f.members[0].actor.uuid, tokenUuid: f.members[0].token.uuid,
        });
        assert.equal(complete.to.combatantId, "b");
        assert.ok(Object.isFrozen(complete) && Object.isFrozen(complete.from) && Object.isFrozen(complete.to));
        assert.equal(f.operations.length, 1);
        assert.equal(f.baseUpdates.length, 1);
        assert.deepEqual(f.documentUpdates, [
            { id: "a", patch: { "flags.ptu.roundOfLastTurnEnd": 1 } },
            { id: "b", patch: { "flags.ptu.roundOfLastTurn": 1 } },
        ]);
        assert.deepEqual(f.unexpected, []);
    });

    await t.test("a fulfilled operation can precede callback delivery and the next adjacent observation", async () => {
        const f = createFixture(subject);
        const first = f.advance();
        first.operation.apply();
        await resolveOperation(f, first);
        assert.equal(f.evidence().outcome, "pending");
        assert.equal(f.evidence().outgoing, "waiting");
        first.operation.deliver();
        await f.bodies[0];
        assert.equal(f.evidence().outcome, "completed");
        const second = f.advance();
        assert.equal(second.operation.options[MARKER], "fixture-ticket-2");
        await ordinaryCompletion(f, second);
        assert.equal(f.evidence().outcome, "completed");
        assert.equal(f.evidence().from.combatantId, "b");
        assert.equal(f.evidence().to.combatantId, "c");
        assert.equal(endCount(f), 2);
    });

    await t.test("both guarded early returns leave a ticket unacknowledged and allow ordinary startTurn", async () => {
        for (const field of ["actor", "combat"]) {
            const f = createFixture(subject);
            const outgoing = f.members[0];
            const endTurn = outgoing.endTurn;
            let ticket;
            outgoing.endTurn = function (options, handle) {
                ticket = handle;
                const saved = this[field];
                this[field] = null;
                try { return endTurn.call(this, options, handle); }
                finally { this[field] = saved; }
            };
            await ordinaryCompletion(f, f.advance());
            assert.ok(ticket, "the real guarded call received a registered ticket before the fixture change");
            assertAbstained(f, "outgoing-completion-missing");
            assert.equal(f.evidence().outgoing, "called");
            assert.equal(endCount(f), 0);
            assert.deepEqual(f.documentUpdates, [{ id: "b", patch: { "flags.ptu.roundOfLastTurn": 1 } }]);
            assert.ok(f.events.includes("start:b"));
        }
    });

    await t.test("original outgoing rejections propagate and do not acknowledge or start the incoming turn", async () => {
        for (const point of ["condition", "hook"]) {
            const failure = new Error("fixture outgoing " + point);
            const f = createFixture(subject, { onEndHook() { if (point === "hook") throw failure; } });
            if (point === "condition") f.members[0].actor.conditions.active.push({ onTurnEnd() { throw failure; } });
            const step = f.advance();
            deliver(step);
            await resolveOperation(f, step);
            await assert.rejects(f.bodies[0], error => error === failure);
            assertAbstained(f, "outgoing-completion-missing");
            assert.equal(f.evidence().outgoing, "called");
            assert.equal(f.events.includes("start:b"), false);
            assert.equal(f.baseUpdates.length, 1);
        }
    });

    await t.test("native operation rejection and unverified fulfillment remain distinct from a real acknowledgment", async () => {
        const f = createFixture(subject);
        const step = f.advance();
        deliver(step);
        await f.bodies[0];
        assert.equal(f.evidence().outgoing, "acknowledged");
        const failure = new Error("fixture native update failed");
        step.operation.reject(failure);
        await assert.rejects(step.result, error => error === failure);
        assertAbstained(f, "operation-rejected");
        assert.equal(f.evidence().operation, "rejected");

        const g = createFixture(subject);
        const missed = g.advance();
        deliver(missed);
        await g.bodies[0];
        missed.operation.resolve(undefined);
        assert.equal(await missed.result, undefined);
        assertAbstained(g, "unverified-operation");
        assert.equal(g.evidence().operation, "fulfilled");
    });

    await t.test("unknown, duplicated and revoked tickets cannot acknowledge a forward occurrence", async () => {
        const unknown = createFixture(subject);
        const product = unknown.members[0].endTurn;
        unknown.members[0].endTurn = function (options, ticket) {
            assert.ok(ticket);
            return product.call(this, options, Object.freeze({}));
        };
        await ordinaryCompletion(unknown, unknown.advance());
        assertAbstained(unknown, "unregistered-acknowledgment");
        assert.equal(endCount(unknown), 1);

        const duplicate = createFixture(subject);
        const original = duplicate.members[0].endTurn;
        let handle;
        duplicate.members[0].endTurn = function (options, ticket) {
            handle = ticket;
            return original.call(this, options, ticket);
        };
        await ordinaryCompletion(duplicate, duplicate.advance());
        assert.equal(duplicate.evidence().outcome, "completed");
        assert.ok(handle);
        assert.equal(await original.call(duplicate.members[0], { round: 1 }, handle), undefined);
        assertAbstained(duplicate, "invalid-acknowledgment");

        const entered = deferred();
        const release = deferred();
        const revoked = createFixture(subject, { async onCombatantUpdate(member, patch, apply) {
            apply();
            if (member.id === "a" && Object.hasOwn(patch, "flags.ptu.roundOfLastTurnEnd")) {
                entered.resolve();
                await release.promise;
            }
            return member;
        } });
        const step = revoked.advance();
        deliver(step);
        await entered.promise;
        try {
            await resolveOperation(revoked, step);
            const order = revoked.combat.turns;
            revoked.combat.turns = [order[2], order[1], order[0]];
            revoked.combat._onUpdate({ sort: 9 }, {}, revoked.game.user.id);
            revoked.combat.turns = order;
        } finally {
            release.resolve();
        }
        await revoked.bodies[0];
        assertAbstained(revoked, "untagged-context-change");
        assert.equal(revoked.evidence().outgoing, "called");
        assert.equal(endCount(revoked), 1);
    });

    await t.test("an acknowledgment recheck failure cannot throw into the existing body or startTurn", async () => {
        const failure = new Error("fixture token getter failed only after the existing end hook");
        const f = createFixture(subject, {
            onEndHook(member) {
                Object.defineProperty(member, "token", { get() { throw failure; }, configurable: true });
            },
        });
        const step = f.advance();
        step.operation.apply();
        await resolveOperation(f, step);
        step.operation.deliver();
        await f.bodies[0];
        assertAbstained(f, "observation-error");
        assert.equal(endCount(f), 1);
        assert.ok(f.events.includes("start:b"));
    });

    await t.test("ordinary endTurn without a ticket keeps the original update, hook and return", async () => {
        const f = createFixture(subject);
        assert.equal(f.members[0].endTurn.length, 1);
        assert.equal(await f.members[0].endTurn({ round: 1 }), undefined);
        assert.deepEqual(f.documentUpdates, [{ id: "a", patch: { "flags.ptu.roundOfLastTurnEnd": 1 } }]);
        assert.deepEqual(f.events, ["end:a"]);
        assert.equal(f.evidence(), null);
        assert.deepEqual(f.unexpected, []);
    });

    await t.test("missing or mismatched markers and duplicated deliveries leave ordinary callbacks intact", async () => {
        for (const delivery of ["stripped", "wrong-id", "wrong-user", "duplicate"]) {
            const f = createFixture(subject);
            const step = f.advance();
            step.operation.apply();
            const delivered = { ...step.operation.options };
            if (delivery === "stripped") delete delivered[MARKER];
            if (delivery === "wrong-id") delivered[MARKER] = "unknown";
            step.operation.deliver({ delivered, by: delivery === "wrong-user" ? "different" : f.game.user.id });
            if (delivery === "duplicate") step.operation.deliver();
            await resolveOperation(f, step);
            await Promise.all(f.bodies);
            assertAbstained(f, delivery === "duplicate" ? "duplicate-or-overlapping-delivery" : "unmatched-delivery");
            assert.equal(f.baseUpdates.length, delivery === "duplicate" ? 2 : 1);
            assert.ok(endCount(f) >= 1);
        }
    });

    await t.test("effective post-hook payload changes and reentry never receive a qualifying marker", async () => {
        for (const kind of ["changes", "options"]) {
            const f = createFixture(subject, {
                onCombatTurn(_combat, changes, options) {
                    if (kind === "changes") changes.turn = 2;
                    else options.direction = -1;
                },
            });
            const step = f.advance();
            assert.equal(Object.hasOwn(step.operation.options, MARKER), false);
            assert.equal(step.operation.changes.turn, kind === "changes" ? 2 : 1);
            assert.equal(step.operation.options.direction, kind === "options" ? -1 : 1);
            await ordinaryCompletion(f, step);
            assertAbstained(f, "changed-effective-operation");
            assert.equal(f.evidence().operation, "fulfilled");
        }
        let inner;
        let nested = false;
        const reentry = createFixture(subject, { onCombatTurn() {
            if (!nested) {
                nested = true;
                inner = reentry.advance();
            }
        } });
        const outer = reentry.advance();
        assert.equal(reentry.operations.length, 2);
        assert.ok(reentry.operations.every(operation => !Object.hasOwn(operation.options, MARKER)));
        await ordinaryCompletion(reentry, inner);
        await resolveOperation(reentry, outer);
        assertAbstained(reentry, "overlapping-entry");
    });

    await t.test("a changed mutable previous combatant cannot replace the captured outgoing identity", async () => {
        const f = createFixture(subject);
        const step = f.advance();
        deliver(step);
        f.combat.previous.combatantId = f.members[2].id;
        await resolveOperation(f, step);
        await f.bodies[0];
        assertAbstained(f, "outgoing-call-mismatch");
        assert.equal(f.evidence().from.combatantId, "a");
        assert.deepEqual(f.events.slice(0, 2), ["end:c", "start:b"]);
    });

    await t.test("out-of-order ordinary body completion cannot revive overlapping Wish observations", async () => {
        const entered = deferred();
        const release = deferred();
        const f = createFixture(subject, { async onCombatantUpdate(member, patch, apply) {
            apply();
            if (member.id === "a" && Object.hasOwn(patch, "flags.ptu.roundOfLastTurnEnd")) {
                entered.resolve();
                await release.promise;
            }
            return member;
        } });
        const first = f.advance();
        deliver(first);
        await entered.promise;
        try {
            await resolveOperation(f, first);
            const next = f.advance();
            assert.equal(next.operation.changes.turn, 2);
            assert.equal(Object.hasOwn(next.operation.options, MARKER), false);
            await ordinaryCompletion(f, next);
            assert.ok(f.events.includes("end:b"));
            assert.equal(f.events.includes("end:a"), false);
        } finally {
            release.resolve();
        }
        await f.bodies[0];
        assertAbstained(f, "overlapping-entry");
        assert.deepEqual(f.events.filter(event => event.startsWith("end:")), ["end:b", "end:a"]);
    });

    await t.test("session changes, skips, rollover and deletion remain ineligible", async () => {
        const session = createFixture(subject, {
            onEndHook() { session.game.socket.id = "changed-connection"; },
        });
        await ordinaryCompletion(session, session.advance());
        assertAbstained(session, "invalid-acknowledgment");

        const skip = createFixture(subject);
        skip.members[1].flags.ptu.roundOfLastTurnEnd = 1;
        const jumped = skip.advance();
        assert.equal(jumped.operation.changes.turn, 2);
        assert.equal(Object.hasOwn(jumped.operation.options, MARKER), false);
        await ordinaryCompletion(skip, jumped);
        assertAbstained(skip, "non-adjacent-entry");

        const rollover = createFixture(subject, { ids: ["a", "b"] });
        await ordinaryCompletion(rollover, rollover.advance());
        assert.equal(rollover.evidence().outcome, "completed");
        assert.strictEqual(await rollover.combat.nextTurn(), rollover.nextRoundResult);
        assert.equal(rollover.rounds(), 1);
        assert.equal(rollover.operations.length, 1);
        assertAbstained(rollover, "round-boundary");

        const deleted = createFixture(subject);
        await ordinaryCompletion(deleted, deleted.advance());
        const oldEndCount = endCount(deleted);
        deleted.combat._onDelete({}, deleted.game.user.id);
        assert.equal(endCount(deleted), oldEndCount + 1);
        assertAbstained(deleted, "observation-context-changed");
    });
});

test("the standard original Wish Move settles on the next actual caster turn", async t => {
    const subject = await loadSubject();
    const makeWish = (options = {}) => createFixture(subject, { ids: ["a", "b"], wishCasterIndex: 0, ...options });

    for (const casterIndex of [0, 1]) {
        await t.test(casterIndex ? "resolves when the due turn ends at round rollover" : "resolves within the due round", async () => {
            const f = makeWish({ wishCasterIndex: casterIndex });
            const use = await f.move.use();
            assert.equal(use.outcome, "recorded");
            assert.equal(f.prompts.length, 1);
            assert.deepEqual(Object.keys(f.writes[0].patch), [PENDING_PATH]);
            assert.equal(f.recipient.system.health.value, 20);
            f.game.user.targets.clear();
            for (let i = 0; i < 2; i++) {
                await advanceBuild351(f);
                assert.deepEqual(f.recipient.getFlag("ptu", PENDING), use.receipt);
                assert.equal(f.recipient.system.health.value, 20, "The initial caster turn and intervening turn cannot heal");
                assert.equal(f.writes.length, 1);
            }
            assert.equal(f.combat.round, 2);
            assert.equal(f.combat.turn, casterIndex);

            const due = f.advance();
            const delivery = deliverBuild351(f, due);
            assert.equal(Object.hasOwn(delivery.delivered, "advanceTime"), false);
            await new Promise(resolve => setImmediate(resolve));
            assert.equal(f.evidence().outgoing, "acknowledged");
            assert.equal(f.recipient.system.health.value, 20, "An acknowledged body alone cannot heal");
            assert.equal(f.writes.length, 1);
            await resolveOperation(f, due);
            await f.bodies.at(-1);

            const terminal = { ...use.receipt, status: "resolved" };
            assert.equal(f.recipient.system.health.value, 70);
            assert.equal(f.caster.system.health.value, 20);
            assert.deepEqual(f.recipient.getFlag("ptu", PENDING), terminal);
            assert.deepEqual(f.writes[1], { id: f.recipient.id, patch: { [PENDING_PATH]: terminal, [HP_PATH]: 70 } });
            const heal = f.events.lastIndexOf("heal:" + f.recipient.id);
            assert.ok(f.events.lastIndexOf("end:" + f.caster.id) < heal);
            assert.ok(heal < f.events.lastIndexOf("start:" + f.recipient.id));

            due.operation.deliver(delivery);
            await f.bodies.at(-1);
            // Restore the scope of a later caster turn for the read-only replay route.
            f.combat.round = 3;
            f.combat.turn = casterIndex;
            f.game.user.targets.add(f.target);
            assert.deepEqual(await f.move.recordConfirmedOriginalWishUse(use.receipt), {
                outcome: "already-resolved", receipt: terminal,
            });
            assert.equal(f.prompts.length, 1);
            assert.equal(f.writes.length, 2);

            const fresh = await f.move.use();
            assert.equal(fresh.outcome, "recorded", "A later legitimate cast can replace the resolved receipt");
            assert.equal(fresh.receipt.round, 3);
            assert.notEqual(fresh.receipt.confirmationId, use.receipt.confirmationId);
            assert.deepEqual(f.recipient.getFlag("ptu", PENDING), fresh.receipt);
            assert.equal((await f.move.recordConfirmedOriginalWishUse(use.receipt)).outcome, "reconciliation");
            assert.equal(f.recipient.system.health.value, 70);
            assert.equal(f.writes.length, 3);
        });
    }

    await t.test("keeps failed use, declined confirmation and other Wish versions separate", async () => {
        const confused = makeWish({ confused: true, confusionSuccess: false });
        assert.deepEqual(await confused.move.use(), { outcome: "cancelled", reason: "confusion" });
        const declined = makeWish({ answer: false });
        assert.equal((await declined.move.use()).outcome, "cancelled");
        assert.equal(declined.prompts.length, 1);
        const revised = makeWish();
        revised.move.sourceId = "Compendium.ptu.moves.Item.fixture-revised";
        revised.move._stats.compendiumSource = revised.move.sourceId;
        assert.equal(await revised.move.use(), undefined);
        const selected = makeWish();
        selected.move.flags.ptu.selectedVersion = { status: "errata" };
        assert.equal(await selected.move.use(), undefined);
        const mismatched = makeWish();
        assert.equal((await mismatched.move.use({ targets: [] })).reason, "target-mismatch");
        for (const f of [confused, revised, selected, mismatched]) assert.equal(f.prompts.length, 0);
        for (const f of [confused, declined, revised, selected, mismatched]) assert.equal(f.writes.length, 0);
    });

    await t.test("a rejected due transition leaves the original receipt pending without healing", async () => {
        const f = makeWish();
        const { receipt } = await f.move.use();
        await advanceBuild351(f);
        await advanceBuild351(f);
        const due = f.advance();
        const delivery = deliverBuild351(f, due);
        await new Promise(resolve => setImmediate(resolve));
        assert.equal(f.evidence().outgoing, "acknowledged");
        due.operation.reject(new Error("transition rejected"));
        await assert.rejects(due.result, /transition rejected/);
        await f.bodies.at(-1);
        due.operation.deliver(delivery);
        await f.bodies.at(-1);
        assert.equal(f.recipient.system.health.value, 20);
        assert.deepEqual(f.recipient.getFlag("ptu", PENDING), receipt);
        assert.equal(f.writes.length, 1);
    });

    await t.test("a changed recipient link or a fainted recipient leaves healing for manual review", async () => {
        for (const defect of ["unlink", "fainted"]) {
            const f = makeWish();
            const { receipt } = await f.move.use();
            await advanceBuild351(f);
            await advanceBuild351(f);
            if (defect === "unlink") f.target.document.actorLink = false;
            else f.recipient.conditions.active.push({ slug: "fainted" });
            await advanceBuild351(f);
            assert.equal(f.recipient.system.health.value, 20);
            assert.deepEqual(f.recipient.getFlag("ptu", PENDING), receipt);
            assert.equal(f.writes.length, 1);
        }
    });

    await t.test("a matching deferred write remains uncertain after its due step is revoked", async () => {
        const started = deferred();
        const release = deferred();
        const f = makeWish({ async onHeal(actor, _patch, apply) {
            started.resolve();
            await release.promise;
            apply();
            return actor;
        } });
        const { receipt } = await f.move.use();
        await advanceBuild351(f);
        await advanceBuild351(f);
        const due = f.advance();
        const delivery = deliverBuild351(f, due);
        await resolveOperation(f, due);
        await started.promise;
        const settlingBody = f.bodies.at(-1);
        try {
            assert.equal(f.recipient.system.health.value, 20);
            assert.equal(f.writes.length, 2, "The healing write has been submitted");
            due.operation.deliver(delivery);
            await f.bodies.at(-1);
            assertAbstained(f, "duplicate-or-overlapping-delivery");
        } finally {
            release.resolve();
        }
        await settlingBody;

        // Preserve the outcome of the submitted write, even though the client cannot certify it.
        assert.equal(f.recipient.system.health.value, 70);
        assert.deepEqual(f.recipient.getFlag("ptu", PENDING), { ...receipt, status: "resolved" });
        f.combat.round = 3;
        f.combat.turn = 0;
        assert.equal((await f.move.recordConfirmedOriginalWishUse(receipt)).reason, "previous-write-unverified");
        assert.equal((await f.move.use()).outcome, "reconciliation");
        assert.equal(f.prompts.length, 1);
        assert.equal(f.writes.length, 2, "No retry, rollback or replacement write");
    });

    await t.test("an uncertain healing write is never retried after rejection or replay", async () => {
        for (const applied of [false, true]) {
            const f = makeWish({ onHeal(_actor, _patch, apply) {
                if (applied) apply();
                throw new Error("healing acknowledgment missing");
            } });
            const { receipt } = await f.move.use();
            await advanceBuild351(f);
            await advanceBuild351(f);
            const due = f.advance();
            const delivery = deliverBuild351(f, due);
            await resolveOperation(f, due);
            await f.bodies.at(-1);
            due.operation.deliver(delivery);
            await f.bodies.at(-1);
            f.combat.round = 3;
            f.combat.turn = 0;
            assert.equal((await f.move.recordConfirmedOriginalWishUse(receipt)).reason, "previous-write-unverified");
            assert.equal((await f.move.use()).outcome, "reconciliation");
            assert.equal(f.prompts.length, 1);
            assert.equal(f.writes.length, 2);
            assert.equal(f.recipient.system.health.value, applied ? 70 : 20);
            assert.equal(f.recipient.getFlag("ptu", PENDING).status, applied ? "resolved" : "pending");
        }
    });
});
