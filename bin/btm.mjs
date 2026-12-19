#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { FixtureError } from '../src/fixtures.mjs';
import { BLOCK_STATUSES, DEFAULT_FAIL_ON, ENGINE_PACKAGES, EXIT, TOOL_VERSION, runLab } from '../src/index.mjs';
import { RegistrationError } from '../src/registrations.mjs';
import { toJson } from '../src/report/json.mjs';
import { renderHtmlReport } from '../src/report/html.mjs';

const HELP = `Block Time Machine ${ TOOL_VERSION }
Replay historical serialized block fixtures against your current block registrations.

Usage:
  btm check <fixtures...> --registrations <file> [options]

Arguments:
  <fixtures...>             .html fixture files or directories (searched recursively)

Options:
  -r, --registrations <f>   ES module that registers your blocks (repeatable)
      --json <path|->       Write machine-readable results (use - for stdout)
      --html <path>         Write a self-contained offline HTML report
      --fail-on <list>      Block statuses that fail a fixture without "expect"
                            (default: ${ DEFAULT_FAIL_ON.join( ',' ) })
                            statuses: ${ BLOCK_STATUSES.join( ', ' ) }
      --engine <mode>       auto (default) or structure (skip Gutenberg validation)
      --allow-structure-only  Exit by policy even when the engine is not installed
  -q, --quiet               Only print the summary line
  -h, --help                Show this help
  -v, --version             Show the version

Exit codes:
  0  all fixtures passed
  1  at least one fixture failed (or the engine threw)
  2  usage, fixture or registration file error
  3  Gutenberg engine packages not installed (structure-only run)

Fixture files are only read. Nothing is written except the reports you ask for.`;

const SYMBOL = {
	valid: 'ok',
	migrated: 'migrated',
	unsupported: 'unsupported',
	'not-validated': 'not validated',
	'missing-registration': 'missing registration',
	invalid: 'INVALID',
	error: 'ERROR',
};

function fail( message, code = EXIT.USAGE ) {
	process.stderr.write( `btm: ${ message }\n` );
	process.exitCode = code;
}

function describeNode( node, depth, lines ) {
	const indent = '    ' + '  '.repeat( depth );
	let detail = SYMBOL[ node.status ] ?? node.status;
	if ( node.reason ) {
		detail += ` (${ node.reason })`;
	}
	if ( node.deprecation && node.deprecation.index !== null ) {
		detail += ` via deprecated[${ node.deprecation.index }]`;
	}
	lines.push( `${ indent }${ node.path }  ${ node.name }: ${ detail }` );
	for ( const issue of node.issues.slice( 0, 3 ) ) {
		lines.push( `${ indent }    - ${ issue.split( '\n' )[ 0 ] }` );
	}
	for ( const child of node.children ) {
		describeNode( child, depth + 1, lines );
	}
}

function printHuman( result, quiet ) {
	const lines = [];
	if ( ! quiet ) {
		lines.push( `Block Time Machine ${ result.toolVersion }  mode: ${ result.environment.mode }` );
		for ( const notice of result.environment.notices.filter( ( n ) => n.level !== 'info' ) ) {
			lines.push( `  [${ notice.level }] ${ notice.message }` );
		}
		for ( const diagnostic of result.registrations.diagnostics ) {
			lines.push( `  [registration ${ diagnostic.level }] ${ diagnostic.block ?? '' } ${ diagnostic.message }` );
		}
		lines.push( '' );
		for ( const fixture of result.fixtures ) {
			lines.push( `${ fixture.passed ? 'PASS' : 'FAIL' }  ${ fixture.id }  outcome: ${ fixture.outcome }${ fixture.expect ? `  expect: ${ fixture.expect }` : '' }` );
			if ( ! fixture.passed ) {
				lines.push( `    ${ fixture.verdict }` );
			}
			for ( const diagnostic of fixture.structure ) {
				lines.push( `    [structure] line ${ diagnostic.line }: ${ diagnostic.message }` );
			}
			for ( const node of fixture.blocks ) {
				describeNode( node, 0, lines );
			}
		}
		lines.push( '' );
	}
	const { summary } = result;
	lines.push(
		`${ summary.passed }/${ summary.fixtures } fixtures passed. Outcomes: ${ Object.entries( summary.byOutcome )
			.map( ( [ key, value ] ) => `${ key } ${ value }` )
			.join( ', ' ) }. Exit code ${ summary.exitCode }.`
	);
	process.stdout.write( lines.join( '\n' ) + '\n' );
}

