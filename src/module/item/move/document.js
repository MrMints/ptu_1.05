import { sluggify } from '../../../util/misc.js';
import { PTUCondition, PTUItem } from '../index.js';
import { isOriginalWish, recordOriginalWishUse } from "../../../util/wish.js";
class PTUMove extends PTUItem {
    get rollable() {
        return !(isNaN(Number(this.system.ac ?? undefined)) && isNaN(Number(this.system.damageBase ?? undefined)));
    }

    get usable() {
        return !this.rollable && this.system.frequency !== "Static";
    }

    /** @override */
    get rollOptions() {
        const options = super.rollOptions;
        if(this.isDamaging && this.damageBase.isStab) {
            options.all['move:is-stab'] = true;
            options.item['move:is-stab'] = true;
        }
        if (this.isDamaging && this.damageBase.isStab && !!options.all[`move:damage-base:${this.damageBase.preStab}`]) {
            delete this.flags.ptu.rollOptions.all[`move:damage-base:${this.damageBase.preStab}`];
            delete this.flags.ptu.rollOptions.item[`move:damage-base:${this.damageBase.preStab}`];

            this.flags.ptu.rollOptions.all[`move:damage-base:${this.damageBase.postStab}`] = true;
            this.flags.ptu.rollOptions.item[`move:damage-base:${this.damageBase.postStab}`] = true;

            options.all[`move:damage-base:${this.damageBase.postStab}`] = true;
            options.item[`move:damage-base:${this.damageBase.postStab}`] = true;
        }
        for(const keyword of this.system.keywords) {
            options.all[`move:${sluggify(keyword)}`] = true;
            options.item[`move:${sluggify(keyword)}`] = true;
        }
        return options;
    }

    /** @override */
    get realId() {
        return this.system.isStruggle
            ? `struggle-${this.system.type.toLocaleLowerCase(game.i18n.lang)}-${this.system.category.toLocaleLowerCase(game.i18n.lang)}${this.system.isRangedStruggle ? "-ranged" : ""}`
            : super.realId;
    }

    get isDamaging() {
        return !isNaN(Number(this.system.damageBase ?? undefined));
    }

    get isFiveStrike() {
        return (!!this.rollOptions.item["move:range:five-strike"]) || (!!this.rollOptions.item["move:five-strike"]);
    }

    get damageBase() {
        if (!this.isDamaging) return null;
        const result = {
            preStab: isNaN(Number(this.system.damageBase)) ? 0 : Number(this.system.damageBase),
            postStab: 0,
            isStab: false,
        }
        result.postStab = result.preStab + (!this.system.isStruggle && this.actor?.types.includes(this.system.type) ? 2 : 0);
        result.isStab = result.preStab !== result.postStab;
        return result;
    }

    /** @override */
    prepareBaseData() {
        super.prepareBaseData();

        const rollOptions = {
            all: {
                [`move:type:${sluggify(this.system.type)}`]: true,
                [`move:category:${sluggify(this.system.category)}`]: true,
                [`move:frequency:${sluggify(this.system.frequency)}`]: true,
            },
        }

        const ranges = this.system.range?.split(",").map(r => r.trim()) ?? [];
        for (const range of ranges) {
            rollOptions.all[`move:range:${sluggify(range)}`] = true;
        }

        if (this.isDamaging) {
            rollOptions.all[`move:damage-base:${this.damageBase.postStab}`] = true;
            rollOptions.all[`move:damage-base:pre-stab:${this.damageBase.preStab}`] = true;
        }
        if (!isNaN(Number(this.system.ac))) rollOptions.all[`move:ac:${this.system.ac}`] = true;
        rollOptions.item = rollOptions.all;

        this.flags.ptu = foundry.utils.mergeObject(this.flags.ptu, {rollOptions});
        this.flags.ptu.rollOptions.attack = Object.keys(this.flags.ptu.rollOptions.all).reduce((obj, key) => {
            obj[key.replace("move:", "attack:").replace("item:", "attack:")] = true;
            return obj;
        }, {});
    }

