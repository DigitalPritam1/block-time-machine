import { format } from 'node:util';

const METHODS = [ 'log', 'info', 'warn', 'error', 'debug', 'group', 'groupCollapsed', 'groupEnd' ];

/**
 * Run `fn` with console output captured instead of printed. Gutenberg logs
 * validation details to the console; we turn them into structured data.
 *
 * @param {Function} fn Sync or async function.
 * @return {Promise<{ value: any, records: { level: string, args: any[] }[] }>|{ value: any, records: object[] }} Result.
 */
export function captureConsole( fn ) {
	const records = [];
	const original = {};
	for ( const method of METHODS ) {
		original[ method ] = console[ method ];
		console[ method ] = ( ...args ) => records.push( { level: method, args } );
	}
	const restore = () => {
		for ( const method of METHODS ) {
			console[ method ] = original[ method ];
		}
	};
	let value;
	try {
		value = fn();
	} catch ( error ) {
		restore();
		throw error;
	}
	if ( value && typeof value.then === 'function' ) {
		return value.then(
			( resolved ) => {
				restore();
				return { value: resolved, records };
			},
			( error ) => {
				restore();
				throw error;
			}
		);
	}
	restore();
	return { value, records };
}

/**
 * Make a log argument safe and short. Block type objects (passed by Gutenberg
 * as `%o`) are reduced to their name.
 *
 * @param {any} arg Argument.
 * @return {any} Printable argument.
 */
export function sanitizeArg( arg ) {
	if ( arg && typeof arg === 'object' ) {
		if ( typeof arg.name === 'string' && ( 'save' in arg || 'attributes' in arg ) ) {
			return arg.name;
		}
		try {
			const json = JSON.stringify( arg );
			return json && json.length > 400 ? json.slice( 0, 400 ) + '...' : json;
		} catch {
			return String( arg );
		}
	}
	return arg;
}

/**
 * printf-style formatting of a Gutenberg log record.
 *
 * @param {any[]} args Log arguments.
 * @return {string} Message.
 */
export function formatArgs( args ) {
	const [ first, ...rest ] = args;
	const safeRest = rest.map( sanitizeArg );
	if ( typeof first === 'string' ) {
		return format( first.replace( /%o/g, '%s' ), ...safeRest );
	}
	return format( sanitizeArg( first ), ...safeRest );
}
