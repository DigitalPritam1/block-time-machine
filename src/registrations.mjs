import { access } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { captureConsole, formatArgs } from './engine/console-capture.mjs';

export class RegistrationError extends Error {
	constructor( message, file ) {
		super( message );
		this.name = 'RegistrationError';
		this.file = file;
	}
}

// Names the lab registers itself so that Gutenberg's parser keeps unknown and
// classic content in the tree (instead of dropping it) and we can report it.
export const UNREGISTERED_HANDLER = 'btm/unregistered';
export const FREEFORM_HANDLER = 'btm/freeform';

function registerHandlers( engine ) {
	const { blocks, element } = engine;
	const { createElement, RawHTML } = element;
	const common = {
		apiVersion: 3,
		category: 'text',
		supports: { className: false, customClassName: false, html: false, inserter: false },
	};
	if ( ! blocks.getBlockType( UNREGISTERED_HANDLER ) ) {
		blocks.registerBlockType( UNREGISTERED_HANDLER, {
			...common,
			title: 'Block Time Machine: unregistered block',
			attributes: {
				originalName: { type: 'string' },
				originalContent: { type: 'string' },
				originalUndelimitedContent: { type: 'string' },
			},
			save: ( { attributes } ) => createElement( RawHTML, null, attributes.originalContent ),
		} );
	}
	if ( ! blocks.getBlockType( FREEFORM_HANDLER ) ) {
		blocks.registerBlockType( FREEFORM_HANDLER, {
			...common,
			title: 'Block Time Machine: classic content',
			attributes: { content: { type: 'string', source: 'raw' } },
			save: ( { attributes } ) => createElement( RawHTML, null, attributes.content ),
		} );
	}
	blocks.setUnregisteredTypeHandlerName( UNREGISTERED_HANDLER );
	blocks.setFreeformContentHandlerName( FREEFORM_HANDLER );
}

function structureContext( registered, diagnostics ) {
	const noop = () => null;
	return {
		mode: 'structure-only',
		registerBlockType( name, settings ) {
			if ( typeof name === 'object' && name?.name ) {
				name = name.name;
			}
			if ( typeof name !== 'string' || ! /^[a-z][a-z0-9-]*\/[a-z][a-z0-9-]*$/.test( name ) ) {
				diagnostics.push( { level: 'error', block: String( name ), message: 'Block names must be "namespace/name" in lowercase.' } );
				return undefined;
			}
			registered.set( name, {
				name,
				deprecations: Array.isArray( settings?.deprecated ) ? settings.deprecated.length : 0,
			} );
			return { name };
		},
		createElement: noop,
		RawHTML: noop,
		innerBlocksContent: noop,
		blocks: null,
		element: null,
	};
}

function engineContext( engine, registered, diagnostics ) {
	const { blocks, element } = engine;
	return {
		mode: 'full',
		registerBlockType( name, settings ) {
			const label = typeof name === 'string' ? name : name?.name;
			const { value, records } = captureConsole( () => {
				// Re-running in one process (tests, watch mode) replaces the
				// previous registration instead of failing as a duplicate.
				if ( label && blocks.getBlockType( label ) ) {
					blocks.unregisterBlockType( label );
				}
				return blocks.registerBlockType( name, settings );
			} );
			for ( const record of records ) {
				diagnostics.push( {
					level: record.level === 'error' ? 'error' : 'warning',
					block: label,
					message: formatArgs( record.args ),
				} );
			}
			if ( ! value ) {
				diagnostics.push( {
					level: 'error',
					block: label,
					message:
						'registerBlockType() rejected this block (it returned undefined). Check the name, title and save function. Gutenberg only prints the exact reason when SCRIPT_DEBUG is true.',
				} );
				return undefined;
			}
			registered.set( value.name, {
				name: value.name,
				deprecations: Array.isArray( value.deprecated ) ? value.deprecated.length : 0,
			} );
			return value;
		},
		createElement: element.createElement,
		RawHTML: element.RawHTML,
		/**
		 * Inner blocks placeholder for use inside save(); the equivalent of
		 * `<InnerBlocks.Content />` without loading @wordpress/block-editor.
		 */
		innerBlocksContent: () => blocks.__unstableGetInnerBlocksProps().children,
		blocks,
		element,
	};
}

/**
 * Load user-provided block registration modules.
 *
 * A registration module is an ES module whose default export (or `register`
 * export) is called with a context: { registerBlockType, createElement,
 * RawHTML, innerBlocksContent, blocks, element, mode }.
 *
 * Registration modules are code: only load files you trust.
 *
 * @param {string[]}    files  Module paths.
 * @param {object|null} engine Loaded engine, or null for structure-only.
 * @param {string}      cwd    Base directory.
 * @return {Promise<{ registered: Map, diagnostics: object[], files: string[] }>} Result.
 */
export async function loadRegistrations( files, engine, cwd = process.cwd() ) {
	const registered = new Map();
	const diagnostics = [];
	if ( engine ) {
		registerHandlers( engine );
	}
	const context = engine
		? engineContext( engine, registered, diagnostics )
		: structureContext( registered, diagnostics );

	const resolved = [];
	for ( const file of files ) {
		const full = path.resolve( cwd, file );
		try {
			await access( full );
		} catch {
			throw new RegistrationError( `Registration file not found: ${ file }`, file );
		}
		let mod;
		try {
			mod = await import( pathToFileURL( full ).href );
		} catch ( error ) {
			throw new RegistrationError( `Could not import ${ file }: ${ error.message }`, file );
		}
		const register = typeof mod.default === 'function' ? mod.default : mod.register;
		if ( typeof register !== 'function' ) {
			throw new RegistrationError(
				`${ file } must export a default function (or a named "register" function) that receives the registration context.`,
				file
			);
		}
		try {
			const { records } = await captureConsole( async () => register( context ) );
			for ( const record of records ) {
				diagnostics.push( { level: 'warning', block: null, message: formatArgs( record.args ) } );
			}
		} catch ( error ) {
			throw new RegistrationError( `Registration function in ${ file } threw: ${ error.message }`, file );
		}
		resolved.push( full );
	}
	return { registered, diagnostics, files: resolved };
}
