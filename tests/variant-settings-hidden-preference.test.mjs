import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import Handlebars from "handlebars";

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

const hiddenKey = "advancementRework";
const menuTemplate = readFileSync(new URL("../static/templates/config/settings/menu.hbs", import.meta.url), "utf8");

test("Variant Settings Save preserves hidden preferences omitted from the form", async t => {
    installGlobals(t, { FormApplication: class { close() { this.closed = true; } } });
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
    const render = renderer.compile(menuTemplate);

    function openForm(t, hiddenValue) {
        const world = Object.fromEntries(VariantSettings.SETTINGS.map(key =>
            [`variant.${key}`, VariantSettings.settings[key].default]));
        world[`variant.${hiddenKey}`] = hiddenValue;
        const writes = [];
        const reloads = [];
        installGlobals(t, {
            game: { settings: {
                get(namespace, key) {
                    assert.equal(namespace, "ptu");
                    return world[key];
                },
                async set(namespace, key, value) {
                    assert.equal(namespace, "ptu");
                    writes.push([key, value]);
                    world[key] = value;
                    return value;
                },
            } },
            SettingsConfig: { reloadConfirm: options => reloads.push(options) },
        });
        return { menu: new VariantSettings(), world, writes, reloads };
    }

    function displayedData(menu, edits = {}) {
        const settings = settingsToSheetData(VariantSettings.settings, menu.cache, menu.prefix);
        for (const [key, value] of Object.entries(edits)) settings[key].value = value;
        const html = render({ settings, instructions: "Variant Settings" });
        assert.match(html, /<button type="submit">/);
        assert.doesNotMatch(html, /name="advancementRework"/);

        // Use the rendered controls to model the values delivered to the form handler.
        const entries = [...html.matchAll(/<(?:input|select)\b[^>]*\bname="([^"]+)"[^>]*>/g)]
            .map(([control, key]) => [key, control.includes('type="checkbox"')
                ? /\schecked(?=[\s/>])/.test(control)
                : settings[key].value]);
        const data = Object.fromEntries(entries);
        assert.equal(Object.hasOwn(data, hiddenKey), false);
        return data;
    }

    for (const hiddenValue of [true, false]) {
        await t.test(`unchanged Save preserves a stored ${hiddenValue}`, async t => {
            const { menu, world, writes, reloads } = openForm(t, hiddenValue);
            const data = displayedData(menu);
            const before = { ...world };

            await menu._updateObject(new Event("submit"), data);

            assert.deepEqual(writes, []);
            assert.deepEqual(reloads, []);
            assert.deepEqual(world, before);
            assert.equal(menu.cache[hiddenKey], hiddenValue);
            assert.equal(menu.closed, true);
        });
    }

    await t.test("Save still clears a visible unchecked Tutor Points box", async t => {
        const { menu, world, writes, reloads } = openForm(t, true);
        const data = displayedData(menu, { useTutorPoints: false });
        assert.equal(data.useTutorPoints, false);

        await menu._updateObject(new Event("submit"), data);

        assert.deepEqual(writes, [["variant.useTutorPoints", false]]);
        assert.deepEqual(reloads, []);
        assert.equal(world["variant.useTutorPoints"], false);
        assert.equal(world[`variant.${hiddenKey}`], true);
        assert.equal(menu.cache[hiddenKey], true);
    });

    await t.test("an inherited hidden value is not a submitted field", async t => {
        const { menu, world, writes, reloads } = openForm(t, true);
        const data = Object.setPrototypeOf(displayedData(menu), { [hiddenKey]: false });

        await menu._updateObject(new Event("submit"), data);

        assert.deepEqual(writes, []);
        assert.deepEqual(reloads, []);
        assert.equal(world[`variant.${hiddenKey}`], true);
        assert.equal(menu.cache[hiddenKey], true);
    });

    await t.test("an explicit own hidden field follows the existing Save behavior", async t => {
        const { menu, world, writes, reloads } = openForm(t, true);
        const data = { ...displayedData(menu), [hiddenKey]: false };

        await menu._updateObject(new Event("submit"), data);

        assert.deepEqual(writes, [[`variant.${hiddenKey}`, false]]);
        assert.deepEqual(reloads, [{ world: true }]);
        assert.equal(world[`variant.${hiddenKey}`], false);
        assert.equal(menu.cache[hiddenKey], false);
    });
});
