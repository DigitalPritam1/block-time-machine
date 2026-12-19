/**
 * Example registrations for Block Time Machine.
 *
 * A synthetic "notice" block with three historical markup versions, a
 * container block that uses inner blocks, and a dynamic block. Written
 * without JSX so it runs in Node with no build step.
 *
 * Context passed by the lab:
 *   registerBlockType(name, settings)  real @wordpress/blocks registration
 *   createElement, RawHTML             from @wordpress/element
 *   innerBlocksContent()               stands in for <InnerBlocks.Content />
 *   mode                               'full' or 'structure-only'
 *
 * supports.className is false on purpose: the generated "wp-block-*" class
 * is added by @wordpress/block-editor, which the lab does not load. See
 * docs/LIMITATIONS.md.
 */
export default function register( { registerBlockType, createElement, RawHTML, innerBlocksContent } ) {
	const el = createElement;

	// v1 (oldest): <div class="notice-box"><p>text</p></div>, no type.
	const v1 = {
		attributes: {
			text: { type: 'string', source: 'html', selector: 'p' },
		},
		supports: { className: false },
		save: ( { attributes } ) =>
			el( 'div', { className: 'notice-box' }, el( 'p', null, el( RawHTML, null, attributes.text ) ) ),
		migrate: ( { text } ) => ( { content: text, type: 'info' } ),
	};

	// v2: added a "type" attribute stored in the comment delimiter.
	const v2 = {
		attributes: {
			text: { type: 'string', source: 'html', selector: 'p' },
			type: { type: 'string', default: 'info' },
		},
		supports: { className: false },
		save: ( { attributes } ) =>
			el(
				'div',
				{ className: `notice notice--${ attributes.type }` },
				el( 'p', null, el( RawHTML, null, attributes.text ) )
			),
		migrate: ( { text, ...rest } ) => ( { ...rest, content: text } ),
	};

	// v3 (current): semantic <aside>, renamed "text" to "content".
	registerBlockType( 'btm-example/notice', {
		apiVersion: 3,
		title: 'Notice (example)',
		category: 'text',
		attributes: {
			content: { type: 'string', source: 'html', selector: '.notice__text' },
			type: { type: 'string', default: 'info' },
		},
		supports: { className: false },
		save: ( { attributes } ) =>
			el(
				'aside',
				{ className: `notice notice--${ attributes.type }`, role: 'note' },
				el( 'p', { className: 'notice__text' }, el( RawHTML, null, attributes.content ) )
			),
		// Newest first, as the deprecation handbook recommends.
		deprecated: [ v2, v1 ],
	} );

	registerBlockType( 'btm-example/panel', {
		apiVersion: 3,
		title: 'Panel (example)',
		category: 'design',
		attributes: {
			title: { type: 'string', source: 'html', selector: '.panel__title' },
		},
		supports: { className: false },
		save: ( { attributes } ) =>
			el(
				'section',
				{ className: 'panel' },
				el( 'h2', { className: 'panel__title' }, el( RawHTML, null, attributes.title ) ),
				el( 'div', { className: 'panel__body' }, innerBlocksContent() )
			),
	} );

	registerBlockType( 'btm-example/latest-posts', {
		apiVersion: 3,
		title: 'Latest posts (example, dynamic)',
		category: 'widgets',
		attributes: {
			count: { type: 'number', default: 5 },
		},
		supports: { className: false },
		// Dynamic: rendered by PHP on the server, so save() returns null.
		save: () => null,
	} );
}
