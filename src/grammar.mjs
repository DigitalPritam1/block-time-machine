/**
 * Block serialization grammar parser.
 *
 * A dependency-free port of the tokenizer and stack machine in
 * @wordpress/block-serialization-default-parser (GPL-2.0-or-later,
 * https://github.com/WordPress/gutenberg/tree/trunk/packages/block-serialization-default-parser).
 * It produces the same raw block shape ({ blockName, attrs, innerBlocks,
 * innerHTML, innerContent }) so it can be cross-checked against the official
 * parser in integration tests.
 *
 * Unlike the official parser it also records structural diagnostics
 * (invalid JSON attributes, unclosed blocks, stray or mismatched closers)
 * instead of silently recovering. It never validates markup: that needs the
 * real @wordpress/blocks engine.
 */

const delimiterPrefixPattern =
	/[ \t\f\r\n]+(\/)?wp:([a-z][a-z0-9_-]*\/)?([a-z][a-z0-9_-]*)[ \t\f\r\n]+/y;
const attributeAreaClosingPattern = /}[ \t\f\r\n]+$/g;
const onlyDashesCommentEndPattern = /-*>/y;

function Block( blockName, attrs, innerBlocks, innerHTML, innerContent ) {
	return { blockName, attrs, innerBlocks, innerHTML, innerContent };
}

function Freeform( innerHTML ) {
	return Block( null, {}, [], innerHTML, [ innerHTML ] );
}

/**
 * Parse serialized post content.
 *
 * @param {string} doc Serialized block content.
 * @return {{ blocks: object[], diagnostics: object[] }} Raw blocks and structural diagnostics.
 */
export function parseWithDiagnostics( doc ) {
	const state = {
		doc,
		offset: 0,
		output: [],
		stack: [],
		diagnostics: [],
		commentStart: /<!--/g,
		commentEnd: /--!?>/g,
	};
	while ( proceed( state ) ) {
		// Keep consuming tokens.
	}
	return { blocks: state.output, diagnostics: state.diagnostics };
}

/**
 * Parse serialized post content, returning only raw blocks (same contract as
 * the official default parser's `parse`).
 *
 * @param {string} doc Serialized block content.
 * @return {object[]} Raw blocks.
 */
export function parse( doc ) {
	return parseWithDiagnostics( doc ).blocks;
}

function lineOf( doc, index ) {
	let line = 1;
	for ( let i = 0; i < index && i < doc.length; i++ ) {
		if ( doc.charCodeAt( i ) === 10 ) {
			line++;
		}
	}
	return line;
}

