// Only this explicit, bounded snapshot crosses the share-link boundary.
export type Circle = { id: string; title: string; term: string };
export type Choice = {
	person: string;
	name: string;
	updated: number;
	courses: string[];
};
export type CircleShare = { circle: Circle; choice?: Choice };
export type CircleRoom = {
	circle: Circle;
	semester?: number; // Local plan slot. Students need not be in the same year.
	own?: Choice;
	friends: Choice[];
};

export function roomForSemester(
	rooms: CircleRoom[],
	semester: number,
	selected: string
): CircleRoom | undefined {
	const matching = rooms.filter((room) => room.semester === semester);
	return matching.find((room) => room.circle.id === selected) ?? matching[0];
}

const id = (value: unknown): value is string =>
	typeof value === 'string' &&
	/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/.test(value);
const label = (value: unknown, max: number): value is string =>
	typeof value === 'string' &&
	value.trim() === value &&
	value.length > 0 &&
	value.length <= max &&
	![...value].some(
		(char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127
	) &&
	!/[\u202a-\u202e\u2066-\u2069]/u.test(value);

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function decodeShare(value: unknown): CircleShare {
	if (!isRecord(value) || value.v !== 1 || !isRecord(value.circle))
		throw new Error('Invalid circle link');
	const { id: key, title, term } = value.circle;
	if (!id(key) || !label(title, 48) || !label(term, 32))
		throw new Error('Invalid circle');
	const circle = { id: key, title, term };
	if (value.choice === undefined) return { circle };
	if (!isRecord(value.choice)) throw new Error('Invalid course choices');
	const { person, name, updated, courses } = value.choice;
	if (
		!id(person) ||
		!label(name, 32) ||
		typeof updated !== 'number' ||
		!Number.isSafeInteger(updated) ||
		updated < 0 ||
		!Array.isArray(courses) ||
		courses.length > 24 ||
		!courses.every(
			(code) => typeof code === 'string' && /^\d{8}$/.test(code)
		) ||
		new Set(courses).size !== courses.length
	)
		throw new Error('Invalid course choices');
	return { circle, choice: { person, name, updated, courses: [...courses] } };
}

export function circleFragment(share: CircleShare): string {
	const clean = decodeShare({ v: 1, ...share });
	return '#circle=' + encodeURIComponent(JSON.stringify({ v: 1, ...clean }));
}

export function readCircleFragment(hash: string): CircleShare {
	if (!hash.startsWith('#circle=') || hash.length > 3500)
		throw new Error('Invalid circle link');
	return decodeShare(
		JSON.parse(decodeURIComponent(hash.slice('#circle='.length)))
	);
}

export function acceptCircleShare(
	rooms: CircleRoom[],
	share: CircleShare,
	ownId: string,
	semester?: number
): CircleRoom[] {
	const room = rooms.find((item) => item.circle.id === share.circle.id) ?? {
		circle: share.circle,
		friends: []
	};
	const choice = share.choice;
	let friends = room.friends;
	if (choice && choice.person !== ownId) {
		const previous = friends.find((friend) => friend.person === choice.person);
		if (!previous && friends.length >= 24)
			throw new Error('Too many participants');
		if (!previous || previous.updated < choice.updated) {
			friends = [
				...friends.filter((friend) => friend.person !== choice.person),
				choice
			];
		}
	}
	if (room.circle.term !== share.circle.term)
		throw new Error('The circle is for a different semester');
	const updated = {
		...room,
		...(room.semester === undefined && semester !== undefined
			? { semester }
			: {}),
		friends
	};
	return rooms.includes(room)
		? rooms.map((item) => (item === room ? updated : item))
		: [...rooms, updated];
}

export function compareChoices(
	mine: readonly string[],
	friends: readonly Choice[]
) {
	const choices = new Map<string, string[]>();
	for (const friend of friends) {
		for (const code of new Set(friend.courses)) {
			const names = choices.get(code) ?? [];
			choices.set(code, [...names, friend.name]);
		}
	}
	return [...choices]
		.map(([code, names]) => ({ code, names, shared: mine.includes(code) }))
		.sort(
			(a, b) =>
				Number(b.shared) - Number(a.shared) ||
				b.names.length - a.names.length ||
				a.code.localeCompare(b.code)
		);
}
