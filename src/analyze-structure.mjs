import { isMeaningfulRawBlock } from './grammar.mjs';
import { hints } from './hints.mjs';

/**
 * Structure-only analysis used when the Gutenberg engine is not installed.
 * It reports the block tree and missing registrations, and marks every
 * registered block as "not-validated" instead of guessing.
 *
 * @param {object[]} rawBlocks  Raw blocks from the grammar parser.
 * @param {Map}      registered Registered block names.
 * @return {object[]} Block results.
 */
export function analyzeStructure( rawBlocks, registered ) {
	const visit = ( list, parentPath ) =>
		list.filter( isMeaningfulRawBlock ).map( ( raw, index ) => {
			const path = parentPath ? `${ parentPath }.${ index }` : String( index );
			const node = {
				path,
				name: raw.blockName ?? '(classic content)',
				status: 'not-validated',
				reason: null,
				deprecation: null,
				issues: [],
				notes: [],
				hints: [],
				diff: null,
				attributes: raw.attrs ?? {},
				children: [],
			};
			if ( raw.blockName === null ) {
				node.status = 'unsupported';
				node.reason = 'freeform';
				node.hints.push( hints.freeform() );
				return node;
			}
			if ( ! registered.has( raw.blockName ) ) {
				node.status = 'missing-registration';
				node.hints.push( hints.missing( raw.blockName ) );
			}
			node.children = visit( raw.innerBlocks ?? [], path );
			return node;
		} );
	return visit( rawBlocks, '' );
}