async function writeOutput( target, content, fixtureFiles ) {
	const full = path.resolve( target );
	if ( fixtureFiles.has( full ) ) {
		throw new Error( `Refusing to overwrite a fixture file: ${ target }` );
	}
	await mkdir( path.dirname( full ), { recursive: true } );
	await writeFile( full, content );
}

async function main( argv ) {
	let parsed;
	try {
		parsed = parseArgs( {
			args: argv,
			allowPositionals: true,
			options: {
				registrations: { type: 'string', short: 'r', multiple: true },
				json: { type: 'string' },
				html: { type: 'string' },
				'fail-on': { type: 'string' },
				engine: { type: 'string', default: 'auto' },
				'allow-structure-only': { type: 'boolean', default: false },
				quiet: { type: 'boolean', short: 'q', default: false },
				help: { type: 'boolean', short: 'h', default: false },
				version: { type: 'boolean', short: 'v', default: false },
			},
		} );
	} catch ( error ) {
		return fail( `${ error.message }\nRun "btm --help" for usage.` );
	}
	const { values, positionals } = parsed;
	if ( values.help ) {
		process.stdout.write( HELP + '\n' );
		return;
	}
	if ( values.version ) {
		process.stdout.write( TOOL_VERSION + '\n' );
		return;
	}
	const [ command, ...targets ] = positionals;
	if ( command !== 'check' ) {
		return fail( command ? `Unknown command "${ command }". Run "btm --help".` : 'Missing command. Run "btm --help".' );
	}
	if ( targets.length === 0 ) {
		return fail( 'Give at least one fixture file or directory.' );
	}
	if ( ! [ 'auto', 'structure' ].includes( values.engine ) ) {
		return fail( '--engine must be "auto" or "structure".' );
	}
	let failOn = DEFAULT_FAIL_ON;
	if ( values[ 'fail-on' ] !== undefined ) {
		failOn = values[ 'fail-on' ].split( ',' ).map( ( s ) => s.trim() ).filter( Boolean );
		const unknown = failOn.filter( ( status ) => ! BLOCK_STATUSES.includes( status ) );
		if ( unknown.length ) {
			return fail( `Unknown status in --fail-on: ${ unknown.join( ', ' ) }` );
		}
	}

	let result;
	try {
		result = await runLab( {
			fixtures: targets,
			registrations: values.registrations ?? [],
			failOn,
			engine: values.engine,
			allowStructureOnly: values[ 'allow-structure-only' ],
		} );
	} catch ( error ) {
		if ( error instanceof FixtureError || error instanceof RegistrationError ) {
			return fail( error.message );
		}
		throw error;
	}

	const fixtureFiles = new Set( result.fixtures.map( ( f ) => path.resolve( f.file ) ) );
	try {
		if ( values.html ) {
			await writeOutput( values.html, renderHtmlReport( result ), fixtureFiles );
		}
		if ( values.json && values.json !== '-' ) {
			await writeOutput( values.json, toJson( result ), fixtureFiles );
		}
	} catch ( error ) {
		return fail( error.message );
	}

	if ( values.json === '-' ) {
		process.stdout.write( toJson( result ) );
	} else {
		printHuman( result, values.quiet );
	}
	if ( result.environment.mode === 'structure-only' && ! values.quiet && values.json !== '-' ) {
		process.stderr.write(
			`\nbtm: real validation needs these npm packages: ${ ENGINE_PACKAGES.map( ( p ) => p.name ).join( ', ' ) }. Run "npm install" in this project.\n`
		);
	}
	process.exitCode = result.summary.exitCode;
}

main( process.argv.slice( 2 ) ).catch( ( error ) => {
	process.stderr.write( `btm: unexpected error: ${ error.stack ?? error.message }\n` );
	process.exitCode = EXIT.FAILED;
} );
