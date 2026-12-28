import { calculateOriginalWishHealing } from "./wish-healing.js";

const ORIGINAL_WISH = "Compendium.ptu.moves.Item.IhG2cFq2x7jzUzg8";
const FLAG = "pendingOriginalWishUse";
const FLAG_PATH = "flags.ptu." + FLAG;

// Protect this client from repeating an uncertain write to the same recipient.
const attempts = new Map();
let issuingSession;

const identified = id => typeof id === "string" && id.trim().length > 0;
const reconciliation = (reason, attempt) => ({
    outcome: "reconciliation", reason, ...(attempt ? { receipt: attempt.receipt } : {}),
});

function sameFields(actual, expected) {
    if (!actual || typeof actual !== "object") return false;
    const keys = Reflect.ownKeys(expected);
    return Reflect.ownKeys(actual).length === keys.length &&
        keys.every(key => Object.hasOwn(actual, key) && actual[key] === expected[key]);
}

export function isOriginalWish(move) {
    const sources = [move._stats?.compendiumSource, move.flags?.core?.sourceId];
    return move.type === "move" && move.sourceId === ORIGINAL_WISH && sources.includes(ORIGINAL_WISH) &&
        !sources.some(id => id != null && id !== ORIGINAL_WISH) && move.flags?.ptu?.selectedVersion == null;
}

function capture(move, host) {
    const { user, world, system, socket, sessionId } = host ?? {};
    const socketId = socket?.id;
    const caster = move.actor;
    if (!isOriginalWish(move) ||
        ![move.id, move.uuid, caster?.uuid, user?.id, world?.id, sessionId, socketId].every(identified) ||
        system?.id !== "ptu" || socket.connected !== true || user.isGM !== true ||
        caster.primaryUpdater !== user || caster.items?.get(move.id) !== move) return null;

    const targets = [...(user.targets ?? [])];
    if (targets.length !== 1) return null;
    const { actor: recipient, document: recipientToken } = targets[0] ?? {};
    if (![recipient?.id, recipient?.uuid, recipientToken?.id, recipientToken?.uuid].every(identified) ||
        recipient.uuid === caster.uuid || recipientToken.actorLink !== true || recipientToken.actor !== recipient ||
        host.actors?.get(recipient.id) !== recipient || recipient.canUserModify?.(user, "update") !== true ||
        typeof recipient.getFlag !== "function" || typeof recipient.update !== "function") return null;

    const combat = host.combat;
    const { combatant, round, turn } = combat ?? {};
    if (combat?.started !== true || ![combat.uuid, combatant?.id].every(identified) ||
        combatant.actor !== caster || !Number.isSafeInteger(round) || round < 1 ||
        !Number.isSafeInteger(turn) || turn < 0 || combat.turns?.[turn] !== combatant) return null;

    const casterToken = combatant.token;
    const scene = casterToken?.parent;
    if (![casterToken?.id, casterToken?.uuid, scene?.id, scene?.uuid].every(identified) ||
        casterToken.actor !== caster || casterToken.uuid === recipientToken.uuid ||
        recipientToken.parent !== scene || host.scenes?.get(scene.id) !== scene ||
        scene.tokens?.get(casterToken.id) !== casterToken || scene.tokens?.get(recipientToken.id) !== recipientToken) return null;

    return {
        recipient,
        key: JSON.stringify([world.id, recipient.uuid]),
        refs: [move, caster, recipient, casterToken, recipientToken, combat, combatant, scene],
        session: { host, user, world, system, socket, sessionId, socketId },
        attestation: {
            sourceId: ORIGINAL_WISH, moveUuid: move.uuid, casterUuid: caster.uuid,
            recipientUuid: recipient.uuid, recipientTokenUuid: recipientToken.uuid,
            combatUuid: combat.uuid, combatantId: combatant.id, round, turn, userId: user.id,
        },
        scope: { worldId: world.id, systemId: system.id, sceneUuid: scene.uuid, casterTokenUuid: casterToken.uuid },
    };
}

function sameContext(a, b, turn = a.attestation.turn) {
    return b !== null && a.refs.every((ref, index) => ref === b.refs[index]) &&
        sameFields(a.session, b.session) && sameFields(b.attestation, { ...a.attestation, turn }) && sameFields(a.scope, b.scope);
}

