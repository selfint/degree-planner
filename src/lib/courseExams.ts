export function getCourseExam(course: Course, round: 0 | 1) {
	return (
		course.tests?.[round] ?? (round === 1 ? course.secondRoundOnly : undefined)
	);
}

export function hasCourseExam(course: Course): boolean {
	return getCourseExam(course, 0) != null || getCourseExam(course, 1) != null;
}
