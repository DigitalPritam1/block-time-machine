import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { runLab } from '../src/index.mjs';
import { escapeHtml, renderHtmlReport } from '../src/report/html.mjs';
import { BIN, FIXTURES, REGISTRATIONS, ROOT, findFixture, hashTree, tempCopy } from './helpers.mjs';

const run = promisify( execFile );

async function cli( args, options = {} ) {
	try {
		const { stdout, stderr } = await run( process.execPath, [ BIN, ...args ], { cwd: ROOT, ...options } );
		return { code: 0, stdout, stderr };
	} catch ( error ) {
		return { code: error.code, stdout: error.stdout, stderr: error.stderr };
	}
}

test( 'structure-only mode reports structure and registrations without guessing validity', async () => {
	const result = await runLab( { fixtures: [ FIXTURES ], registrations: [ REGISTRATIONS ], engine: 'structure', cwd: ROOT } );
	assert.equal( result.environment.mode, 'structure-only' );
	assert.equal( result.summary.exitCode, 3 );
	assert.equal( result.environment.notices[ 0 ].code, 'engine-unavailable' );

	const missing = findFixture( result, 'missing-registration.html' );
	assert.deepEqual( missing.blocks.map( ( b ) => [ b.name, b.status ] ), [
		[ 'acme/legacy-gallery', 'missing-registration' ],
		[ 'btm-example/notice', 'not-validated' ],
	] );
	const classic = findFixture( result, 'classic-freeform.html' );
	assert.equal( classic.blocks[ 0 ].status, 'unsupported' );
	assert.equal( classic.blocks[ 0 ].reason, 'freeform' );
	const nested = findFixture( result, 'panel-nested-invalid.html' );
	assert.deepEqual( nested.blocks[ 0 ].children.map( ( c ) => c.path ), [ '0.0', '0.1' ] );
	const malformed = findFixture( result, 'notice-malformed-attributes.html' );
	assert.equal( malformed.structure[ 0 ].code, 'invalid-attributes-json' );
	// Nothing claims success it could not verify.
	for ( const fixture of result.fixtures ) {
		assert.equal( fixture.passed, false, fixture.id );
	}
} );

test( 'CLI: --allow-structure-only exits by policy; JSON on stdout parses', async () => {
	const dir = await tempCopy( [ 'missing-registration.html' ] );
	const { code, stdout } = await cli( [ 'check', dir, '-r', REGISTRATIONS, '--engine', 'structure', '--allow-structure-only', '--json', '-' ] );
	assert.equal( code, 1 );
	const json = JSON.parse( stdout );
	assert.equal( json.schemaVersion, 1 );
	assert.equal( json.summary.exitCode, 1 );
	assert.equal( json.fixtures[ 0 ].outcome, 'missing-registration' );
	assert.ok( ! ( 'content' in json.fixtures[ 0 ] ), 'raw content is not in JSON' );
	assert.ok( ! ( 'file' in json.fixtures[ 0 ] ), 'absolute paths are not in JSON' );
} );

test( 'CLI: exits 3 when the engine is unavailable and 2 on usage errors', async () => {
	assert.equal( ( await cli( [ 'check', FIXTURES, '-r', REGISTRATIONS, '--engine', 'structure', '-q' ] ) ).code, 3 );
	assert.equal( ( await cli( [] ) ).code, 2 );
	assert.equal( ( await cli( [ 'check' ] ) ).code, 2 );
	assert.equal( ( await cli( [ 'check', FIXTURES, '--fail-on', 'nope' ] ) ).code, 2 );
	assert.equal( ( await cli( [ 'check', '/does/not/exist' ] ) ).code, 2 );
	assert.equal( ( await cli( [ 'check', FIXTURES, '-r', 'missing.mjs' ] ) ).code, 2 );
	const help = await cli( [ '--help' ] );
	assert.equal( help.code, 0 );
	assert.match( help.stdout, /Exit codes:/ );
} );

