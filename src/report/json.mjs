/**
 * Serialize a run result for machines. Absolute paths and raw fixture
 * content are left out: fixtures are identified by relative id and SHA-256,
 * so reports can be shared without leaking local paths.
 *
 * @param {object} result Result from runLab().
 * @return {object} JSON-safe object matching schema/result.schema.json.
 */
export function toPublicResult( result ) {
	return {
		...result,
		fixtures: result.fixtures.map( ( { file, content, ...fixture } ) => fixture ),
	};
}

export function toJson( result ) {
	return JSON.stringify( toPublicResult( result ), null, 2 ) + '\n';
}