function isSavedResolution(saved, context) {
    if (!saved || typeof saved !== "object" || saved.schemaVersion !== 1 || saved.status !== "resolved" ||
        saved.sourceId !== ORIGINAL_WISH || saved.worldId !== context.scope.worldId ||
        saved.systemId !== context.scope.systemId || saved.recipientUuid !== context.recipient.uuid ||
        !identified(saved.confirmationId) || !identified(saved.sessionId)) return false;
    const fields = ["schemaVersion", "status", "confirmationId", "sessionId",
        ...Object.keys(context.attestation), ...Object.keys(context.scope)];
    return Reflect.ownKeys(saved).length === fields.length && fields.every(field => Object.hasOwn(saved, field));
}

function inspectPending(context, replay) {
    const attempt = attempts.get(context.key);
    if (attempt?.phase === "writing" || attempt?.phase === "resolving") {
        return { outcome: "conflict", reason: "write-in-progress" };
    }
    if (attempt?.phase === "uncertain") return reconciliation("previous-write-unverified", attempt);
    if (attempt?.phase === "due-unverified") return reconciliation("due-turn-unverified", attempt);

    const saved = context.recipient.getFlag("ptu", FLAG);
    if (attempt?.phase === "resolved") {
        if (!sameFields(saved, attempt.resolution)) return reconciliation("saved-resolution-changed", attempt);
        if (replay === undefined) return null;
        if (sameFields(context.session, attempt.context.session) && sameFields(replay, attempt.receipt)) {
            return { outcome: "already-resolved", receipt: attempt.resolution };
        }
        return reconciliation("replay-context-or-receipt-changed", attempt);
    }
    if (!attempt) {
        // A terminal receipt can allow a fresh use after reload. Replays never create a new use.
        if (replay === undefined && isSavedResolution(saved, context)) return null;
        if (saved !== undefined || replay !== undefined) return reconciliation("untracked-receipt");
        return null;
    }
    if (!sameFields(context.session, attempt.context.session)) return reconciliation("session-changed", attempt);
    if (!sameFields(saved, attempt.receipt)) return reconciliation("saved-receipt-changed", attempt);
    if (replay === undefined) return { outcome: "conflict", reason: "recipient-already-pending", receipt: attempt.receipt };
    if (!sameContext(context, attempt.context) || !sameFields(replay, attempt.receipt)) {
        return reconciliation("replay-context-or-receipt-changed", attempt);
    }
    return { outcome: "already-recorded", receipt: attempt.receipt };
}

function sessionTag(session, makeId) {
    if (issuingSession && sameFields(issuingSession.session, session)) return issuingSession.tag;
    const tag = makeId();
    if (!identified(tag)) return null;
    // Persist only a local correlation ID. Session and socket identifiers stay in memory.
    issuingSession = { session, tag };
    return tag;
}

/** An optional replay only checks an existing receipt from this client session. */
export async function recordOriginalWishUse(move, getHost, makeId, replay, { automate = false } = {}) {
    let attempt;
    try {
        const before = capture(move, getHost());
        if (!before) return replay === undefined
            ? { outcome: "unsupported", reason: "context" }
            : reconciliation("replay-context-changed");
        const pending = inspectPending(before, replay);
        if (pending) return pending;
        const frame = automate ? originalWishFrame(before, getHost) : null;
        if (automate && !frame) return { outcome: "unsupported", reason: "turn-tracking-context" };

        const confirmation = await move.confirmOriginalWishActivation();
        if (confirmation?.outcome === "cancelled" || confirmation?.outcome === "unsupported") return confirmation;
        const after = capture(move, getHost());
        const confirmationId = confirmation?.confirmationId;
        if (!sameContext(before, after) || !identified(confirmationId) ||
            !sameFields(confirmation, { outcome: "confirmed", confirmationId, ...after.attestation })) {
            return reconciliation("confirmation-context-changed");
        }

        const competing = inspectPending(after);
        if (competing) return competing;
        if (frame && !sameForwardFrame(originalWishFrame(after, getHost), frame)) {
            return reconciliation("turn-tracking-context-changed");
        }
        const sessionId = sessionTag(after.session, makeId);
        if (sessionId === null) return { outcome: "unsupported", reason: "session-tag" };
        const receipt = Object.freeze({
            schemaVersion: 1, status: "pending", confirmationId, sessionId, ...after.attestation, ...after.scope,
        });

        const existing = frame && forwardChains.get(frame.combat);
        const chain = frame && (existing?.reason === null ? existing : startForwardChain(frame.combat));
        attempt = { context: after, receipt, frame, chain, getHost, phase: "writing" };
        attempts.set(after.key, attempt);
        const updated = await after.recipient.update({ [FLAG_PATH]: { ...receipt } });
        // The Actor update may have started an asynchronous initiative sort before it returned.
        if (chain?.reindex) await chain.reindex.done;
        const current = capture(move, getHost());
        if (updated !== after.recipient || !sameContext(after, current, attempt.frame?.turn) ||
            !sameFields(after.recipient.getFlag("ptu", FLAG), receipt) ||
            (frame && (chain.reason !== null || forwardChains.get(frame.combat) !== chain ||
                !sameForwardFrame(originalWishFrame(current, getHost), attempt.frame)))) {
            attempt.phase = "uncertain";
            return reconciliation("update-unverified", attempt);
        }
        attempt.phase = "recorded";
        return { outcome: "recorded", receipt };
    } catch {
        if (attempt) {
            attempt.phase = "uncertain";
            return reconciliation("update-error", attempt);
        }
        return replay === undefined ? { outcome: "unsupported", reason: "context-error" } : reconciliation("replay-error");
    }
}

