import catalogs from '../static/catalogs.json';

// type gymnastics to get catalogs in a type-safe way
// credit: https://chatgpt.com/share/67137b39-7de8-8002-a4aa-0556e0c86b5a
type NestedKeys<T, Depth extends number = 3> = Depth extends 0
	? []
	: T extends object
		? {
				[K in keyof T]: Depth extends 2 | 1 // Exclude "shared" at level 2, "he" at level 2 and 3
					? K extends 'en' | 'he'
						? never
						: [K, ...NestedKeys<T[K], Decrement<Depth>>]
					: [K, ...NestedKeys<T[K], Decrement<Depth>>];
			}[keyof T]
		: [];

type Decrement<N extends number> = N extends 3 ? 2 : N extends 2 ? 1 : 0;

// See https://kit.svelte.dev/docs/types#app
// for information about these interfaces
declare global {
	const __PLANIT_BUILD_SHA__: string | null;
	const __PLANIT_STATIC_BUILD__: boolean;
	const __PLANIT_STORYBOOK_ENABLED__: boolean;
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}

	type I18N = {
		/**
		 * English translation key for the object.
		 */
		en: string;

		/**
		 * Hebrew translation key for the object.
		 */
		he: string;
	};

	type Requirement = {
		name: string;

		/**
		 * English translation key for the requirement name.
		 */
		en: string;

		/**
		 * Hebrew translation key for the requirement name.
		 */
		he: string;

		/**
		 * The courses that satisfy this requirement.
		 * If empty, courses will be taken from the nested requirements.
		 */
		courses?: CourseCode[];

		/**
		 * The points required to satisfy this requirement.
		 * If empty, requirement does not require points.
		 */
		points?: number;

		/**
		 * The number of courses required to satisfy this requirement.
		 * If empty, requirement does not require a specific number of courses.
		 */
		count?: number;

		/**
		 * Name of the requirement to overflow to.
		 * If empty, courses will be taken from the nested requirements.
		 */
		overflow?: string;

		/**
		 * The choices available to satisfy this requirement.
		 * If empty, requirement does not have choices.
		 *
		 * To mark all nested requirements as mandatory, do not specify the amount,
		 * or set it to the number of requirements.
		 */
		nested?: Requirement[];

		/**
		 * The amount of nested requirements needed to satisfy this requirement.
		 * If empty, all nested requirements are mandatory.
		 */
		amount?: number;

		/**
		 * If present, is a hook function that can modify the progress.
		 * Will return the modified progress, can store a message
		 * to be displayed in the progress, in the `hook` field.
		 *
		 * If empty, this has no effect.
		 */
		hook?: (semesters: Course[][], progress: Progress) => Progress;
	};

	type RequirementHeader = Omit<Requirement, 'courses' | 'nested' | 'hook'> & {
		courses?: string;
		nested?: RequirementHeader[];
		hook?: string;
	};

	type Progress = {
		name: string;

		/**
		 * English translation key for the requirement name.
		 */
		en: string;

		/**
		 * Hebrew translation key for the requirement name.
		 */
		he: string;

		/**
		 * The courses that satisfy this requirement.
		 * If empty, courses will be taken from the nested requirements.
		 */
		courses: {
			done: Course[];
			options: Course[];
		};

		/**
		 * The points required to satisfy this requirement.
		 * If empty, requirement does not require points.
		 */
		points: {
			done: number;
			required: number;
		};

		/**
		 * The number of courses required to satisfy this requirement.
		 * If empty, requirement does not require a specific number of courses.
		 */
		count: {
			done: number;
			required: number;
		};

		/**
		 * Name of the requirement to overflow to.
		 * If empty, courses will be taken from the nested requirements.
		 */
		overflow?: {
			target: string;
			type: 'points' | 'count';
			value: number;
		};

		/**
		 * The choices available to satisfy this requirement.
		 * If empty, requirement does not have choices.
		 *
		 * To mark all nested requirements as mandatory, do not specify the amount,
		 * or set it to the number of requirements.
		 */
		nested: {
			done: Progress[];
			options: Progress[];
		};

		/**
		 * The amount of nested requirements needed to satisfy this requirement.
		 * If empty, all nested requirements are mandatory.
		 */
		amount: {
			done: number;
			required: number;
		};

		/**
		 * If present, is the msg returned by the hook function.
		 *
		 * If empty, no hook was run.
		 */
		hook?: { he: string; en: string };
	};

	type Catalog = {
		degree: Degree;
		path?: string;
		i18n: I18N;
		recommended?: CourseCode[][];
		requirement: Requirement;
	};

	type UserDataV1 = {
		semesters: CourseCode[][];
		currentSemester: number;
		wishlist: CourseCode[];
		username?: string;
		degree?: Degree;
	};

	type UserDataV2 = {
		semesters: CourseCode[][];
		currentSemester: number;
		wishlist: CourseCode[];
		username?: string;
		degree?: Degree;
		path?: string;
	};

	type UserDataV3 = {
		exemptions: CourseCode[];
		semesters: CourseCode[][];
		currentSemester: number;
		wishlist: CourseCode[];
		degree?: Degree;
		path?: string;
	};

	type UserData = {
		exemptions: CourseCode[];
		semesters: CourseCode[][];
		currentSemester: number;
		wishlist: CourseCode[];
		degree?: Degree;
		path?: string;
	};

	type Catalogs = typeof catalogs;
	type Degree = NestedKeys<Catalogs>;

	// Plans and refreshed catalogs may contain codes absent from the bundled
	// snapshot. Keep those identifiers so missing courses can render placeholders.
	// Public course payloads are validated separately by publicDataSchema.
	type CourseCode = string;
	type CourseData = Record<CourseCode, Course>;
	type FullCourseData = Record<CourseCode, FullCourse>;

	type CourseConnections = {
		dependencies: CourseCode[][];
		adjacent: CourseCode[];
		exclusive: CourseCode[];
	};

	type Test = {
		year: number;
		monthIndex: number;
		day: number;
	};

	type StudyDays = {
		first: [Course, Date];
		next: [Course, number][];
	};

	type Course = {
		code: CourseCode;
		name?: string;
		points?: number;
		median?: number;
		connections?: CourseConnections;
		tests?: [Test, Test | null];
		secondRoundOnly?: Test;
		seasons?: CourseSeasons;
		current?: boolean;
	};

	type FullCourse = Course & {
		about?: string;
		faculty?: string;
	};

	type CourseSeasons =
		| ['Winter', 'Spring', 'Summer']
		| ['Winter', 'Spring']
		| ['Winter', 'Summer']
		| ['Spring', 'Summer']
		| ['Winter']
		| ['Spring']
		| ['Summer'];

	type ScheduleError = {
		dependencies: { course: Course; taken: boolean }[][];
		adjacencies: { course: Course; taken: boolean }[];
		exclusives: Course[];
		season?: number[];
	};

	type GetCourseData = (code: CourseCode) => Promise<Course>;
}

export {};
