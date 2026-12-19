/**
 * Actionable, evidence-based guidance attached to each block result.
 * Wording avoids promising editor behavior the lab did not observe.
 */
export const hints = {
	invalid( blockType ) {
		const count = Array.isArray( blockType?.deprecated ) ? blockType.deprecated.length : 0;
		return (
			`Neither the current save() nor any of the ${ count } registered deprecation(s) reproduces this markup. ` +
			'Compare the diff, then either add a deprecation (newest first in `deprecated`) whose `attributes` and `save` produce exactly this markup, ' +
			'or, if the markup was edited by hand or by another plugin, treat it as content to repair. In the editor this block would show the "unexpected or invalid content" warning. ' +
			'This lab changed nothing in your files.'
		);
	},
	migrated( deprecation ) {
		if ( deprecation?.via === 'isEligible' ) {
			return `deprecated[${ deprecation.index }].isEligible() returned true, so Gutenberg migrates this block even though its markup is valid. Keep this fixture so the migration stays covered.`;
		}
		if ( deprecation?.index === null || deprecation?.index === undefined ) {
			return (
				'Valid after parsing, but not under the current save() as-is, and no deprecation reproduced the result in this lab. ' +
				'This usually means one of Gutenberg\'s built-in validation fixes (custom className, anchor or aria-label) applied; the lab does not model those separately.'
			);
		}
		const certainty = deprecation.confirmed
			? 'Its migrated attributes match what parse() produced.'
			: 'Attribution is a best guess: its attributes did not exactly match the parse() result (a later deprecation, migrate() or a built-in fix may also be involved).';
		return (
			`Matched deprecated[${ deprecation.index }]. ${ certainty } ` +
			'The editor accepts this block and rewrites it with the current save() the next time the post is saved. Keep this fixture so the deprecation stays tested.'
		);
	},
	missing( name ) {
		return (
			`No registration for "${ name }" was provided. In WordPress the editor keeps unknown blocks as an unsupported-block placeholder (core/missing) that preserves the original markup. ` +
			'Register the block in your registration file, or confirm the plugin that provided it is gone on purpose. Inner blocks below were still analyzed.'
		);
	},
	dynamic() {
		return (
			'Dynamic block: save() returns null, so the stored markup is only the comment delimiter and attributes. ' +
			'The server-side render (render_callback or render.php) was not executed, so front-end output and server attribute handling are not checked.'
		);
	},
	freeform() {
		return (
			'Content outside block delimiters (classic content). WordPress hands it to the Classic block (core/freeform), applying wpautop. ' +
			'This lab does not register or validate the Classic block; review it manually or convert it to blocks in the editor.'
		);
	},
	notValidated() {
		return 'Not validated: the Gutenberg engine packages are not installed, so only structure and registrations were checked. Run `npm install` (see README) for real validation.';
	},
};