// Forward observations belong to this client and Combat instance only.
const FORWARD_OPTION = "ptuWishForwardTicket";
const REINDEX_OPTION = "ptuWishInitiativeTicket";
const forwardChains = new WeakMap();
const outgoingTickets = new WeakMap();

function invalidateForward(chain, reason) {
    if (chain && chain.reason === null) {
        chain.reason = reason;
        for (const attempt of trackedAttempts(chain.combat)) attempt.phase = "due-unverified";
    }
    return null;
}

function startForwardChain(combat) {
    const chain = { combat, reason: null, step: null, markers: new Set() };
    forwardChains.set(combat, chain);
    return chain;
}

function trackedAttempts(combat, phase = "recorded") {
    return [...attempts.values()].filter(attempt => attempt.phase === phase && attempt.frame?.combat === combat);
}

export function hasTrackedOriginalWish(combat) {
    return trackedAttempts(combat).length > 0;
}

function completedForward(step) {
    return step.operation === "fulfilled" && step.outgoing === "acknowledged" && step.bodyReturned;
}

function readForwardFrame(combat, getHost) {
    const host = getHost();
    const { user, world, system, sessionId, socket } = host ?? {};
    const socketId = socket?.id;
    if (host?.combat !== combat || host?.combats?.get(combat.id) !== combat || combat.started !== true ||
        user?.isGM !== true || system?.id !== "ptu" || socket?.connected !== true ||
        ![combat.id, combat.uuid, user?.id, world?.id, sessionId, socketId].every(identified)) return null;

    const { round, turn, turns } = combat;
    if (!Number.isSafeInteger(round) || round < 1 || !Number.isSafeInteger(turn) ||
        !Array.isArray(turns) || combat.combatants?.size !== turns.length || turn < 0 || turn >= turns.length) return null;
    const members = [];
    const ids = new Set();
    for (const combatant of turns) {
        const { id, uuid, actor, token } = combatant ?? {};
        if (![id, uuid, actor?.uuid, token?.uuid].every(identified) || ids.has(id) ||
            combatant.encounter !== combat || combat.combatants?.get(id) !== combatant || token.actor !== actor) return null;
        ids.add(id);
        members.push(Object.freeze({
            combatant, actor, token, combatantId: id, combatantUuid: uuid, actorUuid: actor.uuid, tokenUuid: token.uuid,
        }));
    }
    if (combat.combatant !== members[turn].combatant) return null;
    return Object.freeze({
        combat, combatId: combat.id, combatUuid: combat.uuid, round, turn, members: Object.freeze(members),
        session: Object.freeze({ host, user, userId: user.id, world, worldId: world.id, system, sessionId, socket, socketId }),
    });
}

function sameForwardFrame(actual, expected) {
    return actual !== null && actual.combat === expected.combat && actual.combatId === expected.combatId &&
        actual.combatUuid === expected.combatUuid && actual.round === expected.round && actual.turn === expected.turn &&
        sameFields(actual.session, expected.session) && actual.members.length === expected.members.length &&
        actual.members.every((member, index) => sameFields(member, expected.members[index]));
}

