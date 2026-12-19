/**
 * Integration tests against the real @wordpress/blocks engine.
 * They are skipped (with the reason printed) when the engine packages are
 * not installed; nothing is faked.
 */
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { before, describe, test } from 'node:test';
import { parse as portedParse } from '../src/grammar.mjs';
import { runLab } from '../src/index.mjs';
import { FIXTURES, REGISTRATIONS, ROOT, engineSkip, engineStatus, findFixture, hashTree } from './helpers.mjs';

const skip = await engineSkip();

describe( 'real Gutenberg engine', { skip }, () => {
	let result;
	let hashesBefore;

	before( async () => {
		hashesBefore = await hashTree( FIXTURES );
		result = await runLab( { fixtures: [ FIXTURES ], registrations: [ REGISTRATIONS ], cwd: ROOT } );
	} );

	test( 'runs in full mode, registers example blocks without errors, and exits 0', () => {
		assert.equal( result.environment.mode, 'full' );
		assert.deepEqual(
			result.registrations.diagnostics.filter( ( d ) => d.level === 'error' ),
			[]
		);
		assert.deepEqual(
			result.registrations.blocks.map( ( b ) => b.name ).sort(),
			[ 'btm-example/latest-posts', 'btm-example/notice', 'btm-example/panel' ]
		);
		const failures = result.fixtures.filter( ( f ) => ! f.passed ).map( ( f ) => `${ f.id }: ${ f.verdict }` );
		assert.deepEqual( failures, [] );
		assert.equal( result.summary.exitCode, 0 );
	} );

	test( 'current markup is valid and re-saves unchanged', () => {
		const fixture = findFixture( result, 'notice-v3-current.html' );
		assert.equal( fixture.blocks[ 0 ].status, 'valid' );
		assert.equal( fixture.proposed.changed, false );
	} );

	test( 'old markup is migrated by the expected deprecation, newest first', () => {
		const v2 = findFixture( result, 'notice-v2-type-div.html' ).blocks[ 0 ];
		assert.equal( v2.status, 'migrated' );
		assert.equal( v2.deprecation.index, 0 );
		assert.equal( v2.deprecation.confirmed, true );
		assert.deepEqual( v2.attributes, { type: 'success', content: 'Your settings were saved.' } );

		const v1 = findFixture( result, 'notice-v1-oldest.html' );
		assert.equal( v1.blocks[ 0 ].status, 'migrated' );
		assert.equal( v1.blocks[ 0 ].deprecation.index, 1 );
		assert.equal( v1.blocks[ 0 ].attributes.content, 'Welcome to the <strong>old</strong> notice.' );
		// The re-save preview shows the current markup, without touching the file.
		assert.equal( v1.proposed.changed, true );
		assert.match( v1.proposed.content, /<aside class="notice notice--info" role="note"><p class="notice__text">Welcome to the <strong>old<\/strong> notice\.<\/p><\/aside>/ );
	} );

	test( 'hand-edited markup is invalid with a usable diff and no re-save preview', () => {
		const fixture = findFixture( result, 'notice-hand-edited.html' );
		const [ block ] = fixture.blocks;
		assert.equal( block.status, 'invalid' );
		assert.ok( block.issues.length > 0 );
		assert.ok( block.diff, 'diff present' );
		assert.ok( block.diff.rows.some( ( r ) => r.op === '+' && r.text.includes( 'style="border:2px solid red"' ) ) );
		assert.equal( fixture.proposed, null );
	} );

	test( 'invalid JSON attributes are flagged structurally and fail validation', () => {
		const fixture = findFixture( result, 'notice-malformed-attributes.html' );
		assert.equal( fixture.structure[ 0 ].code, 'invalid-attributes-json' );
		assert.equal( fixture.blocks[ 0 ].status, 'invalid' );
	} );

	test( 'nested blocks are reported per path', () => {
		const mixed = findFixture( result, 'panel-nested-mixed.html' );
		const panel = mixed.blocks[ 0 ];
		assert.equal( panel.status, 'valid' );
		assert.deepEqual( panel.children.map( ( c ) => [ c.path, c.status ] ), [
			[ '0.0', 'valid' ],
			[ '0.1', 'migrated' ],
		] );
		assert.equal( mixed.outcome, 'migrated' );

		const broken = findFixture( result, 'panel-nested-invalid.html' );
		assert.deepEqual( broken.blocks[ 0 ].children.map( ( c ) => [ c.path, c.status ] ), [
			[ '0.0', 'valid' ],
			[ '0.1', 'invalid' ],
		] );
		assert.equal( broken.outcome, 'invalid' );
	} );

	test( 'missing registrations, dynamic blocks and classic content are marked, not guessed', () => {
		const missing = findFixture( result, 'missing-registration.html' );
		assert.deepEqual( missing.blocks.map( ( b ) => [ b.name, b.status ] ), [
			[ 'acme/legacy-gallery', 'missing-registration' ],
			[ 'btm-example/notice', 'valid' ],
		] );
		assert.equal( missing.proposed, null );

		const dynamic = findFixture( result, 'dynamic-latest-posts.html' ).blocks[ 0 ];
		assert.equal( dynamic.status, 'unsupported' );
		assert.equal( dynamic.reason, 'dynamic' );

		const classic = findFixture( result, 'classic-freeform.html' );
		assert.deepEqual( classic.blocks.map( ( b ) => [ b.status, b.reason ] ), [
			[ 'unsupported', 'freeform' ],
			[ 'valid', null ],
		] );
	} );

	test( 'fixture files are byte-for-byte unchanged after a full run', async () => {
		assert.deepEqual( await hashTree( FIXTURES ), hashesBefore );
	} );

	test( 'default policy (no expectations) fails on invalid and passes on migrated', async () => {
		const { mkdtemp, cp } = await import( 'node:fs/promises' );
		const { tmpdir } = await import( 'node:os' );
		const dir = await mkdtemp( path.join( tmpdir(), 'btm-policy-' ) );
		await cp( path.join( FIXTURES, 'notice-v1-oldest.html' ), path.join( dir, 'old.html' ) );
		await cp( path.join( FIXTURES, 'notice-hand-edited.html' ), path.join( dir, 'edited.html' ) );
		const run = await runLab( { fixtures: [ dir ], registrations: [ REGISTRATIONS ], cwd: dir } );
		assert.equal( findFixture( run, 'old.html' ).passed, true );
		assert.equal( findFixture( run, 'edited.html' ).passed, false );
		assert.equal( run.summary.exitCode, 1 );
	} );

	test( 'ported grammar parser matches the official default parser on every fixture', async () => {
		const { parser } = await engineStatus();
		for ( const name of await readdir( FIXTURES ) ) {
			if ( ! name.endsWith( '.html' ) ) {
				continue;
			}
			const content = await readFile( path.join( FIXTURES, name ), 'utf8' );
			assert.deepEqual( portedParse( content ), parser.parse( content ), name );
		}
		for ( const content of [
			'<!-- wp:a/b --><p>open',
			'x<!-- /wp:a/b -->y',
			'<!-- wp:a/b {"x":} /-->',
			'<!-- wp:a/o --><!-- wp:a/i --><!-- /wp:a/o -->',
		] ) {
			assert.deepEqual( portedParse( content ), parser.parse( content ), content );
		}
	} );
} );