test( 'CLI: never modifies fixtures and refuses to overwrite one with a report', async () => {
	const dir = await tempCopy( [ 'notice-v1-oldest.html', 'notice-v1-oldest.meta.json', 'classic-freeform.html' ] );
	const before = await hashTree( dir );
	const out = await mkdtemp( path.join( tmpdir(), 'btm-out-' ) );
	await cli( [ 'check', dir, '-r', REGISTRATIONS, '--html', path.join( out, 'r.html' ), '--json', path.join( out, 'r.json' ) ] );
	assert.deepEqual( await hashTree( dir ), before );
	const clobber = await cli( [ 'check', dir, '-r', REGISTRATIONS, '--html', path.join( dir, 'classic-freeform.html' ) ] );
	assert.equal( clobber.code, 2 );
	assert.match( clobber.stderr, /Refusing to overwrite a fixture/ );
	assert.deepEqual( await hashTree( dir ), before );
} );

test( 'CLI: registration modules without a register function are a usage error', async () => {
	const dir = await mkdtemp( path.join( tmpdir(), 'btm-reg-' ) );
	const bad = path.join( dir, 'bad.mjs' );
	await writeFile( bad, 'export const nothing = 1;\n' );
	const { code, stderr } = await cli( [ 'check', FIXTURES, '-r', bad, '--engine', 'structure' ] );
	assert.equal( code, 2 );
	assert.match( stderr, /must export a default function/ );
} );

test( 'HTML report is self-contained, escapes fixture content and has accessibility landmarks', async () => {
	const dir = await mkdtemp( path.join( tmpdir(), 'btm-xss-' ) );
	await writeFile(
		path.join( dir, 'evil.html' ),
		'<script>alert(1)</script><!-- wp:x/y {"a":"<img src=x onerror=alert(2)>"} --><p>"quoted"</p><!-- /wp:x/y -->'
	);
	await writeFile( path.join( dir, 'evil.meta.json' ), '{"description":"<b onclick=1>desc</b>"}' );
	const result = await runLab( { fixtures: [ dir ], registrations: [], engine: 'structure', cwd: dir } );
	const html = renderHtmlReport( result );

	assert.ok( ! html.includes( '<script>alert(1)' ), 'fixture script is escaped' );
	assert.ok( ! html.includes( '<img src=x' ), 'attribute payload is escaped' );
	assert.ok( ! html.includes( '<b onclick' ), 'metadata is escaped' );
	assert.ok( html.includes( escapeHtml( '<script>alert(1)</script>' ) ) );

	assert.match( html, /<html lang="en">/ );
	assert.match( html, /class="skip" href="#fixtures"/ );
	assert.match( html, /<main id="main"/ );
	assert.match( html, /aria-live="polite"/ );
	assert.match( html, /prefers-reduced-motion/ );
	assert.match( html, /<section id="fixtures" aria-labelledby="fix-h"/ );
	assert.match( html, /<h1>Block Time Machine report<\/h1>/ );
	// Offline: nothing is loaded from the network.
	assert.ok( ! /<(script|link|img|iframe)[^>]+(src|href)="https?:/i.test( html ), 'no remote resources' );
	assert.ok( ! /@import|url\(\s*['"]?https?:/i.test( html ), 'no remote CSS' );
	// Status is never conveyed by color alone.
	assert.match( html, /Missing registration/ );
} );

test( 'demo report and JSON in docs/demo are present', async () => {
	const html = await readFile( path.join( ROOT, 'docs/demo/report.html' ), 'utf8' );
	assert.match( html, /Block Time Machine report/ );
	const json = JSON.parse( await readFile( path.join( ROOT, 'docs/demo/report.json' ), 'utf8' ) );
	assert.equal( json.tool, 'block-time-machine' );
	assert.ok( ! JSON.stringify( json ).includes( ROOT ), 'demo JSON contains no absolute local paths' );
} );
