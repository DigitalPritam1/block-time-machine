import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { analyzeStructure } from './analyze-structure.mjs';
import { analyzeWithWordPress } from './engine/analyze-wordpress.mjs';
import { ENGINE_PACKAGES, loadEngine } from './engine/load.mjs';
import { loadFixtures } from './fixtures.mjs';
import { parseWithDiagnostics } from './grammar.mjs';
import {
	BLOCK_STATUSES,
	DEFAULT_FAIL_ON,
	EXIT,
	collectStatuses,
	countBlocks,
	fixtureOutcome,
	judgeFixture,
} from './policy.mjs';
import { loadRegistrations } from './registrations.mjs';
import { hints } from './hints.mjs';

export { EXIT, DEFAULT_FAIL_ON, BLOCK_STATUSES, ENGINE_PACKAGES };
export const SCHEMA_VERSION = 1;

const pkg = JSON.parse( await readFile( new URL( '../package.json', import.meta.url ), 'utf8' ) );
export const TOOL_VERSION = pkg.version;

function generatedAt() {
	const epoch = process.env.SOURCE_DATE_EPOCH;
	if ( epoch && /^\d+$/.test( epoch ) ) {
		return new Date( Number( epoch ) * 1000 ).toISOString();
	}
	return new Date().toISOString();
}

function environmentNotices( mode, engine ) {
	const notices = [];
	if ( mode === 'structure-only' ) {
		notices.push( {
			level: 'error',
			code: 'engine-unavailable',
			message:
				`Real Gutenberg validation did not run. Missing packages: ${ ( engine?.missing ?? [] ).join( ', ' ) || 'unknown' }` +
				`${ engine?.error ? ` (${ engine.error })` : '' }. Results show structure and registrations only; no block was validated.`,
		} );
		return notices;
	}
	notices.push(
		{
			level: 'info',
			code: 'environment-node-jsdom',
			message:
				'Validation ran in Node.js with jsdom, using @wordpress/blocks directly. A browser editor can differ (for example in HTML entity decoding or DOM parsing edge cases).',
		},
		{
			level: 'warning',
			code: 'no-block-editor-hooks',
			message:
				'@wordpress/block-editor is not loaded, so its save-time hooks (generated "wp-block-*" class names, custom class names, anchors, alignment, color, typography and spacing supports) are not applied. Blocks that rely on them can validate differently than in WordPress.',
		},
		{
			level: 'info',
			code: 'only-provided-registrations',
			message:
				'Only blocks registered by your registration files exist here. Core blocks are not registered unless a registration file registers them.',
		},
		{
			level: 'info',
			code: 'no-php',
			message:
				'No PHP runs: server-side rendering, render_callback, block.json server metadata and filters such as render_block are not evaluated.',
		}
	);
	return notices;
}

/**
 * Run the lab.
 *
 * @param {object}   options
 * @param {string[]} options.fixtures      Fixture files or directories.
 * @param {string[]} options.registrations Registration module paths.
 * @param {string[]} [options.failOn]      Block statuses that fail a fixture without `expect`.
 * @param {'auto'|'structure'} [options.engine] Force structure-only mode with 'structure'.
 * @param {boolean}  [options.allowStructureOnly] Do not exit 3 when the engine is missing.
 * @param {string}   [options.cwd]
 * @return {Promise<object>} Machine-readable result (see schema/result.schema.json).
 */
export async function runLab( options ) {
	const {
		fixtures: fixtureTargets,
		registrations: registrationFiles = [],
		failOn = DEFAULT_FAIL_ON,
		engine: engineMode = 'auto',
		allowStructureOnly = false,
		cwd = process.cwd(),
	} = options;

	const engine = engineMode === 'structure' ? { available: false, missing: [], forced: true } : await loadEngine();
	const mode = engine.available ? 'full' : 'structure-only';

	const fixtures = await loadFixtures( fixtureTargets, cwd );
	const registration = await loadRegistrations( registrationFiles, engine.available ? engine : null, cwd );

	const results = [];
	for ( const fixture of fixtures ) {
		const { blocks: rawBlocks, diagnostics } = parseWithDiagnostics( fixture.content );
		let analysis;
		try {
			analysis = engine.available
				? analyzeWithWordPress( engine, fixture )
				: { blocks: analyzeStructure( rawBlocks, registration.registered ), notes: [ hints.notValidated() ], proposed: null, engineLog: [] };
		} catch ( error ) {
			analysis = {
				blocks: [
					{
						path: '0',
						name: '(fixture)',
						status: 'error',
						reason: 'engine-error',
						deprecation: null,
						issues: [ `The engine threw: ${ error.message }` ],
						notes: [],
						hints: [ 'Check the registration file for save() or migrate() functions that throw on this content.' ],
						diff: null,
						attributes: {},
						children: [],
					},
				],
				notes: [],
				proposed: null,
				engineLog: [],
			};
		}
		const statuses = collectStatuses( analysis.blocks );
		const outcome = fixtureOutcome( analysis.blocks );
		const verdict = judgeFixture( { outcome, statuses, expect: fixture.meta.expect, failOn } );
		results.push( {
			id: fixture.id,
			file: fixture.file,
			sha256: fixture.sha256,
			bytes: fixture.bytes,
			description: fixture.meta.description ?? null,
			source: fixture.meta.source ?? null,
			notes: fixture.meta.notes ?? null,
			expect: fixture.meta.expect ?? null,
			outcome,
			passed: verdict.passed,
			verdict: verdict.reason,
			structure: diagnostics,
			analysisNotes: analysis.notes,
			blocks: analysis.blocks,
			proposed: analysis.proposed,
			engineLog: analysis.engineLog,
			content: fixture.content,
		} );
	}

	const byOutcome = {};
	const blockCounts = {};
	for ( const result of results ) {
		byOutcome[ result.outcome ] = ( byOutcome[ result.outcome ] ?? 0 ) + 1;
		countBlocks( result.blocks, blockCounts );
	}
	const failed = results.filter( ( result ) => ! result.passed ).length;

	let exitCode = failed ? EXIT.FAILED : EXIT.OK;
	if ( mode === 'structure-only' && ! allowStructureOnly ) {
		exitCode = EXIT.ENGINE_UNAVAILABLE;
	}

	return {
		tool: 'block-time-machine',
		toolVersion: TOOL_VERSION,
		schemaVersion: SCHEMA_VERSION,
		generatedAt: generatedAt(),
		environment: {
			mode,
			node: process.version,
			engine: engine.available ? engine.versions : null,
			missingPackages: engine.available ? [] : engine.missing ?? [],
			notices: environmentNotices( mode, engine ),
		},
		policy: { failOn, allowStructureOnly },
		registrations: {
			files: registration.files.map( ( file ) => path.relative( cwd, file ).split( path.sep ).join( '/' ) ),
			blocks: [ ...registration.registered.values() ],
			diagnostics: registration.diagnostics,
		},
		summary: {
			fixtures: results.length,
			passed: results.length - failed,
			failed,
			byOutcome,
			blocks: blockCounts,
			exitCode,
		},
		fixtures: results,
	};
}
