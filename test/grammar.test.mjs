import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parse, parseWithDiagnostics } from '../src/grammar.mjs';

test( 'parses a block with JSON attributes and inner HTML', () => {
	const [ block ] = parse( '<!-- wp:acme/box {"a":1} --><p>x</p><!-- /wp:acme/box -->' );
	assert.equal( block.blockName, 'acme/box' );
	assert.deepEqual( block.attrs, { a: 1 } );
	assert.equal( block.innerHTML, '<p>x</p>' );
	assert.deepEqual( block.innerContent, [ '<p>x</p>' ] );
} );

test( 'adds the core/ namespace to unprefixed names', () => {
	const [ block ] = parse( '<!-- wp:paragraph --><p>x</p><!-- /wp:paragraph -->' );
	assert.equal( block.blockName, 'core/paragraph' );
} );

test( 'parses void blocks and freeform runs at the root', () => {
	const blocks = parse( 'hello <!-- wp:acme/latest {"n":2} /--> bye' );
	assert.deepEqual(
		blocks.map( ( b ) => [ b.blockName, b.innerHTML ] ),
		[
			[ null, 'hello ' ],
			[ 'acme/latest', '' ],
			[ null, ' bye' ],
		]
	);
	assert.deepEqual( blocks[ 1 ].attrs, { n: 2 } );
} );

test( 'nests inner blocks with null placeholders in innerContent', () => {
	const [ outer ] = parse(
		'<!-- wp:a/outer --><div><!-- wp:a/inner --><i>1</i><!-- /wp:a/inner --><!-- wp:a/inner /--></div><!-- /wp:a/outer -->'
	);
	assert.equal( outer.innerBlocks.length, 2 );
	assert.equal( outer.innerHTML, '<div></div>' );
	assert.deepEqual( outer.innerContent, [ '<div>', null, null, '</div>' ] );
	assert.equal( outer.innerBlocks[ 0 ].innerHTML, '<i>1</i>' );
} );

test( 'ignores ordinary HTML comments and non-object attribute areas', () => {
	const blocks = parse( '<!-- just a comment --><!-- wp:a/b [1] --><p>x</p>' );
	assert.equal( blocks.length, 1 );
	assert.equal( blocks[ 0 ].blockName, null );
} );

test( 'reports invalid JSON attributes as null, with a diagnostic', () => {
	const { blocks, diagnostics } = parseWithDiagnostics( '<!-- wp:a/b {"x":1,} -->\n<p></p><!-- /wp:a/b -->' );
	assert.equal( blocks[ 0 ].attrs, null );
	assert.equal( diagnostics[ 0 ].code, 'invalid-attributes-json' );
	assert.equal( diagnostics[ 0 ].line, 1 );
} );

test( 'reports unclosed blocks and implicitly closes them', () => {
	const { blocks, diagnostics } = parseWithDiagnostics( '<!-- wp:a/b --><p>never closed</p>' );
	assert.equal( blocks[ 0 ].blockName, 'a/b' );
	assert.equal( blocks[ 0 ].innerHTML, '<p>never closed</p>' );
	assert.deepEqual( diagnostics.map( ( d ) => d.code ), [ 'unclosed-block' ] );
} );

test( 'reports stray and mismatched closers', () => {
	const stray = parseWithDiagnostics( 'text<!-- /wp:a/b -->more' );
	assert.equal( stray.diagnostics[ 0 ].code, 'stray-closer' );
	assert.equal( stray.blocks[ 0 ].blockName, null );

	const mismatch = parseWithDiagnostics( '<!-- wp:a/b --><p></p><!-- /wp:a/c -->' );
	assert.equal( mismatch.diagnostics[ 0 ].code, 'mismatched-closer' );
	assert.equal( mismatch.blocks[ 0 ].blockName, 'a/b' );
} );

test( 'is re-entrant: two documents parsed in sequence do not share state', () => {
	parse( '<!-- wp:a/b --><p>open' );
	const [ block ] = parse( '<!-- wp:c/d /-->' );
	assert.equal( block.blockName, 'c/d' );
} );