function originalWishFrame(context, getHost) {
    const [, caster, recipient, , , combat, combatant] = context.refs;
    const frame = readForwardFrame(combat, getHost);
    if (!frame || recipient.primaryUpdater !== frame.session.user ||
        frame.members[frame.turn].combatant !== combatant || combatant.isBoss || combatant.isDefeated ||
        frame.members.filter(member => member.actor === caster).length !== 1) return null;
    const chain = forwardChains.get(combat);
    if (chain?.reindex) return null;
    if (chain?.reason === null && chain.step &&
        (!completedForward(chain.step) || chain.step.settling || !sameForwardFrame(frame, chain.step.to))) return null;
    return trackedAttempts(combat).every(attempt => sameForwardFrame(frame, attempt.frame)) ? frame : null;
}

function forwardPosition(frame) {
    const { combatantId, combatantUuid, actorUuid, tokenUuid } = frame.members[frame.turn];
    return Object.freeze({
        combatUuid: frame.combatUuid, round: frame.round, turn: frame.turn, combatantId, combatantUuid, actorUuid, tokenUuid,
    });
}

function outgoingMember(step) {
    return step.from.members[step.from.turn];
}

function validForwardAt(step, frame) {
    return sameForwardFrame(readForwardFrame(step.from.combat, step.getHost), frame) &&
        outgoingMember(step).actor.primaryUpdater === step.from.session.user;
}

function isCurrentForwardStep(step) {
    return !!step && step.chain.reason === null && step.chain.step === step &&
        forwardChains.get(step.from.combat) === step.chain;
}

function withForwardStep(step, observe) {
    if (!isCurrentForwardStep(step)) return null;
    try {
        return observe();
    } catch {
        return invalidateForward(step.chain, "observation-error");
    }
}

function ownValue(object, name) {
    return Object.getOwnPropertyDescriptor(object ?? {}, name)?.value;
}

function exactForwardPayload(value, expected) {
    if (!value || Object.getPrototypeOf(value) !== Object.prototype) return false;
    const fields = Reflect.ownKeys(expected);
    return Reflect.ownKeys(value).length === fields.length &&
        fields.every(key => Object.hasOwn(value, key) && ownValue(value, key) === expected[key]);
}

