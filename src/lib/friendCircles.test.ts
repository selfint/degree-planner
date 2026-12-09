import { describe, expect, it } from 'vitest';
import {
	acceptCircleShare,
	circleFragment,
	compareChoices,
	readCircleFragment,
	roomForSemester
} from './friendCircles';

const circle = {
	id: '00000000-0000-4000-8000-000000000000',
	title: 'חברים',
	term: 'Spring'
};
const person = '00000000-0000-4000-8000-000000000001';
const visitor = '00000000-0000-4000-8000-000000000002';
const choice = { person, name: 'Dana', courses: ['02340124'], updated: 2 };
describe('semester circle links', () => {
	it('shares only the invite or selected course codes and alias', () => {
		expect(readCircleFragment(circleFragment({ circle }))).toEqual({ circle });
		const extended = {
			...choice,
			transcript: 'private',
			uid: 'private',
			grades: [95]
		};
		const hash = circleFragment({ circle, choice: extended });
		expect(hash).not.toContain('private');
		expect(readCircleFragment(hash)).toEqual({ circle, choice });
	});
	it('rejects invalid or oversized payloads', () => {
		expect(() => readCircleFragment('#circle=' + 'a'.repeat(4000))).toThrow();
		expect(() =>
			circleFragment({ circle, choice: { ...choice, courses: ['fake'] } })
		).toThrow();
	});
	it('imports only the latest shared choices and ignores a link from this browser', () => {
		const joined = acceptCircleShare([], { circle, choice }, visitor);
		expect(
			acceptCircleShare(
				joined,
				{ circle, choice: { ...choice, updated: 1, courses: [] } },
				visitor
			)
		).toEqual(joined);
		expect(
			acceptCircleShare([], { circle, choice }, person)[0].friends
		).toEqual([]);
		expect(
			acceptCircleShare(
				joined,
				{ circle, choice: { ...choice, updated: 3, courses: [] } },
				visitor
			)[0].friends[0].courses
		).toEqual([]);
	});
	it('keeps shared semesters separate while each student uses their own plan slot', () => {
		const spring = {
			...circle,
			id: '00000000-0000-4000-8000-000000000003',
			term: 'Spring 2'
		};
		const winter = { ...circle, term: 'Winter 2' };
		const sender = acceptCircleShare([], { circle: winter }, person, 3);
		expect(roomForSemester(sender, 4, winter.id)).toBeUndefined();
		const both = acceptCircleShare(sender, { circle: spring }, person, 4);
		expect(roomForSemester(both, 3, spring.id)?.circle).toEqual(winter);
		expect(roomForSemester(both, 4, winter.id)?.circle).toEqual(spring);
		const winterImport = acceptCircleShare(
			[],
			{ circle: winter, choice },
			visitor,
			0
		);
		const springShare = readCircleFragment(
			circleFragment({
				circle: spring,
				choice: { ...choice, updated: 3, courses: ['02340141'] }
			})
		);
		const imports = acceptCircleShare(winterImport, springShare, visitor, 1);
		expect(imports[0]).toEqual(winterImport[0]);
		expect(imports[1]).toMatchObject({
			semester: 1,
			friends: [{ courses: ['02340141'] }]
		});
		expect(
			acceptCircleShare(imports, { circle: winter, choice }, visitor, 1)[0]
				.semester
		).toBe(0);
		expect(() =>
			acceptCircleShare(
				imports,
				{ circle: { ...winter, term: spring.term }, choice },
				visitor,
				1
			)
		).toThrow();
	});
	it('shows overlaps ahead of friends-only courses', () => {
		expect(
			compareChoices(
				['02340124'],
				[{ ...choice, courses: ['00000001', '02340124'] }]
			)
		).toEqual([
			{ code: '02340124', names: ['Dana'], shared: true },
			{ code: '00000001', names: ['Dana'], shared: false }
		]);
	});
});