function proceed( s ) {
	const stackDepth = s.stack.length;
	const [ tokenType, blockName, attrs, startOffset, tokenLength, attrError ] =
		nextToken( s );
	const leadingHtmlStart = startOffset > s.offset ? s.offset : null;

	if ( attrError ) {
		s.diagnostics.push( {
			code: 'invalid-attributes-json',
			blockName,
			line: lineOf( s.doc, startOffset ),
			message: `The comment attributes of "${ blockName }" are not valid JSON. Gutenberg's parser treats them as null, so every comment-stored attribute falls back to its default.`,
		} );
	}

	switch ( tokenType ) {
		case 'no-more-tokens':
			if ( stackDepth === 0 ) {
				addFreeform( s );
				return false;
			}
			for ( const frame of s.stack ) {
				s.diagnostics.push( {
					code: 'unclosed-block',
					blockName: frame.block.blockName,
					line: lineOf( s.doc, frame.tokenStart ),
					message: `"${ frame.block.blockName }" is opened but never closed. Gutenberg implicitly closes it at the end of the document.`,
				} );
			}
			implicitlyCloseAllOpenBlocks( s );
			return false;

		case 'void-block':
			if ( stackDepth === 0 ) {
				if ( leadingHtmlStart !== null ) {
					s.output.push(
						Freeform( s.doc.substr( leadingHtmlStart, startOffset - leadingHtmlStart ) )
					);
				}
				s.output.push( Block( blockName, attrs, [], '', [] ) );
				s.offset = startOffset + tokenLength;
				return true;
			}
			addInnerBlock( s, Block( blockName, attrs, [], '', [] ), startOffset, tokenLength );
			s.offset = startOffset + tokenLength;
			return true;

		case 'block-opener':
			s.stack.push( {
				block: Block( blockName, attrs, [], '', [] ),
				tokenStart: startOffset,
				tokenLength,
				prevOffset: startOffset + tokenLength,
				leadingHtmlStart,
			} );
			s.offset = startOffset + tokenLength;
			return true;

		case 'block-closer': {
			if ( stackDepth === 0 ) {
				s.diagnostics.push( {
					code: 'stray-closer',
					blockName,
					line: lineOf( s.doc, startOffset ),
					message: `Closing delimiter for "${ blockName }" has no opener. Gutenberg treats the rest of the document as classic (freeform) content.`,
				} );
				addFreeform( s );
				return false;
			}
			const top = s.stack[ s.stack.length - 1 ];
			if ( top.block.blockName !== blockName ) {
				s.diagnostics.push( {
					code: 'mismatched-closer',
					blockName,
					line: lineOf( s.doc, startOffset ),
					message: `Closing delimiter "${ blockName }" closes "${ top.block.blockName }". Gutenberg does not check closer names, so nesting may differ from what the author intended.`,
				} );
			}
			if ( stackDepth === 1 ) {
				addBlockFromStack( s, startOffset );
				s.offset = startOffset + tokenLength;
				return true;
			}
			const stackTop = s.stack.pop();
			const html = s.doc.substr( stackTop.prevOffset, startOffset - stackTop.prevOffset );
			if ( html ) {
				stackTop.block.innerHTML += html;
				stackTop.block.innerContent.push( html );
			}
			stackTop.prevOffset = startOffset + tokenLength;
			addInnerBlock( s, stackTop.block, stackTop.tokenStart, stackTop.tokenLength, startOffset + tokenLength );
			s.offset = startOffset + tokenLength;
			return true;
		}

		default:
			addFreeform( s );
			return false;
	}
}

function nextToken( s ) {
	const { doc, commentStart, commentEnd } = s;
	while ( commentStart.lastIndex < doc.length ) {
		const nextComment = commentStart.exec( doc );
		if ( nextComment === null ) {
			commentStart.lastIndex = doc.length;
			break;
		}

		onlyDashesCommentEndPattern.lastIndex = commentStart.lastIndex;
		if ( onlyDashesCommentEndPattern.exec( doc ) !== null ) {
			commentStart.lastIndex = onlyDashesCommentEndPattern.lastIndex;
			continue;
		}

		commentEnd.lastIndex = commentStart.lastIndex;
		const end = commentEnd.exec( doc );
		if ( end === null ) {
			commentStart.lastIndex = doc.length;
			break;
		}
		if ( doc[ commentEnd.lastIndex - 2 ] === '!' ) {
			commentStart.lastIndex = commentEnd.lastIndex;
			continue;
		}
		if ( end.index < commentStart.lastIndex + 6 ) {
			commentStart.lastIndex = commentEnd.lastIndex;
			continue;
		}

		delimiterPrefixPattern.lastIndex = commentStart.lastIndex;
		const prefix = delimiterPrefixPattern.exec( doc );
		if ( prefix === null ) {
			commentStart.lastIndex = commentEnd.lastIndex;
			continue;
		}

		const isVoid = doc[ end.index - 1 ] === '/';
		const voidBackup = isVoid ? 1 : 0;
		const attributeAreaLength = end.index - voidBackup - delimiterPrefixPattern.lastIndex;
		const hasAttrs = attributeAreaLength > 0;
		if ( hasAttrs && doc[ delimiterPrefixPattern.lastIndex ] !== '{' ) {
			commentStart.lastIndex = commentEnd.lastIndex;
			continue;
		}

		const attributeArea = doc.slice( delimiterPrefixPattern.lastIndex, end.index - voidBackup );
		attributeAreaClosingPattern.lastIndex = 1;
		const attributeClosing = hasAttrs ? attributeAreaClosingPattern.exec( attributeArea ) : null;
		if ( hasAttrs && attributeClosing === null ) {
			commentStart.lastIndex = commentEnd.lastIndex;
			continue;
		}

		const jsonAttributes = attributeClosing
			? attributeArea.slice( 0, attributeClosing.index + 1 )
			: null;
		const startedAt = nextComment.index;
		commentStart.lastIndex = commentEnd.lastIndex;
		const length = commentEnd.lastIndex - nextComment.index;
		const isCloser = prefix[ 1 ] === '/';
		const name = ( prefix[ 2 ] || 'core/' ) + prefix[ 3 ];

		let attrs = {};
		let attrError = false;
		if ( jsonAttributes ) {
			try {
				attrs = JSON.parse( jsonAttributes );
			} catch {
				attrs = null;
				attrError = ! isCloser;
			}
		}

		if ( isVoid ) {
			return [ 'void-block', name, attrs, startedAt, length, attrError ];
		}
		if ( isCloser ) {
			return [ 'block-closer', name, null, startedAt, length, false ];
		}
		return [ 'block-opener', name, attrs, startedAt, length, attrError ];
	}
	return [ 'no-more-tokens', '', null, 0, 0, false ];
}