/** Observe only PTU's initiative write and its correction back to the same active combatant. */
export function beginWishInitiativeUpdate(combat, updates, getHost, makeId) {
    const chain = forwardChains.get(combat);
    if (!chain || chain.reason !== null) return null;
    const pending = [...trackedAttempts(combat, "writing"), ...trackedAttempts(combat)];
    if (!pending.length && !trackedAttempts(combat, "resolving").length) return null;
    if (chain.reindex || (chain.step && (!completedForward(chain.step) || chain.step.settling))) {
        return invalidateForward(chain, "overlapping-initiative");
    }
    try {
        const from = readForwardFrame(combat, getHost);
        if (!from || pending.some(attempt => attempt.chain !== chain || !sameForwardFrame(from, attempt.frame)) ||
            (chain.step && !sameForwardFrame(from, chain.step.to))) return invalidateForward(chain, "initiative-context");
        const expected = new Map(from.members.map(({ combatant }) => [combatant, {
            initiative: combatant.initiative, started: combatant.roundOfLastTurn,
            ended: combatant.roundOfLastTurnEnd, defeated: combatant.isDefeated,
        }]));
        const requested = new Set();
        const modified = new Set();
        for (const { _id, initiative } of updates) {
            const member = combat.combatants.get(_id);
            if (!expected.has(member) || requested.has(member) || !Number.isFinite(initiative)) {
                return invalidateForward(chain, "unqualified-initiative");
            }
            requested.add(member);
            if (member.initiative !== initiative) modified.add(member);
            expected.get(member).initiative = initiative;
        }
        if (!modified.size) return null;
        let finish;
        const done = new Promise(resolve => { finish = resolve; });
        const observation = { done, getHost, expected, beforeCorrection: null, to: null, marker: null, delivered: false };
        chain.reindex = observation;
        chain.step = null; // The preceding forward operation, if any, is already complete.
        let confirmed = false;
        const current = () => chain.reason === null && chain.reindex === observation && forwardChains.get(combat) === chain;
        return {
            prepare(turn, updated) {
                try {
                    if (!current()) return;
                    const actual = readForwardFrame(combat, getHost);
                    const members = [...from.members].sort((a, b) => combat._sortCombatants(a.combatant, b.combatant));
                    const to = { ...from, members, turn };
                    if (!actual || members[turn] !== from.members[from.turn] || (actual.turn !== from.turn && actual.turn !== turn) ||
                        !sameForwardFrame(actual, { ...to, turn: actual.turn }) || !initiativeStateMatches(observation) ||
                        !Array.isArray(updated) || updated.some(member => !requested.has(member)) ||
                        new Set(updated).size !== updated.length || [...modified].some(member => !updated.includes(member))) {
                        return invalidateForward(chain, "initiative-result-unverified");
                    }
                    const marker = makeId();
                    if (!identified(marker) || chain.markers.has(marker)) return invalidateForward(chain, "duplicate-marker");
                    chain.markers.add(marker);
                    Object.assign(observation, { beforeCorrection: actual, to, marker });
                    return { [REINDEX_OPTION]: marker };
                } catch {
                    invalidateForward(chain, "initiative-observation-error");
                }
            },
            confirm(result) {
                if (!current()) return;
                try {
                    const { beforeCorrection, to, delivered } = observation;
                    // Build 351 may already have restored the index in the acknowledged embedded update.
                    const acknowledged = delivered ? result === combat :
                        beforeCorrection.turn === to.turn && (result === combat || result === undefined);
                    if (!acknowledged || !sameForwardFrame(readForwardFrame(combat, getHost), to) ||
                        !initiativeStateMatches(observation)) {
                        return invalidateForward(chain, "initiative-correction-unverified");
                    }
                    for (const attempt of pending) attempt.frame = to;
                    confirmed = true;
                } catch {
                    invalidateForward(chain, "initiative-observation-error");
                }
            },
            finish() {
                if (!confirmed) invalidateForward(chain, "initiative-update-unverified");
                chain.reindex = null;
                finish();
            },
        };
    } catch {
        return invalidateForward(chain, "initiative-observation-error");
    }
}

function initiativeStateMatches(observation) {
    for (const [member, expected] of observation.expected) {
        if (member.initiative !== expected.initiative || member.roundOfLastTurn !== expected.started ||
            member.roundOfLastTurnEnd !== expected.ended || member.isDefeated !== expected.defeated) return false;
    }
    return true;
}

/** An unmarked turn edit, competing update or duplicate delivery cannot certify a permutation. */
export function observeWishInitiativeTurn(combat, changed, options, userId) {
    const chain = forwardChains.get(combat);
    const observation = chain?.reindex;
    if (!observation || chain.reason !== null) return false;
    try {
        const { beforeCorrection, to, marker } = observation;
        if (to && !observation.delivered && ownValue(options, REINDEX_OPTION) === marker &&
            !Object.hasOwn(options, FORWARD_OPTION) && userId === to.session.userId &&
            ["direction", "advanceTime"].every(key => !Object.hasOwn(options, key) || ownValue(options, key) === 0) &&
            (!Object.hasOwn(options, "worldTime") || exactForwardPayload(ownValue(options, "worldTime"), { delta: 0 })) &&
            Reflect.ownKeys(changed).every(key => ["turn", "_id", "_stats"].includes(key)) &&
            (!Object.hasOwn(changed, "_id") || changed._id === combat.id) && ownValue(changed, "turn") === to.turn &&
            combat.previous?.round === beforeCorrection.round && combat.previous.turn === beforeCorrection.turn &&
            combat.previous.combatantId === beforeCorrection.members[beforeCorrection.turn].combatantId &&
            sameForwardFrame(readForwardFrame(combat, observation.getHost), to) && initiativeStateMatches(observation)) {
            observation.delivered = true;
            return true;
        }
    } catch {
        // The normal Combat callback still runs if its Wish evidence cannot be read.
    }
    invalidateForward(chain, "unmatched-initiative-delivery");
    return false;
}

/** Mark reentry before the nextTurn() selection logic runs. */
export function noteWishForwardEntry(combat) {
    const chain = forwardChains.get(combat);
    if (chain?.reindex || (chain?.step && (!completedForward(chain.step) || chain.step.settling))) {
        invalidateForward(chain, "overlapping-entry");
    }
}