    /** Confirm an already-adjudicated original Wish use. */
    async confirmOriginalWishActivation() {
        const sourceId = "Compendium.ptu.moves.Item.IhG2cFq2x7jzUzg8";
        const unsupported = (reason, details) => ({ outcome: "unsupported", reason, ...details });
        const identified = id => typeof id === "string" && id.length > 0;
        const snapshot = () => {
            const sources = [this._stats?.compendiumSource, this.flags?.core?.sourceId];
            if (this.type !== "move" || this.sourceId !== sourceId || !sources.includes(sourceId) ||
                sources.some(id => id != null && id !== sourceId)) return null;

            const { actor: caster, uuid: moveUuid, id } = this;
            const user = game.user;
            if (![id, moveUuid, caster?.uuid, user?.id].every(identified) || caster.items?.get(id) !== this ||
                user.isGM !== true || caster.primaryUpdater !== user) return null;

            const targets = [...(user.targets ?? [])];
            if (targets.length !== 1) return null;
            const { actor: recipient, document: token } = targets[0] ?? {};
            if (![recipient?.uuid, token?.uuid].every(identified) || recipient.uuid === caster.uuid ||
                recipient.canUserModify?.(user, "update") !== true) return null;

            const combat = game.combat;
            const { combatant, round, turn } = combat ?? {};
            if (combat?.started !== true || ![combat.uuid, combatant?.id].every(identified) ||
                combatant.actor !== caster || !Number.isSafeInteger(round) || round < 1 ||
                !Number.isSafeInteger(turn) || turn < 0 || combat.turns?.[turn] !== combatant) return null;

            return {
                refs: [user, caster, recipient, token, combat, combatant],
                binding: {
                    moveUuid, casterUuid: caster.uuid, recipientUuid: recipient.uuid, recipientTokenUuid: token.uuid,
                    combatUuid: combat.uuid, combatantId: combatant.id, round, turn, userId: user.id,
                },
                name: typeof recipient.name === "string" ? recipient.name : "",
            };
        };

        try {
            const before = snapshot();
            if (!before) return unsupported("context");

            const label = [before.name, before.binding.recipientUuid].filter(Boolean).join(" ");
            const safeLabel = label.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
            let response;
            try {
                response = await foundry.applications.api.DialogV2.confirm({
                    window: { title: "Confirm original Wish use" },
                    content: "<p>Confirm an already-adjudicated use of original Wish on " + safeLabel + ".</p>" +
                        "<p>This confirmation does not roll, spend or refund uses, or heal.</p>",
                    rejectClose: false,
                });
            } catch (error) {
                return unsupported("confirmation-error", { error });
            }

            if (response === false || response === null) {
                return { outcome: "cancelled", reason: response === false ? "declined" : "closed" };
            }
            if (response !== true) return unsupported("unexpected-response", { response });

            const after = snapshot();
            if (!after || before.refs.some((ref, index) => ref !== after.refs[index]) ||
                Object.keys(before.binding).some(key => before.binding[key] !== after.binding[key])) {
                return unsupported("context-changed");
            }
            const confirmationId = foundry.utils.randomID();
            if (!identified(confirmationId)) return unsupported("confirmation-id");
            return { outcome: "confirmed", confirmationId, sourceId, ...before.binding };
        } catch (error) {
            return unsupported("context-error", { error });
        }
    }

    /** @override */
    async use(options = {}) {
        if (this.isDamaging || this.system.frequency === "Static") return;

        const originalWish = !this.referenceEffect && isOriginalWish(this);
        let didSomething = false;
        const conditions = new Set(this.actor.getFilteredRollOptions("condition"))
        if (conditions.has("condition:confused")) {
            const succeeds = await PTUCondition.HandleConfusion(this, this.actor);
            if (originalWish && !succeeds) return { outcome: "cancelled", reason: "confusion" };
            didSomething = true;
        }

        if (originalWish) {
            if (options.targets !== undefined) {
                const selected = [...(game.user.targets ?? [])];
                if (!Array.isArray(options.targets) || options.targets.length !== 1 ||
                    selected.length !== 1 || selected[0] !== options.targets[0]) {
                    ui.notifications.warn("Select the intended Wish recipient before confirming its use.");
                    return { outcome: "unsupported", reason: "target-mismatch" };
                }
            }
            const result = await this.recordConfirmedOriginalWishUse(undefined, { automate: true });
            if (result.outcome === "recorded") {
                ui.notifications.info("Original Wish recorded for the end of the caster's next turn.");
            } else if (result.outcome !== "cancelled") {
                ui.notifications.warn("Original Wish needs manual review. Check for a pending receipt before retrying.");
            }
            return result;
        }

        if (this.referenceEffect) {
            const results = [];
            const effect = await fromUuid(this.referenceEffect);
            if (this.range.includes("Self")) {
                const result = await effect.apply([this.actor], this.actor);
                if (result) results.push(...result);
            }
            else {
                const targets = options.targets || [...game.user.targets] || canvas.tokens.controlled;
                const result = await effect.apply(targets, this.actor);
                if (result) results.push(...result);
            }

            if (results.length > 0) {
                const statements = results.map((effect) =>
                    game.i18n.format("PTU.Broadcast.ApplyEffect", { actor: effect.actor.link, effect: effect.link, source: this.actor.link })
                ).filter(s => s).join("<br/>")
                const enrichedHtml = await foundry.applications.ux.TextEditor.implementation.enrichHTML(statements, { async: true })
                const chatData = {
                    user: game.user.id,
                    speaker: ChatMessage.getSpeaker({ actor: this.actor }),
                    content: await foundry.applications.handlebars.renderTemplate("systems/ptu/static/templates/chat/effect-applied.hbs", { statements: enrichedHtml }),
                    type: CONST.CHAT_MESSAGE_STYLES.OTHER,
                    whisper: this.actor.hasPlayerOwner ? [game.user.id] : game.users.filter(u => u.isGM).map(u => u.id),
                };
                await ChatMessage.create(chatData);
                didSomething = true;
            }
        }

        if (!didSomething) {
            ui.notifications.warn(game.i18n.localize("PTU.Notifications.NoEffect"));
        }
    }

    /** Record a GM-confirmed original Wish use. Replay only inspects an earlier receipt. */
    async recordConfirmedOriginalWishUse(replay, options) {
        return recordOriginalWishUse(this, () => game, () => foundry.utils.randomID(), replay, options);
    }
}

export { PTUMove }