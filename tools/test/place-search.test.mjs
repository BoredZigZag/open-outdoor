import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import assert from 'node:assert/strict';

// Exercise the actual iOS queries against the public package schema, including contentless FTS.
const swift = readFileSync(
  new URL('../../packages/native-spikes/ios/OpenOutdoorPlaceSearch.swift', import.meta.url),
  'utf8',
);
const sql = swift.match(/let candidateSQL = """([\s\S]*?)"""/)[1];
const text = swift.match(/let textSource = "([^"]+)"/)[1];
const spatial = swift.match(/let areaSource = """([\s\S]*?)"""/)[1];
const vocabulary = swift.match(/let vocabularySQL = """([\s\S]*?)"""/)[1];

test('state search ranks names and applies combined filters before the candidate limit', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(
      "CREATE TABLE features(ordinal INTEGER PRIMARY KEY,id TEXT UNIQUE,summary TEXT); CREATE VIRTUAL TABLE spatial USING rtree(ordinal,west,east,south,north); CREATE VIRTUAL TABLE search USING fts5(name,unit,category,content='',tokenize='unicode61');",
    );
    function add(i, name, category, x) {
      const summary = {
        properties: { name, category, kind: 'poi', unit: 'Park', sourceId: 'synthetic' },
        bounds: [x, 42, x, 42],
      };
      db.prepare('INSERT INTO features VALUES(?,?,?)').run(i, 'id-' + i, JSON.stringify(summary));
      db.prepare('INSERT INTO spatial VALUES(?,?,?,?,?)').run(i, x, x, 42, 42);
      db.prepare('INSERT INTO search(rowid,name,unit,category) VALUES(?,?,?,?)').run(
        i,
        name,
        'Park',
        category,
      );
    }
    for (let i = 1; i <= 40; i++) add(i, 'Summit ' + i, 'water', -74);
    add(41, 'Summit', 'campsite', -75);
    add(42, 'Summit', 'water', -80);
    add(43, 'Lake', 'campsite', -74.01);
    db.exec(
      'PRAGMA trusted_schema=OFF; CREATE VIRTUAL TABLE temp.words USING fts5vocab(main,search,row); PRAGMA query_only=ON',
    );
    function find(match, categories, west = -77, origin = 'public-catalog') {
      const args = [
        [
          match,
          categories.length
            ? 'category : (' + categories.map((c) => JSON.stringify(c)).join(' OR ') + ')'
            : '',
        ]
          .filter(Boolean)
          .join(' AND '),
        west,
        -72,
        40,
        43,
        JSON.stringify(categories),
        -74,
        42,
        0.74,
        match ? 'summit' : '',
        'NY',
        origin,
      ].map(String);
      const inputs = Object.fromEntries(args.map((v, i) => ['?' + (i + 1), v]));
      const statement = db.prepare(sql.replace('__SOURCE__', match ? text : spatial));
      return statement.all(inputs).map((row) => JSON.parse(Object.values(row)[0]));
    }
    const hits = find('("summit"*)', ['water', 'campsite']);
    assert.equal(find('', []).length, 30);
    assert.equal(hits.length, 30);
    assert.equal(hits[0].id, 'id-41');
    assert.equal(hits[0].state, 'NY');
    assert.equal(hits[0].properties.origin, 'public-catalog');
    assert.equal(find('', [], -77, 'private-catalog')[0].properties.origin, 'private-catalog');
    assert.deepEqual(hits[0].bounds, [-75, 42, -75, 42]);
    assert.deepEqual(
      find('', ['campsite']).map((hit) => hit.id),
      ['id-43', 'id-41'],
    );
    assert.deepEqual(
      find('', ['campsite'], -74.5).map((hit) => hit.id),
      ['id-43'],
    );
    assert.equal(find('("summit"*) AND ("park"*)', []).length, 30);
    assert.deepEqual(
      db
        .prepare(vocabulary)
        .all('5', '7', 'su*', '*it')
        .map((row) => row.term),
      ['summit'],
    );
  } finally {
    db.close();
  }
});
