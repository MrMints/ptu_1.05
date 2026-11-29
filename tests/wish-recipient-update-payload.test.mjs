import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstat, open } from "node:fs/promises";
import test from "node:test";
import { createContext, runInContext } from "node:vm";

const ACTOR = {
    path: "src/module/actor/base.js",
    lf: { bytes: 77020, sha256: "9e43e0fe263696708733a91f721bcdf42e2287d948efee2777c44a820c2f1744" },
    crlf: { bytes: 78999, sha256: "f11c64ab54bb604dc5c9a692cc79c3490ac7a5375d1333acc82c2c84859f0a0b" },
};
const RULES = {
    path: "src/module/rules/helpers.js",
    lf: { bytes: 4449, sha256: "7eaddfb0280b08d3a25d0ee20dfe5a3fa796bb781f28d44f9f6ada26bc0c8bf8" },
    crlf: { bytes: 4558, sha256: "06c6dacd8b9a6edf5fe363368369aa19b7e4170691c7dd586a0a65de0af22e4a" },
};
const RECEIPT_FIELD = "flags.ptu.syntheticWishUseReceipt";
const HP_FIELD = "system.health.value";

function fileStamp(stat) {
    return [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs];
}

async function readPinnedSource(t, input) {
    const url = new URL("../" + input.path, import.meta.url);
    const initial = await lstat(url, { bigint: true });
    assert.ok(initial.isFile() && !initial.isSymbolicLink(), input.path);
    const pin = initial.size === BigInt(input.lf.bytes) ? input.lf : input.crlf;
    assert.equal(initial.size, BigInt(pin.bytes), input.path);
    const stamp = fileStamp(initial);
    const file = await open(url, "r");
    try {
        assert.deepEqual(fileStamp(await file.stat({ bigint: true })), stamp);
        const raw = Buffer.alloc(pin.bytes);
        const { bytesRead } = await file.read(raw, 0, raw.length, 0);
        assert.equal(bytesRead, raw.length, input.path);
        assert.deepEqual(fileStamp(await file.stat({ bigint: true })), stamp);
        assert.deepEqual(fileStamp(await lstat(url, { bigint: true })), stamp);
        const sha256 = createHash("sha256").update(raw).digest("hex");
        assert.equal(sha256, pin.sha256, input.path);
        const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(raw);
        assert.ok(!text.startsWith("\uFEFF") && Buffer.from(text, "utf8").equals(raw), input.path);
        t.diagnostic(input.path + " " + bytesRead + " bytes sha256 " + sha256);
        return text;
    } finally {
        await file.close();
    }
}

function exactBlock(text, indent, header) {
    const eol = text.includes("\r\n") ? "\r\n" : "\n";
    const opening = eol + indent + header + eol;
    const location = text.indexOf(opening);
    assert.ok(location >= 0, header);
    assert.equal(text.indexOf(opening, location + opening.length), -1, header);
    const start = location + eol.length + indent.length;
    const closing = text.indexOf(eol + indent + "}" + eol, start);
    assert.ok(closing > start, header);
    return text.slice(start, closing + eol.length + indent.length + 1);
}

function freezeFixture(value) {
    for (const child of Object.values(value)) {
        if (child !== null && typeof child === "object") freezeFixture(child);
    }
    return Object.freeze(value);
}

function actorState(actor) {
    return {
        id: actor.id,
        source: actor._source,
        prototypeToken: actor.prototypeToken,
        system: actor.system,
        flags: actor.flags,
    };
}

