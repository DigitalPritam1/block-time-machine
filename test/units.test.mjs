import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { diffLines, markupDiff, splitMarkup } from '../src/diff.mjs';
import { FixtureError, loadFixtures } from '../src/fixtures.mjs';
import { fixtureOutcome, judgeFixture } from '../src/policy.mjs';
import { FIXTURES } from './helpers.mjs';

test( 'loads example fixtures with metadata, hashes and relative ids', async () => {
	const fixtures = await loadFixtures( [ FIXTURES ], path.dirname( FIXTURES ) );
	assert.equal( fixtures.length, 10 );
	const v1 = fixtures.find( ( f ) => f.id === 'fixtures/notice-v1-oldest.html' );
	assert.equal( v1.meta.expect, 'migrated' );
	assert.match( v1.sha256, /^[a-f0-9]{64}$/ );
} );

test( 'skips Gutenberg generated *.serialized.html files', async () => {
	const dir = await mkdtemp( path.join( tmpdir(), 'btm-fx-' ) );
	await writeFile( path.join( dir, 'a.html' ), '<!-- wp:a/b /-->' );
	await writeFile( path.join( dir, 'a.serialized.html' ), '<!-- wp:a/b /-->' );
	const fixtures = await loadFixtures( [ dir ], dir );
	assert.deepEqual( fixtures.map( ( f ) => f.id ), [ 'a.html' ] );
} );

test( 'rejects unknown expectations and empty fixture folders', async () => {
	const dir = await mkdtemp( path.join( tmpdir(), 'btm-fx-' ) );
	await assert.rejects( loadFixtures( [ dir ], dir ), FixtureError );
	await writeFile( path.join( dir, 'a.html' ), '' );
	await writeFile( path.join( dir, 'a.meta.json' ), '{"expect":"fine"}' );
	await assert.rejects( loadFixtures( [ dir ], dir ), /Unknown "expect" value/ );
} );

test( 'diff puts each tag on its own line and marks changes', () => {
	assert.deepEqual( splitMarkup( '<a><b>x</b></a>' ), [ '<a>', '<b>x</b>', '</a>' ] );
	const rows = markupDiff( '<p class="a">x</p>', '<p class="b">x</p>' );
	assert.deepEqual( rows, [
		{ op: '-', text: '<p class="a">x</p>' },
		{ op: '+', text: '<p class="b">x</p>' },
	] );
	assert.deepEqual( diffLines( [ 'a', 'b' ], [ 'a', 'b' ] ).map( ( r ) => r.op ), [ ' ', ' ' ] );
} );

test( 'fixture outcome is the worst block status, including nested blocks', () => {
	const nodes = [
		{ status: 'valid', children: [ { status: 'migrated', children: [ { status: 'invalid', children: [] } ] } ] },
	];
	assert.equal( fixtureOutcome( nodes ), 'invalid' );
	assert.equal( fixtureOutcome( [] ), 'valid' );
} );

test( 'expectations override the fail-on list; not-validated never passes an expectation', () => {
	const failOn = [ 'invalid' ];
	assert.equal( judgeFixture( { outcome: 'invalid', statuses: new Set( [ 'invalid' ] ), expect: 'invalid', failOn } ).passed, true );
	assert.equal( judgeFixture( { outcome: 'valid', statuses: new Set( [ 'valid' ] ), expect: 'migrated', failOn } ).passed, false );
	assert.equal(
		judgeFixture( { outcome: 'missing-registration', statuses: new Set( [ 'missing-registration', 'not-validated' ] ), expect: 'missing-registration', failOn } ).passed,
		false
	);
	assert.equal( judgeFixture( { outcome: 'migrated', statuses: new Set( [ 'migrated' ] ), failOn } ).passed, true );
	assert.equal( judgeFixture( { outcome: 'migrated', statuses: new Set( [ 'migrated' ] ), failOn: [ 'migrated' ] } ).passed, false );
	assert.equal( judgeFixture( { outcome: 'error', statuses: new Set( [ 'error' ] ), expect: 'error', failOn } ).passed, false );
} );
