import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import Handlebars from "handlebars";
import { CompendiumBrowserAbilitiesTab } from "../src/module/apps/compendium-browser/tabs/abilities.js";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const loadAbility = id => JSON.parse(read(`../packs/abilities/_source/${id}.json`));
const uuid = (pack, ability) => `Compendium.${pack}.${ability._id}`;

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

test("Ability rows display each record's own citation in browse and search", async t => {
    const huge = loadAbility("oNB76oqVYrjhYd7W");
    const pure = loadAbility("nuGa21WQ0QD07kQj");
    assert.deepEqual([huge.name, pure.name], ["Huge Power", "Pure Power"]);
    assert.deepEqual([huge.system.source.value, pure.system.source.value], [
        "PTR Compendiums", "PTR Compendiums",
    ]);

    function custom(id, source) {
        const ability = structuredClone(huge);
        ability._id = id;
        ability.system.source = { value: source };
        return ability;
    }

    const marked = custom(huge._id, '  <Zircallium> & "Notes"  ');
    const plain = custom("PlainAbility0001", "Zircallium / Notes");
    const blank = custom("BlankAbility0001", "  \t ");
    const absent = custom("UnsetAbility0001");
    delete absent.system.source;
    const obsolete = custom("ObsoleteAbil0001", plain.system.source.value);
    obsolete.system.keywords = ["Obsolete"];
    const systemPack = "ptu.abilities";
    const customPack = "world.custom-abilities";
    const packs = [
        { pack: { collection: systemPack }, index: [huge, pure, obsolete] },
        { pack: { collection: customPack }, index: [marked, plain, blank, absent] },
    ];
    const input = structuredClone(packs);

    const miniSearch = {};
    runInNewContext(read("../static/js/minisearch.index.min.js"), miniSearch);
    const template = "systems/ptu/static/templates/apps/compendium-browser/partials/abilities.hbs";
    const render = Handlebars.compile(read(`../${template.slice("systems/ptu/".length)}`));
    installGlobals(t, {
        MiniSearch: miniSearch.MiniSearch,
        DOMParser: class {
            parseFromString(html, type) {
                assert.equal(type, "text/html");
                return { body: { firstElementChild: { outerHTML: html } } };
            }
        },
        game: { i18n: { lang: "en" } },
        foundry: {
            utils: {
                duplicate: structuredClone,
                deepClone: structuredClone,
                getProperty: (data, path) => path.split(".").reduce((value, key) => value?.[key], data),
            },
            applications: { handlebars: {
                renderTemplate(path, data) {
                    assert.equal(path, template);
                    return render(data);
                },
            } },
        },
    });

    const tab = new CompendiumBrowserAbilitiesTab({
        loadedPacks(tabName) {
            assert.equal(tabName, "abilities");
            return [systemPack, customPack];
        },
        packLoader: {
            async *loadPacks(type, collections) {
                assert.equal(type, "Item");
                assert.deepEqual(collections, [systemPack, customPack]);
                yield* packs;
            },
        },
    });
    await tab.init();

    const coreRows = [huge, pure].map(ability => [uuid(systemPack, ability), ability]);
    const customRows = [marked, plain, blank, absent].map(ability => [uuid(customPack, ability), ability]);
    const sharedFacet = customRows.slice(0, 2);

    for (const [label, query, sourceFilter, expected] of [
        ["browse", "", [], [...coreRows, ...customRows]],
        ["name search", "Huge Power", [], [coreRows[0], ...customRows]],
        ["shared source facet", "", ["zircallium-notes"], sharedFacet],
        ["shared source facet and name search", "Huge Power", ["zircallium-notes"], sharedFacet],
        ["existing PTR Compendiums facet", "", ["ptr-compendiums"], coreRows],
        ["citation-only search", "Zircallium", [], []],
    ]) {
        await t.test(label, async () => {
            tab.filterData.search.text = query;
            tab.filterData.checkboxes.source.selected = sourceFilter;
            const elements = await tab.renderResult(0);
            assert.equal(elements.length, expected.length);
            const rows = new Map(elements.map(({ outerHTML }) => [
                outerHTML.match(/data-entry-uuid="([^"]+)"/)?.[1], outerHTML,
            ]));
            assert.deepEqual([...rows.keys()].sort(), expected.map(([id]) => id).sort());
            for (const [id, ability] of expected) {
                const html = rows.get(id);
                const name = Handlebars.escapeExpression(ability.name);
                assert.ok(html.includes(`<a class="item-link">${name}</a>`), id);
                const source = ability.system.source?.value ?? "";
                const displayed = html.match(/<small class="ability-source"[^>]*>[^<]*<\/small>/g) ?? [];
                if (source.trim()) {
                    const safe = Handlebars.escapeExpression(source);
                    assert.deepEqual(displayed, [`<small class="ability-source" title="${safe}">${safe}</small>`], id);
                    assert.ok(!html.includes("<Zircallium>"));
                } else {
                    assert.ok(!html.includes('class="ability-source"'), id);
                }
            }
        });
    }
    assert.deepEqual(packs, input);
});
