/** @import { CourseHeader, SemesterYear } from './types' */
/** @import {} from '../src/app' */

import * as sap from './SAPClient.mjs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { getMedian } from './HistogramsClient.mjs';

/**
 * Get the about information of a course.
 * @param {Object} courseSAPInfo - The course SAP information object.
 * @param {string} courseSAPInfo.StudyContentDescription - The course description.
 * @returns {string|undefined} The course description or undefined if not found.
 */
export function getAbout(courseSAPInfo) {
	return courseSAPInfo.StudyContentDescription;
}

/**
 * Get the points of a course.
 * @param {Object} courseSAPInfo - The course SAP information object.
 * @param {string} courseSAPInfo.Points - The course points as a string.
 * @returns {number|undefined} The course points as a number or undefined if not found.
 */
export function getPoints(courseSAPInfo) {
	if (courseSAPInfo.Points === undefined) {
		return undefined;
	} else {
		return parseFloat(courseSAPInfo.Points);
	}
}

/**
 * Get the name of a course.
 * @param {Object} courseSAPInfo - The course SAP information object.
 * @param {string} courseSAPInfo.Name - The course name.
 * @returns {string|undefined} The course name or undefined if not found.
 */
export function getName(courseSAPInfo) {
	return courseSAPInfo.Name;
}

/**
 * Get the test dates for a course.
 * @param {Object} courseSAPInfo - The course SAP information object.
 * @param {Array<Object>} courseSAPInfo.Exams.results - The array of exam objects.
 * @param {string} courseSAPInfo.Exams.results[].ExamDate - The exam date in epoch format.
 * @param {string} courseSAPInfo.Exams.results[].CategoryCode - The exam category code.
 * @returns {Pick<Course, "tests" | "secondRoundOnly">} The public exam fields.
 */
export function getExamFields(courseSAPInfo) {
	const exams = courseSAPInfo.Exams.results.filter(
		(exam) => exam.ExamDate !== null
	);

	if (exams.length === 0) {
		return {};
	}

	const tests = exams
		.map((exam) => {
			const epoch = exam.ExamDate.slice(6, -2);
			const date = new Date(parseInt(epoch));
			return {
				category: exam.CategoryCode,
				year: date.getFullYear(),
				monthIndex: date.getMonth(),
				day: date.getDate()
			};
		})
		.sort((a, b) => {
			if (a.year !== b.year) {
				return a.year - b.year;
			} else if (a.monthIndex !== b.monthIndex) {
				return a.monthIndex - b.monthIndex;
			} else {
				return a.day - b.day;
			}
		});

	const first = tests.find((test) => test.category === 'FI');
	const second = tests.find((test) => test.category === 'FB');

	function buildTest(e) {
		return {
			year: e.year,
			monthIndex: e.monthIndex,
			day: e.day
		};
	}

	if (first === undefined) {
		// Deployed clients reject a tests tuple without a first-round date.
		return second === undefined ? {} : { secondRoundOnly: buildTest(second) };
	}

	return {
		tests: [buildTest(first), second === undefined ? null : buildTest(second)]
	};
}

function isEmptyPrerequisiteMarker(row) {
	return (
		row.ModuleId === '00000000' &&
		row.Peryr === '0000' &&
		row.Perid === '000' &&
		!row.Bracket.trim() &&
		!row.Operator.trim() &&
		typeof row.ModuleShort === 'string' &&
		!row.ModuleShort.trim() &&
		typeof row.ModuleName === 'string' &&
		!row.ModuleName.trim()
	);
}

class PrerequisiteBracketError extends Error {}

/**
 * SAP emits prefix opening brackets and postfix operators. An operator may
 * follow a course, a closing bracket, or appear on its own zero-ID row.
 * PlanIt stores the expression as a list of alternative complete routes.
 */
