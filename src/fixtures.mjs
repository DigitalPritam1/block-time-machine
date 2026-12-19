import { createHash } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';

export const EXPECTATIONS = [ 'valid', 'migrated', 'invalid', 'missing-registration', 'unsupported' ];

const MAX_FIXTURE_BYTES = 5 * 1024 * 1024;

// Files that sit next to fixtures in Gutenberg-style fixture folders but are
// generated outputs, not historical input content.
const IGNORED_SUFFIXES = [ '.serialized.html', '.proposed.html' ];

export class FixtureError extends Error {
	constructor( message, file ) {
		super( message );
		this.name = 'FixtureError';
		this.file = file;
	}
}

function isFixtureFile( name ) {
	return name.endsWith( '.html' ) && ! IGNORED_SUFFIXES.some( ( s ) => name.endsWith( s ) );
}

async function collect( target, out ) {
	let info;
	try {
		info = await stat( target );
	} catch {
		throw new FixtureError( `Fixture path not found: ${ target }`, target );
	}
	if ( info.isFile() ) {
		if ( ! target.endsWith( '.html' ) ) {
			throw new FixtureError( `Fixture files must end in .html: ${ target }`, target );
		}
		out.push( target );
		return;
	}
	const entries = await readdir( target, { withFileTypes: true } );
	for ( const entry of entries.sort( ( a, b ) => a.name.localeCompare( b.name ) ) ) {
		if ( entry.name.startsWith( '.' ) || entry.name === 'node_modules' ) {
			continue;
		}
		const full = path.join( target, entry.name );
		if ( entry.isDirectory() ) {
			await collect( full, out );
		} else if ( entry.isFile() && isFixtureFile( entry.name ) ) {
			out.push( full );
		}
	}
}

function validateMeta( meta, file ) {
	if ( meta === null || typeof meta !== 'object' || Array.isArray( meta ) ) {
		throw new FixtureError( 'Fixture metadata must be a JSON object.', file );
	}
	if ( meta.expect !== undefined && ! EXPECTATIONS.includes( meta.expect ) ) {
		throw new FixtureError(
			`Unknown "expect" value "${ meta.expect }". Use one of: ${ EXPECTATIONS.join( ', ' ) }.`,
			file
		);
	}
	for ( const key of [ 'description', 'source', 'notes' ] ) {
		if ( meta[ key ] !== undefined && typeof meta[ key ] !== 'string' ) {
			throw new FixtureError( `Metadata "${ key }" must be a string.`, file );
		}
	}
	return meta;
}

/**
 * Load fixtures from files or directories. Reads only; never writes.
 *
 * A fixture is a `*.html` file holding serialized block content. An optional
 * sidecar `<name>.meta.json` may hold { description, expect, source, notes }.
 *
 * @param {string[]} targets Files or directories.
 * @param {string}   cwd     Base directory for relative ids.
 * @return {Promise<object[]>} Fixtures.
 */
export async function loadFixtures( targets, cwd = process.cwd() ) {
	const files = [];
	for ( const target of targets ) {
		await collect( path.resolve( cwd, target ), files );
	}
	const unique = [ ...new Set( files ) ];
	if ( unique.length === 0 ) {
		throw new FixtureError( `No .html fixtures found in: ${ targets.join( ', ' ) }` );
	}

	const fixtures = [];
	for ( const file of unique ) {
		const buffer = await readFile( file );
		if ( buffer.length > MAX_FIXTURE_BYTES ) {
			throw new FixtureError( `Fixture is larger than 5 MiB: ${ file }`, file );
		}
		const content = buffer.toString( 'utf8' );
		const metaFile = file.replace( /\.html$/, '.meta.json' );
		let meta = {};
		try {
			const rawMeta = await readFile( metaFile, 'utf8' );
			try {
				meta = validateMeta( JSON.parse( rawMeta ), metaFile );
			} catch ( error ) {
				if ( error instanceof FixtureError ) {
					throw error;
				}
				throw new FixtureError( `Invalid JSON in ${ metaFile }: ${ error.message }`, metaFile );
			}
		} catch ( error ) {
			if ( error instanceof FixtureError ) {
				throw error;
			}
			if ( error.code !== 'ENOENT' ) {
				throw error;
			}
		}
		fixtures.push( {
			id: path.relative( cwd, file ).split( path.sep ).join( '/' ),
			file,
			sha256: createHash( 'sha256' ).update( buffer ).digest( 'hex' ),
			bytes: buffer.length,
			content,
			meta,
		} );
	}
	return fixtures;
}
