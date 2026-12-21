import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire( import.meta.url );

/**
 * Runtime packages needed for real Gutenberg validation. Kept in one place so
 * the CLI, docs and tests report exactly the same list.
 */
export const ENGINE_PACKAGES = [
	{ name: '@wordpress/blocks', why: 'parse(), validateBlock(), deprecations, serialize()' },
	{ name: '@wordpress/block-serialization-default-parser', why: 'official raw block grammar parser' },
	{ name: '@wordpress/element', why: 'createElement / RawHTML for block save() functions' },
	{ name: 'react', why: 'peer dependency of @wordpress/element' },
	{ name: 'react-dom', why: 'peer dependency of @wordpress/element' },
	{ name: 'jsdom', why: 'DOM for attribute sourcing (hpq) and entity decoding in Node' },
];

// DOM globals that @wordpress/blocks and its dependencies read in a browser.
const DOM_GLOBALS = [
	'window',
	'document',
	'Node',
	'Element',
	'HTMLElement',
	'DocumentFragment',
	'DOMParser',
	'MutationObserver',
	'getComputedStyle',
	'requestAnimationFrame',
	'cancelAnimationFrame',
];

async function packageVersion( name ) {
	try {
		const pkgPath = require.resolve( `${ name }/package.json` );
		return JSON.parse( await readFile( pkgPath, 'utf8' ) ).version;
	} catch {
		return 'unknown';
	}
}

function isNotFound( error, name ) {
	return (
		( error?.code === 'ERR_MODULE_NOT_FOUND' || error?.code === 'MODULE_NOT_FOUND' ) &&
		String( error.message ).includes( name )
	);
}

let cached = null;

/**
 * Load the real Gutenberg engine in a jsdom environment.
 *
 * Never throws for missing packages: returns { available: false, missing }
 * so callers can fall back to structure-only analysis and say so.
 *
 * @return {Promise<object>} Engine handle.
 */
export async function loadEngine() {
	if ( cached ) {
		return cached;
	}
	const missing = [];
	const modules = {};
	const importers = {
		jsdom: () => import( 'jsdom' ),
		react: () => import( 'react' ),
		'react-dom': () => import( 'react-dom' ),
	};
	for ( const [ name, load ] of Object.entries( importers ) ) {
		try {
			modules[ name ] = await load();
		} catch ( error ) {
			if ( isNotFound( error, name ) ) {
				missing.push( name );
			} else {
				return ( cached = { available: false, missing, error: `${ name }: ${ error.message }` } );
			}
		}
	}

	if ( modules.jsdom ) {
		const { JSDOM } = modules.jsdom;
		const dom = new JSDOM( '<!doctype html><html><body></body></html>', {
			url: 'http://localhost/',
			pretendToBeVisual: true,
		} );
		for ( const key of DOM_GLOBALS ) {
			if ( globalThis[ key ] === undefined && dom.window[ key ] !== undefined ) {
				globalThis[ key ] =
					typeof dom.window[ key ] === 'function' && /^[a-z]/.test( key )
						? dom.window[ key ].bind( dom.window )
						: dom.window[ key ];
			}
		}
		if ( globalThis.window === undefined ) {
			globalThis.window = dom.window;
		}
	}

	// Loaded through the CommonJS builds: the ESM build of @wordpress/blocks
	// 17.4.1 imports a .json file without `with { type: 'json' }`, which Node
	// rejects. Using require() for all three also guarantees blocks and the
	// registration file share one @wordpress/element instance (RawHTML is
	// compared by identity during serialization).
	const wpImporters = {
		'@wordpress/element': () => require( '@wordpress/element' ),
		'@wordpress/blocks': () => require( '@wordpress/blocks' ),
		'@wordpress/block-serialization-default-parser': () =>
			require( '@wordpress/block-serialization-default-parser' ),
	};
	if ( missing.length === 0 ) {
		for ( const [ name, load ] of Object.entries( wpImporters ) ) {
			try {
				modules[ name ] = await load();
			} catch ( error ) {
				if ( isNotFound( error, name ) ) {
					missing.push( name );
				} else {
					return ( cached = { available: false, missing, error: `${ name }: ${ error.message }` } );
				}
			}
		}
	} else {
		for ( const name of Object.keys( wpImporters ) ) {
			try {
				require.resolve( `${ name }/package.json` );
			} catch {
				missing.push( name );
			}
		}
	}

	if ( missing.length ) {
		return ( cached = { available: false, missing } );
	}

	const versions = {};
	for ( const { name } of ENGINE_PACKAGES ) {
		versions[ name ] = await packageVersion( name );
	}

	return ( cached = {
		available: true,
		blocks: modules[ '@wordpress/blocks' ],
		element: modules[ '@wordpress/element' ],
		parser: modules[ '@wordpress/block-serialization-default-parser' ],
		versions,
	} );
}