function getPrerequisiteAlternatives(rows) {
	if (
		rows.length === 0 ||
		(rows.length === 1 &&
			rows[0].LineNumber === '000' &&
			isEmptyPrerequisiteMarker(rows[0]))
	)
		return [];

	const tokens = [];
	// SAP marks LineNumber as non-sortable; line 000 can be the final close.
	for (const [index, row] of rows.entries()) {
		if (index === rows.length - 1 && isEmptyPrerequisiteMarker(row)) continue;
		const bracket = row.Bracket.trim();
		const id = row.ModuleId.trim();
		const operator = row.Operator.trim();
		if (bracket && bracket !== '(' && bracket !== ')')
			throw new Error(`Unknown prerequisite bracket ${bracket}`);
		if (id && !/^\d{8}$/.test(id))
			throw new Error(`Invalid prerequisite module ${id}`);
		if (operator && operator !== 'AND' && operator !== 'OR')
			throw new Error(`Unknown prerequisite operator ${operator}`);

		if (bracket === '(') tokens.push(bracket);
		if (id && id !== '00000000') tokens.push(id);
		if (bracket === ')') tokens.push(bracket);
		if (operator) tokens.push(operator);
		if (!bracket && (!id || id === '00000000') && !operator)
			throw new Error(`Empty prerequisite line ${row.LineNumber}`);
	}

	let cursor = 0;
	const maxRoutes = 4096;
	function readOperand() {
		const token = tokens[cursor++];
		if (token === '(') {
			const alternatives = readOr();
			if (tokens[cursor++] !== ')')
				throw new PrerequisiteBracketError(
					'Missing closing prerequisite bracket'
				);
			return alternatives;
		}
		if (token === undefined || !/^\d{8}$/.test(token))
			throw new Error(
				`Expected prerequisite module, got ${token ?? 'end of input'}`
			);
		return [[token]];
	}

	function readAnd() {
		let routes = readOperand();
		while (tokens[cursor] === 'AND') {
			cursor++;
			const right = readOperand();
			if (routes.length * right.length > maxRoutes)
				throw new Error('Too many prerequisite alternatives');
			routes = routes.flatMap((left) =>
				right.map((group) => [...left, ...group])
			);
		}
		return routes;
	}

	function readOr() {
		const routes = readAnd();
		while (tokens[cursor] === 'OR') {
			cursor++;
			const right = readAnd();
			if (routes.length + right.length > maxRoutes)
				throw new Error('Too many prerequisite alternatives');
			routes.push(...right);
		}
		return routes;
	}

	const routes = readOr();
	if (cursor !== tokens.length) {
		const token = tokens[cursor];
		if (token === ')')
			throw new PrerequisiteBracketError(
				'Unexpected closing prerequisite bracket'
			);
		throw new Error(`Unexpected prerequisite token ${token}`);
	}
	return routes;
}

// These two Spring 2024–25 records contain malformed source brackets.
// Preserve only the previously published rules (ea22a7e), not an inferred
// interpretation. Match the exact course, term and ordered logical input so
// that a changed or corrected SAP rule is never silently treated as stale.
const retainedHistoricalPrerequisites = new Map([
	[
		'SM03360036/2024/201',
		{
			rows: '(03350010 )AND (03360506 AND (00840506 AND 00360101 ) AND ( 03350010 AND 03360520 )',
			dependencies: [
				['03350010'],
				['03360506'],
				['00840506', '00360101'],
				['03350010', '03360520']
			]
		}
	],
	[
		'SM02360021/2024/201',
		{
			rows: '( 02340247 AND 00940412 ) OR ( 00460002 AND 01040034 ) ) OR ( 01040291 AND 01040034 )',
			dependencies: [
				['02340247', '00940412'],
				['00460002', '01040034'],
				['01040291', '01040034']
			]
		}
	]
]);