test("Original Wish recipient update forwards the synthetic receipt and supplied HP together", { timeout: 5_000 }, async (t) => {
    const actorSource = await readPinnedSource(t, ACTOR);
    const ruleSource = await readPinnedSource(t, RULES);
    const updateSource = exactBlock(actorSource, "    ", "static async updateDocuments(updates, context) {");
    const preUpdateSource = exactBlock(actorSource, "    ", "async _preUpdate(changed, options, user) {");
    const helperSource = exactBlock(ruleSource, "", "async function processPreUpdateActorHooks(changed, { pack }) {");
    const actorDefinition = "class PTUActor extends Actor {\n    " + updateSource + "\n    " + preUpdateSource + "\n}";

    const sources = freezeFixture([
        ["fixture-wish-caster", 41, 80],
        ["fixture-wish-recipient", 20, 101],
        ["fixture-wish-other", 32, 49],
    ].map(([id, value, max]) => ({
        _id: id,
        prototypeToken: { actorLink: true },
        system: { health: { value, max }, custom: { retained: id } },
        flags: { ptu: { fixtureTag: id } },
    })));
    const sourceSnapshot = structuredClone(sources);
    const [casterId, recipientId, otherId] = sources.map((source) => source._id);
    const trace = [];
    const bulkCalls = [];
    const preUpdateCalls = [];
    const unexpected = [];
    const world = new Map();
    const noRules = Object.freeze([]);
    const bulkResult = Object.freeze({ fixture: "bulk update boundary" });

    function forbidden(name) {
        unexpected.push(name);
        assert.fail("Unexpected call to " + name);
    }

    class NativeActorBoundary {
        static async updateDocuments(updates, context) {
            trace.push(["super.updateDocuments"]);
            bulkCalls.push({ actorClass: this, updates, context, snapshot: structuredClone(updates) });
            return bulkResult;
        }

        async _preUpdate(changed, options, user) {
            trace.push(["super._preUpdate"]);
            preUpdateCalls.push({ actor: this, changed, options, user, snapshot: structuredClone(changed) });
        }

        clone() { forbidden("Actor.clone"); }
        update() { forbidden("Actor.update"); }
        createEmbeddedDocuments() { forbidden("Actor.createEmbeddedDocuments"); }
        deleteEmbeddedDocuments() { forbidden("Actor.deleteEmbeddedDocuments"); }
    }

    const config = { PTU: { Actor: {} } };
    const game = Object.freeze({
        actors: Object.freeze({
            get(id) {
                trace.push(["game.actors.get", id]);
                return world.get(id);
            },
        }),
        get packs() { forbidden("game.packs"); },
        get settings() { forbidden("game.settings"); },
    });
    const bindings = { Actor: NativeActorBoundary, CONFIG: config, game };
    const sandbox = Object.create(null);
    const context = createContext(sandbox);
    const priorDescriptors = Object.getOwnPropertyDescriptors(sandbox);
    let diagnosticFailed = false;
    let diagnosticFailure;
    try {
        for (const [name, value] of Object.entries(bindings)) {
            assert.equal(Object.getOwnPropertyDescriptor(sandbox, name), undefined);
            Object.defineProperty(sandbox, name, { value, configurable: true });
        }
        const { PTUActor, processPreUpdateActorHooks } = runInContext(
            '(function () { "use strict";\n' + helperSource + "\n" + actorDefinition +
                "\nreturn { PTUActor, processPreUpdateActorHooks };\n})()",
            context,
            { filename: "wish-recipient-update-payload:actor-and-rules", timeout: 1_000 },
        );
        assert.equal(Function.prototype.toString.call(PTUActor), actorDefinition);
        assert.equal(Function.prototype.toString.call(processPreUpdateActorHooks), helperSource);
        assert.equal(Object.getPrototypeOf(PTUActor), NativeActorBoundary);
        config.PTU.Actor.documentClass = PTUActor;

        const actors = sources.map((source) => {
            const { prototypeToken, system, flags } = structuredClone(source);
            const actor = Object.assign(Object.create(PTUActor.prototype), {
                id: source._id, _source: source, prototypeToken, system, flags,
            });
            Object.defineProperty(actor, "rules", { get() {
                trace.push(["rules", this.id]);
                return noRules;
            } });
            world.set(actor.id, actor);
            return actor;
        });
        const states = actors.map(actorState);
        const stateSnapshot = structuredClone(states);
        const recipient = world.get(recipientId);
        assert.ok(recipient instanceof PTUActor);
        assert.equal(recipient.prototypeToken.actorLink, true);

        // The receipt name and HP are fixture inputs. Neither is calculated or stored here.
        const receipt = Object.freeze({
            useId: "fixture-original-wish-use",
            moveId: "moves.IhG2cFq2x7jzUzg8",
            casterId,
            recipientId,
        });
        const entry = Object.freeze({ _id: recipientId, [RECEIPT_FIELD]: receipt, [HP_FIELD]: 70 });
        const updates = Object.freeze([entry]);
        const expected = structuredClone(entry);
        const updateContext = Object.freeze({ pack: null });

        assert.equal(await PTUActor.updateDocuments(updates, updateContext), bulkResult);
        assert.equal(bulkCalls.length, 1);
        const [bulk] = bulkCalls;
        assert.equal(bulk.actorClass, PTUActor);
        assert.equal(bulk.updates, updates);
        assert.equal(bulk.updates.length, 1);
        assert.equal(bulk.updates[0], entry);
        assert.equal(bulk.context, updateContext);
        assert.deepEqual(bulk.snapshot, [expected]);
        assert.equal(preUpdateCalls.length, 0);

        // Call the actual instance hook directly. Native dispatch stays outside this fixture.
        const options = Object.freeze({ fixture: true });
        const user = Object.freeze({ id: "fixture-wish-user" });
        await recipient._preUpdate(entry, options, user);
        assert.equal(preUpdateCalls.length, 1);
        const [hook] = preUpdateCalls;
        assert.equal(hook.actor, recipient);
        assert.equal(hook.changed, entry);
        assert.equal(hook.changed._id, recipientId);
        assert.equal(hook.changed[RECEIPT_FIELD], receipt);
        assert.equal(hook.changed[HP_FIELD], 70);
        assert.equal(hook.options, options);
        assert.equal(hook.user, user);
        assert.deepEqual(hook.snapshot, expected);
        assert.deepEqual(updates, [expected]);

        assert.deepEqual(trace, [
            ["game.actors.get", recipientId],
            ["rules", recipientId],
            ["super.updateDocuments"],
            ["super._preUpdate"],
        ]);
        assert.deepEqual(unexpected, []);
        assert.deepEqual([...world.keys()], [casterId, recipientId, otherId]);
        const finalStates = actors.map(actorState);
        assert.deepEqual(finalStates, stateSnapshot);
        actors.forEach((actor, index) => {
            assert.equal(world.get(actor.id), actor);
            for (const key of Object.keys(states[index])) {
                assert.equal(finalStates[index][key], states[index][key], actor.id + " " + key);
            }
        });
        assert.deepEqual(sources, sourceSnapshot);
    } catch (error) {
        diagnosticFailed = true;
        diagnosticFailure = error;
    } finally {
        const cleanupFailures = [];
        for (const name of Object.keys(bindings)) {
            try {
                assert.ok(Reflect.deleteProperty(sandbox, name), name);
            } catch (error) {
                cleanupFailures.push(error);
            }
        }
        try {
            assert.deepEqual(Object.getOwnPropertyDescriptors(sandbox), priorDescriptors);
        } catch (error) {
            cleanupFailures.push(error);
        }
        if (cleanupFailures.length > 0) {
            if (diagnosticFailed) {
                throw new AggregateError(
                    [diagnosticFailure, ...cleanupFailures],
                    "Wish forwarding diagnostic and fixture cleanup failed",
                    { cause: diagnosticFailure },
                );
            }
            throw new AggregateError(cleanupFailures, "Wish forwarding fixture cleanup failed");
        }
    }
    if (diagnosticFailed) throw diagnosticFailure;
});
