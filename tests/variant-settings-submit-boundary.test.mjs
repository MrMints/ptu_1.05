import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import Handlebars from "handlebars";

const menuTemplate = readFileSync(new URL("../static/templates/config/settings/menu.hbs", import.meta.url), "utf8");

function installGlobals(t, globals) {
    for (const [name, value] of Object.entries(globals)) {
        const previous = Object.getOwnPropertyDescriptor(globalThis, name);
        Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
        t.after(() => {
            if (previous) Object.defineProperty(globalThis, name, previous);
            else delete globalThis[name];
        });
    }
}

class OfflineFormApplication {
    renders = 0;
    closes = 0;

    render() {
        this.renders++;
    }

    async close() {
        this.closes++;
    }
}

test("Variant Settings keep draft edits separate from Save", async t => {
    installGlobals(t, { FormApplication: OfflineFormApplication });
    const { VariantSettings } = await import("../src/module/system/settings/variant.js");
    const { settingsToSheetData } = await import("../src/module/system/settings/base.js");

    const renderer = Handlebars.create();
    renderer.registerHelper({
        localize: value => value,
        selectOptions: () => "",
        checked: value => value ? "checked" : "",
        and: (left, right) => left && right,
        is: (left, right) => left === right,
        getGameSetting: key => game.settings.get("ptu", key),
    });
    const renderMenu = renderer.compile(menuTemplate);

    function dexExpDisabled(menu) {
        const settings = settingsToSheetData(VariantSettings.settings, menu.cache, menu.prefix);
        const checkbox = renderMenu({ settings }).match(/<input type="checkbox" name="useDexExp"[^>]*>/)?.[0];
        assert.ok(checkbox, "Variant Settings renders the Dex Exp checkbox");
        return /\sdisabled(?=[\s/>])/.test(checkbox);
    }

    function openForm(t, trainerAdvancement = "data-revamp", useDexExp = true) {
        const saved = Object.fromEntries(VariantSettings.SETTINGS.map(key =>
            [key, VariantSettings.settings[key].default]));
        Object.assign(saved, { trainerAdvancement, useDexExp });
        const writes = [];
        const reloads = [];
        installGlobals(t, {
            game: { settings: {
                get(namespace, key) {
                    assert.equal(namespace, "ptu");
                    assert.ok(key.startsWith("variant."));
                    const name = key.slice("variant.".length);
                    return Object.hasOwn(saved, name) ? saved[name] : VariantSettings.settings[name].default;
                },
                async set(namespace, key, value) {
                    assert.equal(namespace, "ptu");
                    assert.ok(key.startsWith("variant."));
                    writes.push([key, value]);
                    const name = key.slice("variant.".length);
                    saved[name] = value === undefined ? VariantSettings.settings[name].default : value;
                    return saved[name];
                },
            } },
            SettingsConfig: { reloadConfirm: options => reloads.push(options) },
        });
        return { menu: new VariantSettings(), saved, writes, reloads };
    }

    await t.test("an ordinary change updates the draft and rerenders without a write", async t => {
        const { menu, saved, writes, reloads } = openForm(t);
        const before = { ...saved };
        const draft = { ...saved, useTutorPoints: false };

        await menu._updateObject(new Event("change"), draft);

        assert.deepEqual(menu.cache, draft);
        assert.equal(menu.renders, 1);
        assert.equal(menu.closes, 0);
        assert.deepEqual(writes, []);
        assert.deepEqual(reloads, []);
        assert.deepEqual(saved, before);
    });

    await t.test("closing after an unsaved change leaves the saved settings intact", async t => {
        const { menu, saved, writes, reloads } = openForm(t);
        const before = { ...saved };
        const draft = { ...saved, trainerAdvancement: "short-track" };

        await menu._updateObject(new Event("change"), draft);
        await menu.close();

        assert.equal(menu.cache.trainerAdvancement, "short-track");
        assert.equal(menu.closes, 1);
        assert.deepEqual(writes, []);
        assert.deepEqual(reloads, []);
        assert.deepEqual(saved, before);
    });

    for (const [savedMode, draftMode, disabled] of [
        ["data-revamp", "original", false],
        ["original", "data-revamp", true],
    ]) {
        await t.test(`Dex Exp follows an unsaved change from ${savedMode} to ${draftMode}`, async t => {
            const { menu, saved, writes, reloads } = openForm(t, savedMode, savedMode === "original");
            const before = { ...saved };
            assert.equal(dexExpDisabled(menu), savedMode === "data-revamp");

            await menu._updateObject(new Event("change"), { ...saved, trainerAdvancement: draftMode });

            assert.equal(menu.cache.trainerAdvancement, draftMode);
            assert.equal(menu.renders, 1);
            assert.deepEqual(writes, []);
            assert.deepEqual(reloads, []);
            assert.deepEqual(saved, before);
            assert.equal(dexExpDisabled(menu), disabled);
        });
    }

    for (const hasRecord of [false, true]) {
        const state = hasRecord ? "an explicit false" : "an absent";
        await t.test(`unchanged Data Revamp Save preserves ${state} Dex Exp record`, async t => {
            const { menu, saved, writes, reloads } = openForm(t, "data-revamp", false);
            if (!hasRecord) delete saved.useDexExp;
            const before = { ...saved };
            const settings = settingsToSheetData(VariantSettings.settings, menu.cache, menu.prefix);
            const html = renderMenu({ settings });
            const data = {};
            const disabled = [];
            for (const [control, key] of html.matchAll(/<(?:input|select)\b[^>]*\bname="([^"]+)"[^>]*>/g)) {
                if (/\sdisabled(?=[\s/>])/.test(control)) disabled.push(key);
                else data[key] = control.startsWith("<select") ? settings[key].value : /\schecked\b/.test(control);
            }
            assert.deepEqual(disabled, ["useDexExp"]);
            assert.equal(data.trainerAdvancement, "data-revamp");
            assert.equal(Object.hasOwn(data, "useDexExp"), false);

            await menu._updateObject(new Event("submit"), data);

            assert.deepEqual({ writes, reloads, hasRecord: Object.hasOwn(saved, "useDexExp") },
                { writes: [], reloads: [], hasRecord });
            assert.deepEqual(saved, before);
        });
    }

    await t.test("Save persists the selected mode and applies the existing Dex Exp correction once", async t => {
        const { menu, saved, writes, reloads } = openForm(t, "original");
        const draft = { ...saved, trainerAdvancement: "data-revamp" };

        await menu._updateObject(new Event("change"), draft);
        assert.deepEqual(writes, []);
        await menu._updateObject(new Event("submit"), draft);

        assert.deepEqual(writes, [
            ["variant.trainerAdvancement", "data-revamp"],
            ["variant.useDexExp", false],
        ]);
        assert.equal(saved.trainerAdvancement, "data-revamp");
        assert.equal(saved.useDexExp, false);
        assert.deepEqual(reloads, [{ world: true }]);
        assert.equal(menu.closes, 1);
    });

    await t.test("Save in a compatible mode preserves Dex Exp", async t => {
        const { menu, saved, writes, reloads } = openForm(t, "original");
        const draft = { ...saved, trainerAdvancement: "long-track" };

        await menu._updateObject(new Event("submit"), draft);

        assert.deepEqual(writes, [["variant.trainerAdvancement", "long-track"]]);
        assert.deepEqual(saved, draft);
        assert.deepEqual(reloads, [{ world: true }]);
        assert.equal(menu.closes, 1);
    });
});