function addFreeform( s, rawLength ) {
	const length = rawLength ? rawLength : s.doc.length - s.offset;
	if ( length === 0 ) {
		return;
	}
	s.output.push( Freeform( s.doc.substr( s.offset, length ) ) );
}

function addInnerBlock( s, block, tokenStart, tokenLength, lastOffset ) {
	const parent = s.stack[ s.stack.length - 1 ];
	parent.block.innerBlocks.push( block );
	const html = s.doc.substr( parent.prevOffset, tokenStart - parent.prevOffset );
	if ( html ) {
		parent.block.innerHTML += html;
		parent.block.innerContent.push( html );
	}
	parent.block.innerContent.push( null );
	parent.prevOffset = lastOffset ? lastOffset : tokenStart + tokenLength;
}

function addBlockFromStack( s, endOffset ) {
	const { block, leadingHtmlStart, prevOffset, tokenStart } = s.stack.pop();
	const html = endOffset
		? s.doc.substr( prevOffset, endOffset - prevOffset )
		: s.doc.substr( prevOffset );
	if ( html ) {
		block.innerHTML += html;
		block.innerContent.push( html );
	}
	if ( leadingHtmlStart !== null ) {
		s.output.push( Freeform( s.doc.substr( leadingHtmlStart, tokenStart - leadingHtmlStart ) ) );
	}
	s.output.push( block );
}

function implicitlyCloseAllOpenBlocks( s ) {
	let lastClosedBlock = null;
	let lastOpenerAt = s.doc.length;
	let lastLeadingHtml = null;
	while ( s.stack.length > 0 ) {
		const top = s.stack.pop();
		const htmlLength = lastOpenerAt - top.prevOffset;
		if ( htmlLength > 0 ) {
			const html = s.doc.substr( top.prevOffset, htmlLength );
			top.block.innerHTML += html;
			top.block.innerContent.push( html );
		}
		if ( lastClosedBlock !== null ) {
			top.block.innerContent.push( null );
			top.block.innerBlocks.push( lastClosedBlock );
		}
		lastClosedBlock = top.block;
		lastOpenerAt = top.tokenStart;
		lastLeadingHtml = top.leadingHtmlStart;
	}
	if ( lastLeadingHtml !== null && lastOpenerAt > lastLeadingHtml ) {
		s.output.push( Freeform( s.doc.substr( lastLeadingHtml, lastOpenerAt - lastLeadingHtml ) ) );
	}
	if ( lastClosedBlock !== null ) {
		s.output.push( lastClosedBlock );
	}
	s.offset = s.doc.length;
}

/**
 * Whether a raw block carries meaning (whitespace-only freeform runs between
 * blocks are dropped by Gutenberg's `parse`).
 *
 * @param {object} raw Raw block.
 * @return {boolean} True when the block should be analyzed.
 */
export function isMeaningfulRawBlock( raw ) {
	return ! ( raw.blockName === null && raw.innerHTML.trim() === '' );
}