function getSourcePrerequisites(course, header, current) {
	const rows = course.SmPrereq.results;
	try {
		return getPrerequisiteAlternatives(rows);
	} catch (error) {
		const scope = `${course.Otjid}/${header?.Peryr}/${header?.Perid}`;
		const retained = retainedHistoricalPrerequisites.get(scope);
		if (
			error instanceof PrerequisiteBracketError &&
			retained &&
			current &&
			(header.Peryr < current.PiqYear ||
				(header.Peryr === current.PiqYear &&
					header.Perid < current.PiqSession)) &&
			getCurrent(course, current) === false &&
			retained.rows ===
				rows
					.map(
						({ Bracket, ModuleId, Operator }) =>
							Bracket.trim() +
							(ModuleId.trim() === '00000000' ? '' : ModuleId.trim()) +
							Operator.trim()
					)
					.join(' ')
		) {
			console.warn(
				`SAP ${scope}: retaining previously published prerequisites for an unchanged malformed historical rule`
			);
			return structuredClone(retained.dependencies);
		}
		throw new Error(`SAP prerequisites for ${scope}: ${error.message}`, {
			cause: error
		});
	}
}

/**
 * Get the course connections including prerequisites and exclusive courses.
 * @param {Object} courseSAPInfo - The course SAP information object.
 * @param {CourseHeader | undefined} [header] - The exact requested SAP offering.
 * @param {SemesterYear | undefined} [current] - The current SAP term.
 * @returns {CourseConnections}
 */
export function getConnections(courseSAPInfo, header, current) {
	const dependencies = getSourcePrerequisites(courseSAPInfo, header, current);

	const exclusive = [];
	for (const relation of courseSAPInfo.SmRelations.results) {
		const relationType = relation.ZzRelationshipKey;
		if (relationType === 'AZEC') {
			exclusive.push(relation.Otjid.slice(2));
		}
	}

	return {
		dependencies,
		adjacent: [],
		exclusive: exclusive
	};
}

/**
 * Get the seasons in which the course is offered.
 * @param {Object} courseSAPInfo - The course SAP information object.
 * @param {string} courseSAPInfo.ZzOfferpattern - The course offer pattern.
 * @returns {Array<string>|undefined} The array of seasons or undefined if not found.
 */
function getSeasons(courseSAPInfo) {
	const seasons = courseSAPInfo.ZzOfferpattern;

	switch (seasons) {
		case 'WSSS':
			return ['Winter', 'Spring', 'Summer'];
		case 'WI':
			return ['Winter'];
		case 'WISP':
			return ['Winter', 'Spring'];
		case 'SP':
			return ['Spring'];
		default:
			return undefined;
	}
}

/**
 *
 * @param {Object} course
 * @param {SemesterYear | undefined} current
 * @returns {boolean | undefined}
 */
function getCurrent(course, current) {
	if (current === undefined) {
		return undefined;
	}

	const offers = course.SmOfferedPeriodSet.results;
	for (const { Peryr, Perid } of offers) {
		if (Peryr === current.PiqYear && Perid === current.PiqSession) {
			return true;
		}
	}

	return false;
}

/**
 *
 * @param {Object} course raw course object
 * @param {SemesterYear | undefined} current is the course in the current semester
 * @param {CourseConnections} connections
 * @returns {Promise<Course>}
 */
async function parseCourse(course, current, connections) {
	const code = course.Otjid;

	const retries = 5;
	const sleepMS = 1000;

	for (let attempt = 1; attempt <= retries; attempt++) {
		const errors = [];
		async function handleField(fieldName, fn) {
			try {
				return await fn();
			} catch (error) {
				errors.push({ field: fieldName, error });
				return undefined;
			}
		}

		const parsedCourse = {
			code: code.slice(2),
			median: await handleField('median', async () => await getMedian(code)),
			about: await handleField('about', () => getAbout(course)),
			points: await handleField('points', () => getPoints(course)),
			name: await handleField('name', () => getName(course)),
			...(await handleField('tests', () => getExamFields(course))),
			connections,
			seasons: await handleField('seasons', () => getSeasons(course)),
			faculty: course.OrgText,
			current: await handleField('current', () => getCurrent(course, current))
		};

		if (errors.length === 0) {
			return parsedCourse;
		}

		const msg = JSON.stringify(errors);

		console.error(msg);
		if (attempt === retries) {
			throw new Error(
				`Failed to parse course ${code} after ${retries} attempts: ${msg}`
			);
		}

		console.error(
			`Failed to parse course ${code}, retrying (${attempt}/${retries}): ${msg}`
		);

		await new Promise((resolve) => setTimeout(resolve, sleepMS));
	}
}

