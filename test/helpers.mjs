import { createHash } from 'node:crypto';
import { cp, mkdtemp, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEngine } from '../src/engine/load.mjs';

export const ROOT = path.resolve( path.dirname( fileURLToPath( import.meta.url ) ), '..' );
export const EXAMPLE = path.join( ROOT, 'examples/notice-block' );
export const FIXTURES = path.join( EXAMPLE, 'fixtures' );
export const REGISTRATIONS = path.join( EXAMPLE, 'registrations.mjs' );
export const BIN = path.join( ROOT, 'bin/btm.mjs' );

let engineState;
export async function engineStatus() {
	engineState ??= await loadEngine();
	return engineState;
}

/**
 * Skip reason for engine-backed tests, or false when the engine is present.
 */
export async function engineSkip() {
	const engine = await engineStatus();
	return engine.available
		? false
		: engine.error
		? `Gutenberg engine failed to load: ${ engine.error }`
		: `Gutenberg engine not installed (missing: ${ engine.missing.join( ', ' ) }). Run npm install.`;
}

export async function tempCopy( files ) {
	const dir = await mkdtemp( path.join( tmpdir(), 'btm-test-' ) );
	for ( const file of files ) {
		await cp( path.join( FIXTURES, file ), path.join( dir, file ) );
	}
	return dir;
}

export async function hashTree( dir ) {
	const out = {};
	for ( const entry of await readdir( dir, { withFileTypes: true, recursive: true } ) ) {
		if ( entry.isFile() ) {
			const full = path.join( entry.parentPath ?? entry.path, entry.name );
			out[ path.relative( dir, full ) ] = createHash( 'sha256' ).update( await readFile( full ) ).digest( 'hex' );
		}
	}
	return out;
}

export function findFixture( result, name ) {
	const fixture = result.fixtures.find( ( f ) => f.id.endsWith( name ) );
	if ( ! fixture ) {
		throw new Error( `Fixture ${ name } not in result` );
	}
	return fixture;
}
