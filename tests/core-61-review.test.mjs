import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import test from 'node:test';

const json = async path => JSON.parse(await readFile(path, 'utf8'));
const sha = doc => createHash('sha256').update(JSON.stringify(doc)).digest('hex');
const {rows} = await json('docs/data/core-61-review.json');
const group = family => rows.filter(row => row.family === family);
const item = identity => {
    const [pack, id] = identity.split('.');
    return json(`packs/${pack}/_source/${id}.json`);
};

test('Core review looks up all 61 by identity and checks frozen queue membership', async () => {
    const {batches} = await json('docs/data/record-source-review-batches.json');
    const members = new Map(batches.flatMap(batch => batch.members));
    assert.equal(rows.length, 61);
    assert.equal(new Set(rows.map(row => row.identity)).size, 61);
    assert.equal(rows.filter(row => row.baseDigest !== row.candidateDigest).length, 23);
    for (const row of rows) {
        const doc = await item(row.identity);
        assert.equal(doc._id, row.identity.split('.')[1]);
        assert.equal(members.get(row.identity), row.baseDigest, row.identity);
        assert.equal(sha(doc), row.baseDigest, row.identity);
        assert.match(row.candidateDigest, /^[a-f0-9]{64}$/);
        assert.ok(row.corePages.length > 0);
    }
});

test('59 Move roles, accuracy changes and persistent Hidden Power types', async () => {
    const moves = rows.filter(row => row.identity.startsWith('moves.'));
    assert.equal(moves.length, 59);
    assert.deepEqual(['Maneuver','Hidden Power','Capability','Struggle'].map(k => group(k).length), [11,18,28,2]);
    const types = 'Bug Dark Dragon Electric Fairy Fighting Fire Flying Ghost Grass Ground Ice Normal Poison Psychic Rock Steel Water'.split(' ');
    assert.deepEqual(group('Hidden Power').sort((a,b) => a.expected.d20-b.expected.d20).map(row => [row.expected.d20,row.expected.type]),
        types.map((type, index) => [index+1, type]));
    let corrected = 0;
    for (const row of moves) {
        const {system} = await item(row.identity);
        const e = row.expected;
        assert.equal(String(system.damageBase), String(e.damageBase ?? ''));
        for (const key of ['category','type','range']) assert.equal(system[key], e[key]);
        if (row.family === 'Hidden Power') {
            assert.equal(row.parent, 'moves.QyDgi8hL1jQLLhld');
            assert.deepEqual([e.ac,e.damageBase,e.category,e.range,system.frequency], [2,6,'Special','Burst 1','EOT']);
        } else if (row.family === 'Maneuver') {
            assert.equal(e.damageBase, null);
        } else {
            assert.equal(row.role, 'temporary Struggle');
            assert.ok([4,5].includes(e.damageBase));
            assert.equal(e.ac, e.damageBase === 5 ? 3 : 4);
        }
        if (String(system.ac) !== String(e.ac ?? '--')) {
            assert.equal(row.family, 'Capability');
            assert.equal(row.finding, `AC ${system.ac} → ${e.ac}`);
            assert.notEqual(row.baseDigest, row.candidateDigest);
            corrected++;
        }
    }
    assert.equal(corrected, 12);
    assert.equal(group('Maneuver').filter(row => row.expected.ac == null).length, 5);
});

test('Dilettante choices and the separate Expand Horizons marker retain distinct identities', async () => {
    const [rank] = group('Feature');
    const [marker] = group('Pokémon Edge helper');
    assert.equal(rank.identity, 'feats.ttUnwGNh6FkJcUok');
    const {system} = await item(rank.identity);
    assert.deepEqual(system.rules.slice(0,2).map(r => r.choices.length), [14,22]);
    const selections = new Set(system.rules[0].choices.map(c => c.value.split('.').at(-1)));
    for (const id of ['TQ6scoBM3iZKMuZT','MolTHMn3UrNiIZ3h','FLSt79Zix8j69T07','WfLcIrUmRwblAaYr']) {
        assert.equal(selections.has(id), false);
        assert.equal((await item('feats.'+id)).type, 'feat');
    }
    assert.equal(marker.identity, 'poke-edges.F6F8l717rLFJtLkO');
    assert.equal(marker.parent, 'feats.GGa7OT8dHc4RLIEj');
    assert.equal((await item(marker.parent)).type, 'feat');
    assert.ok(!rows.some(r => r.identity === marker.parent));
    const edge = await item(marker.identity);
    assert.equal(edge.type, 'pokeedge');
    assert.equal(edge.system.rules[0].path, 'system.modifiers.tp');
    assert.equal(edge.system.rules[0].value, 3);
});