/**
 *
 * @param {number} top
 * @returns {Promise<string>}
 */
export async function generateCourseData(top = 10000) {
	const semesterYears = await sap.getSemesterYears();
	console.error(
		semesterYears.length,
		`Semester years: ${semesterYears.map(({ PiqSession, PiqYear }) => `${sap.getSemesterName(PiqSession).en} ${PiqYear}`).join(', ')}`
	);
	const currentYear = semesterYears.find(
		({ IsCurrent, PiqSession }) => IsCurrent >= 0 && PiqSession !== '202'
	);
	if (currentYear === undefined) {
		console.error(`Current year not found`);
	} else {
		console.error(
			`Current year: ${currentYear.PiqYear} ${sap.getSemesterName(currentYear.PiqSession).en}`
		);
	}

	let courseHeaders = (await sap.getCourses(semesterYears, top)).flat();
	console.error(courseHeaders.length, `Total course IDs`);

	// deduplicate course headers, keep latest (year, semester) for each Otjid
	/** @type {Map<string, CourseHeader>} */
	const codesMap = new Map();
	for (const header of courseHeaders) {
		const value = codesMap.get(header.Otjid);
		if (value === undefined) {
			codesMap.set(header.Otjid, header);
		} else {
			const { Peryr: currentYear, Perid: currentSession } = value;

			// update if (header > current)
			if (
				currentYear < header.Peryr ||
				(currentYear === header.Peryr && currentSession < header.Perid)
			) {
				codesMap.set(header.Otjid, header);
			}
		}
	}
	courseHeaders = Array.from(codesMap.values());

	console.error(
		courseHeaders.length,
		`Unique course IDs: ${courseHeaders.map(({ Otjid }) => Otjid).join(', ')}`
	);

	const rawData = (await sap.getCourseData(courseHeaders)).flat();

	// Prerequisites are deterministic. Interpret the whole feed before
	// requesting medians; retrying a malformed expression cannot fix it.
	const connections = rawData.map((raw, index) => {
		const header = courseHeaders[index];
		if (raw.Otjid !== header.Otjid)
			throw new Error(
				`Unexpected SAP course ${raw.Otjid}, expected ${header.Otjid}`
			);
		return getConnections(raw, header, currentYear);
	});

	const courseData = [];
	for (let index = 0; index < rawData.length; index++) {
		const raw = rawData[index];
		const course = await parseCourse(raw, currentYear, connections[index]);
		courseData.push(course);
	}

	console.error(
		courseData.length,
		`Parsed courses: ${courseData.map(({ code }) => code).join(', ')}`
	);

	console.error('SAP Usage:', JSON.stringify(sap.getUsage()));

	const courseDataMap = [];
	for (const course of courseData) {
		courseDataMap.push([course.code, course]);
	}

	courseDataMap.sort((a, b) => a[0].localeCompare(b[0]));

	return Object.fromEntries(courseDataMap);
}

if (
	process.argv[1] &&
	import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
	try {
		const top = Number(process.argv[2]);
		if (!Number.isSafeInteger(top) || top < 1)
			throw new Error('Invalid course limit');
		console.log(JSON.stringify(await generateCourseData(top), null, 1));
	} catch (error) {
		console.error(error.message);
		process.exitCode = 1;
	}
}
