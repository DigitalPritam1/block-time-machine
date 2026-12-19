/**
 * Status model, fixture outcomes and CI exit codes.
 */

export const BLOCK_STATUSES = [
	'valid',
	'migrated',
	'unsupported',
	'not-validated',
	'missing-registration',
	'invalid',
	'error',
];

// Higher rank = worse. A fixture's outcome is its worst block status.
const RANK = Object.fromEntries( BLOCK_STATUSES.map( ( status, index ) => [ status, index ] ) );

export const DEFAULT_FAIL_ON = [ 'invalid', 'missing-registration', 'not-validated', 'error' ];

export const EXIT = {
	OK: 0,
	FAILED: 1,
	USAGE: 2,
	ENGINE_UNAVAILABLE: 3,
};

export function collectStatuses( nodes, into = new Set() ) {
	for ( const node of nodes ) {
		into.add( node.status );
		collectStatuses( node.children, into );
	}
	return into;
}

export function countBlocks( nodes, counts = {} ) {
	for ( const node of nodes ) {
		counts[ node.status ] = ( counts[ node.status ] ?? 0 ) + 1;
		countBlocks( node.children, counts );
	}
	return counts;
}

/**
 * @param {object[]} nodes Block results.
 * @return {string} Worst status, or 'valid' for a fixture with no blocks.
 */
export function fixtureOutcome( nodes ) {
	let worst = 'valid';
	for ( const status of collectStatuses( nodes ) ) {
		if ( RANK[ status ] > RANK[ worst ] ) {
			worst = status;
		}
	}
	return worst;
}

/**
 * Decide whether a fixture passes.
 *
 * With an explicit `expect` in the fixture metadata, the outcome must equal
 * it (so known-broken fixtures can be kept as regression guards). Without
 * one, the fixture fails if any block status is in `failOn`.
 *
 * @return {{ passed: boolean, reason: string }} Decision.
 */
export function judgeFixture( { outcome, statuses, expect, failOn } ) {
	if ( statuses.has( 'error' ) ) {
		return { passed: false, reason: 'The engine threw while analyzing this fixture.' };
	}
	if ( expect ) {
		if ( statuses.has( 'not-validated' ) ) {
			return { passed: false, reason: `Expected "${ expect }", but some blocks could not be validated without the engine.` };
		}
		if ( outcome === expect ) {
			return { passed: true, reason: `Outcome matches expectation "${ expect }".` };
		}
		return { passed: false, reason: `Expected "${ expect }" but got "${ outcome }".` };
	}
	const hit = [ ...statuses ].filter( ( status ) => failOn.includes( status ) );
	if ( hit.length ) {
		return { passed: false, reason: `Contains blocks with status: ${ hit.join( ', ' ) }.` };
	}
	return { passed: true, reason: 'No block status is in the fail-on list.' };
}
