/**
 * Small, dependency-free line diff used to explain validation failures.
 */

const MAX_LINES = 1500;

/**
 * Put each tag on its own line so markup differences are readable.
 *
 * @param {string} html Markup.
 * @return {string[]} Lines.
 */
export function splitMarkup( html ) {
	return String( html ?? '' )
		.replace( /\r\n?/g, '\n' )
		.replace( />\s*</g, '>\n<' )
		.split( '\n' )
		.map( ( line ) => line.trim() )
		.filter( ( line ) => line !== '' );
}

/**
 * Longest-common-subsequence line diff.
 *
 * @param {string[]} a Expected lines.
 * @param {string[]} b Actual lines.
 * @return {{ op: ' '|'-'|'+', text: string }[]} Diff rows. '-' only in a, '+' only in b.
 */
export function diffLines( a, b ) {
	if ( a.length > MAX_LINES || b.length > MAX_LINES ) {
		return [
			...a.slice( 0, 50 ).map( ( text ) => ( { op: '-', text } ) ),
			...b.slice( 0, 50 ).map( ( text ) => ( { op: '+', text } ) ),
			{ op: ' ', text: '(diff truncated: content too large)' },
		];
	}
	const n = a.length;
	const m = b.length;
	const table = Array.from( { length: n + 1 }, () => new Uint32Array( m + 1 ) );
	for ( let i = n - 1; i >= 0; i-- ) {
		for ( let j = m - 1; j >= 0; j-- ) {
			table[ i ][ j ] =
				a[ i ] === b[ j ]
					? table[ i + 1 ][ j + 1 ] + 1
					: Math.max( table[ i + 1 ][ j ], table[ i ][ j + 1 ] );
		}
	}
	const rows = [];
	let i = 0;
	let j = 0;
	while ( i < n && j < m ) {
		if ( a[ i ] === b[ j ] ) {
			rows.push( { op: ' ', text: a[ i ] } );
			i++;
			j++;
		} else if ( table[ i + 1 ][ j ] >= table[ i ][ j + 1 ] ) {
			rows.push( { op: '-', text: a[ i++ ] } );
		} else {
			rows.push( { op: '+', text: b[ j++ ] } );
		}
	}
	while ( i < n ) {
		rows.push( { op: '-', text: a[ i++ ] } );
	}
	while ( j < m ) {
		rows.push( { op: '+', text: b[ j++ ] } );
	}
	return rows;
}

/**
 * Diff between what `save` generates and what the post contains.
 *
 * @param {string} generated Markup produced by the block's current `save`.
 * @param {string} stored    Markup found in the fixture.
 * @return {{ op: string, text: string }[]} Rows ('-' = expected by save, '+' = found in content).
 */
export function markupDiff( generated, stored ) {
	return diffLines( splitMarkup( generated ), splitMarkup( stored ) );
}