export function leaveWishForwardAtRoundBoundary(combat) {
    invalidateForward(forwardChains.get(combat), "round-boundary");
}

function exhaustedRound(frame) {
    const skipDefeated = frame.combat.settings.skipDefeated;
    return !(skipDefeated && frame.members[0].combatant.isDefeated) && frame.members.every(({ combatant }, index) =>
        index === frame.turn || combatant.hasActed === true || (skipDefeated && combatant.isDefeated === true));
}

/** Capture an adjacent turn or round crossing before its synchronous listeners. */
export function beginWishForward(combat, changes, options, getHost, rollover = false) {
    const chain = forwardChains.get(combat) ?? startForwardChain(combat);
    if (chain.reason !== null) return null;
    try {
        const from = readForwardFrame(combat, getHost);
        if (!from || from.members[from.turn].actor.primaryUpdater !== from.session.user) {
            return invalidateForward(chain, "unqualified-entry");
        }
        if (chain.step && (!completedForward(chain.step) || !sameForwardFrame(from, chain.step.to))) {
            return invalidateForward(chain, "discontinuous-entry");
        }
        const round = rollover ? from.round + 1 : from.round;
        const turn = rollover ? 0 : from.turn + 1;
        const time = rollover ? options.worldTime?.delta : options.advanceTime;
        if ((rollover && !exhaustedRound(from)) || changes.round !== round ||
            changes.turn !== turn || turn >= from.members.length || options.direction !== 1 ||
            !Number.isFinite(time)) {
            return invalidateForward(chain, "non-adjacent-entry");
        }
        const to = Object.freeze({ ...from, round, turn });
        const step = {
            chain, getHost, from, to, rollover, time,
            outgoingPosition: forwardPosition(from), incomingPosition: forwardPosition(to),
            changes: Object.freeze({ round, turn }),
            marker: null, delivered: false, operation: "not-submitted", outgoing: "waiting", bodyReturned: false,
        };
        chain.step = step;
        return step;
    } catch {
        return invalidateForward(chain, "entry-observation-error");
    }
}

/** Mark only the effective operation about to be submitted. */
export function markWishForwardSubmission(step, changes, options, makeId) {
    withForwardStep(step, () => {
        const expectedOptions = step.rollover
            ? { direction: 1, worldTime: ownValue(options, "worldTime") }
            : { direction: 1, advanceTime: step.time };
        if (!validForwardAt(step, step.from) || !exactForwardPayload(changes, step.changes) ||
            !exactForwardPayload(options, expectedOptions) ||
            (step.rollover && (!exhaustedRound(step.from) || !exactForwardPayload(expectedOptions.worldTime, { delta: step.time })))) {
            return invalidateForward(step.chain, "changed-effective-operation");
        }
        const marker = makeId();
        if (!identified(marker) || step.chain.markers.has(marker)) return invalidateForward(step.chain, "duplicate-marker");
        Object.defineProperty(options, FORWARD_OPTION, { value: marker, enumerable: true, configurable: true, writable: true });
        step.chain.markers.add(marker);
        step.marker = marker;
    });
}

export function watchWishForwardOperation(step, operation) {
    if (!step) return;
    step.operation = "pending";
    if (step.marker === null) invalidateForward(step.chain, "unmarked-operation");
    try {
        // Observe the returned native Promise without inserting an await into nextTurn().
        step.observedOperation = Promise.prototype.then.call(operation, result => {
            step.operation = "fulfilled";
            withForwardStep(step, () => {
                if (result !== step.from.combat || !validForwardAt(step, step.to)) {
                    invalidateForward(step.chain, "unverified-operation");
                }
            });
        }, () => {
            step.operation = "rejected";
            invalidateForward(step.chain, "operation-rejected");
        });
    } catch {
        step.operation = "unobserved";
        invalidateForward(step.chain, "unobservable-operation");
    }
}

export function finishWishForwardSubmission(step) {
    if (step?.operation === "not-submitted") invalidateForward(step.chain, "operation-not-submitted");
}

/** Bind delivery synchronously. The ordinary callback may later consult its mutable previous state. */
export function observeWishForwardUpdate(combat, changed, options, userId) {
    const chain = forwardChains.get(combat);
    const step = chain?.step;
    const hasRound = Object.hasOwn(changed ?? {}, "round");
    const hasTurn = Object.hasOwn(changed ?? {}, "turn");
    if (!step && chain?.reason === null) {
        try {
            const pending = [...trackedAttempts(combat), ...trackedAttempts(combat, "writing")];
            const displaced = pending.some(attempt => hasRound || hasTurn ||
                !sameForwardFrame(readForwardFrame(combat, attempt.getHost), attempt.frame));
            if (displaced) return invalidateForward(chain, "untagged-context-change");
        } catch {
            return invalidateForward(chain, "observation-error");
        }
    }
    return withForwardStep(step, () => {
        const marker = ownValue(options, FORWARD_OPTION);
        const coordinateChange = hasRound || hasTurn;
        if (!coordinateChange && !Object.hasOwn(options ?? {}, FORWARD_OPTION)) {
            const expected = step.delivered || step.operation === "fulfilled" ? step.to : step.from;
            if (!validForwardAt(step, expected)) invalidateForward(step.chain, "untagged-context-change");
            return null;
        }
        if (step.delivered) return invalidateForward(step.chain, "duplicate-or-overlapping-delivery");
        // Build 351 can send worldTime.delta instead of the request's advanceTime.
        const wrongTime = (Object.hasOwn(options ?? {}, "advanceTime") && ownValue(options, "advanceTime") !== step.time) ||
            (Object.hasOwn(options ?? {}, "worldTime") && ownValue(ownValue(options, "worldTime"), "delta") !== step.time);
        if (!coordinateChange || step.marker === null || marker !== step.marker ||
            userId !== step.from.session.userId || ownValue(options, "direction") !== 1 ||
            wrongTime || (hasTurn ? ownValue(changed, "turn") !== step.to.turn : step.from.turn !== step.to.turn) ||
            ((hasRound || step.rollover) && ownValue(changed, "round") !== step.to.round)) {
            return invalidateForward(step.chain, "unmatched-delivery");
        }
        const previous = combat.previous;
        if (!validForwardAt(step, step.to) || previous?.round !== step.outgoingPosition.round ||
            previous?.turn !== step.outgoingPosition.turn || previous?.combatantId !== step.outgoingPosition.combatantId) {
            return invalidateForward(step.chain, "changed-occurrence");
        }
        step.delivered = true;
        return step;
    });
}

/** Supply one opaque local handle at the existing guarded outgoing callsite. */
export function wishEndTurnArguments(step, combatant, round) {
    return withForwardStep(step, () => {
        if (!step.delivered || step.outgoing !== "waiting" || combatant !== outgoingMember(step).combatant ||
            round !== step.outgoingPosition.round || !validForwardAt(step, step.to)) {
            return invalidateForward(step.chain, "outgoing-call-mismatch");
        }
        const ticket = Object.freeze({});
        outgoingTickets.set(ticket, step);
        step.outgoing = "called";
        return [ticket];
    }) ?? [];
}

/** Acknowledges only the reached tail of the actual body and synchronous hook call. */
export function acknowledgeWishEndTurn(ticket, combatant, encounter, actor, round) {
    const step = outgoingTickets.get(ticket);
    if (!step) {
        invalidateForward(forwardChains.get(encounter), "unregistered-acknowledgment");
        return;
    }
    if (step.chain.step !== step) {
        invalidateForward(step.chain, "stale-acknowledgment");
        return;
    }
    withForwardStep(step, () => {
        const outgoing = outgoingMember(step);
        if (step.outgoing !== "called" || encounter !== step.from.combat || combatant !== outgoing.combatant ||
            actor !== outgoing.actor || round !== step.outgoingPosition.round || !validForwardAt(step, step.to)) {
            return invalidateForward(step.chain, "invalid-acknowledgment");
        }
        step.outgoing = "acknowledged";
    });
}

export function finishWishForwardOutgoing(step, bodyReturned) {
    withForwardStep(step, () => {
        if (!bodyReturned || step.outgoing !== "acknowledged" || !validForwardAt(step, step.to)) {
            return invalidateForward(step.chain, "outgoing-completion-missing");
        }
        step.bodyReturned = true;
    });
}

/** Resolve after both the confirmed update and the completed outgoing turn. Core pp. 413, 219. */
export function resolveOriginalWishTurn(step) {
    if (!step?.bodyReturned || step.settling || !step.observedOperation || !hasTrackedOriginalWish(step.from.combat)) return;
    step.settling = true;
    return step.observedOperation.then(() => withForwardStep(step, () => {
        const outgoing = outgoingMember(step).combatant;
        if (!completedForward(step) || !validForwardAt(step, step.to) || outgoing.roundOfLastTurnEnd !== step.from.round) {
            return invalidateForward(step.chain, "unverified-turn-completion");
        }
        const resolutions = [];
        for (const attempt of trackedAttempts(step.from.combat)) {
            if (!sameForwardFrame(step.from, attempt.frame)) {
                attempt.phase = "due-unverified";
                continue;
            }
            attempt.frame = step.to;
            const { combatantId, round } = step.outgoingPosition;
            if (combatantId === attempt.receipt.combatantId && round > attempt.receipt.round) {
                if (outgoing.roundOfLastTurn !== round) {
                    attempt.phase = "due-unverified";
                    continue;
                }
                resolutions.push(resolveDueOriginalWish(attempt, step));
            }
        }
        return Promise.all(resolutions);
    })).finally(() => { step.settling = false; });
}

async function resolveDueOriginalWish(attempt, step) {
    try {
        const { receipt, context } = attempt;
        const [move, caster, recipient, casterToken, target, , , scene] = context.refs;
        const { host, user } = step.to.session;
        const conditions = recipient.conditions?.active;
        const health = recipient.system?.health;
        if (!isOriginalWish(move) || caster.items?.get(move.id) !== move ||
            host.actors?.get(recipient.id) !== recipient || recipient.uuid !== receipt.recipientUuid ||
            recipient.primaryUpdater !== user || recipient.canUserModify?.(user, "update") !== true ||
            host.scenes?.get(scene.id) !== scene || scene.uuid !== receipt.sceneUuid ||
            casterToken.parent !== scene || scene.tokens?.get(casterToken.id) !== casterToken ||
            target.parent !== scene || scene.tokens?.get(target.id) !== target || target.uuid !== receipt.recipientTokenUuid ||
            target.actorLink !== true || target.actor !== recipient || !Array.isArray(conditions) ||
            !sameFields(recipient.getFlag("ptu", FLAG), receipt)) {
            attempt.phase = "due-unverified";
            return;
        }
        const healing = calculateOriginalWishHealing({
            currentHp: health?.value, realMaxHp: health?.total, effectiveCeiling: health?.max,
            isFainted: conditions.some(condition => condition.slug === "fainted") ||
                step.to.members.some(member => member.actor === recipient && member.combatant.isDefeated),
        });
        if (healing.status !== "supported") {
            attempt.phase = "due-unverified";
            return;
        }
        // Keep the same shape so Foundry's recursive merge can replace the receipt on a later cast.
        const resolution = Object.freeze({ ...receipt, status: "resolved" });
        attempt.phase = "resolving";
        // Send the absolute HP and the terminal receipt in one Actor update. Never resend an uncertain write.
        const patch = { [FLAG_PATH]: { ...resolution } };
        if (healing.gain) patch["system.health.value"] = healing.finalHp;
        const updated = await recipient.update(patch);
        if (updated !== recipient || !validForwardAt(step, step.to) || host.actors?.get(recipient.id) !== recipient ||
            recipient.system?.health?.value !== healing.finalHp ||
            !sameFields(recipient.getFlag("ptu", FLAG), resolution) || !isCurrentForwardStep(step)) {
            attempt.phase = "uncertain";
            return;
        }
        attempt.resolution = resolution;
        attempt.phase = "resolved";
    } catch {
        attempt.phase = attempt.phase === "resolving" ? "uncertain" : "due-unverified";
    }
}

/** Read the local forward observation, independently of receipt settlement. */
export function getWishForwardEvidence(combat) {
    const chain = forwardChains.get(combat);
    if (!chain) return null;
    const { step } = chain;
    if (step && completedForward(step)) {
        withForwardStep(step, () => {
            if (!validForwardAt(step, step.to)) invalidateForward(chain, "observation-context-changed");
        });
    }
    return Object.freeze({
        outcome: chain.reason !== null ? "abstained" : step && completedForward(step) ? "completed" : "pending",
        reason: chain.reason, operation: step?.operation ?? null, outgoing: step?.outgoing ?? null,
        from: step?.outgoingPosition ?? null, to: step?.incomingPosition ?? null,
    });
}
