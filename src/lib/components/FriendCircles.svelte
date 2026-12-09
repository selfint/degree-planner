<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { withBase } from '$lib/deploymentPaths';
	import { isStaging, storageKey } from '$lib/deploymentEnvironment';
	import { content, user } from '$lib/stores.svelte';
	import { getScheduleError } from '$lib/schedule';
	import { getCourseExam } from '$lib/courseExams';
	import {
		acceptCircleShare,
		circleFragment,
		compareChoices,
		readCircleFragment,
		roomForSemester,
		type CircleRoom,
		type CircleShare
	} from '$lib/friendCircles';
	import AsyncButton from './AsyncButton.svelte';
	import Button from './Button.svelte';
	import FriendComparison from './FriendComparison.svelte';

	const {
		data,
		storyPreview
	}: {
		data: { courseData: Promise<CourseData>; getCourseData: GetCourseData };
		storyPreview?: true;
	} = $props();
	const he = $derived(content.lang.lang === 'he');
	const tr = (en: string, hebrew: string) => (he ? hebrew : en);
	const key = storageKey('friend-circles-v1');
	let rooms = $state<CircleRoom[]>([]);
	let selected = $state('');
	let person = $state('');
	let pending = $state<CircleShare>();
	let semester = $state<number>();
	let demo = $state(false);
	let error = $state('');
	let notice = $state('');
	let shareUrl = $state('');
	let check = $state<{ code: string; messages: string[] }>();
	let checkBusy = $state(false);
	let checkVersion = 0;
	const slot = $derived(
		semester ??
			Math.min(
				user.d.currentSemester + 1,
				Math.max(user.d.semesters.length - 1, 0)
			)
	);
	const semesterCourses = $derived(user.d.semesters[slot] ?? []);
	const semesterSlots = $derived(user.d.semesters.map((_, index) => index));
	const room = $derived(roomForSemester(rooms, slot, selected));
	const savedRooms = $derived(
		rooms.filter((item) => item.semester !== undefined)
	);
	const pendingRoom = $derived(
		pending && savedRooms.find((item) => item.circle.id === pending?.circle.id)
	);
	const canShare = $derived(user.persisted && semesterCourses.length > 0);

	function semesterName(index: number) {
		return (
			content.lang.common.seasons[index % 3] + ' ' + (Math.floor(index / 3) + 1)
		);
	}

	const demoId = '00000000-0000-4000-8000-000000000000';
	const demoRoom = $derived<CircleRoom>({
		circle: {
			id: demoId,
			title: tr('Demo circle', 'מעגל לדוגמה'),
			term: tr('Example semester', 'סמסטר לדוגמה')
		},
		friends: [
			{
				person: '00000000-0000-4000-8000-000000000001',
				name: tr('Dana', 'דנה'),
				updated: 1,
				courses: ['02340124', '02340141']
			},
			{
				person: '00000000-0000-4000-8000-000000000002',
				name: tr('Noa', 'נועה'),
				updated: 1,
				courses: ['02340124', '02340218']
			}
		]
	});
	const active = $derived(demo ? demoRoom : room);
	const own = $derived(demo ? ['02340141'] : semesterCourses);
	const comparison = $derived(compareChoices(own, active?.friends ?? []));

	function persist(next: CircleRoom[]) {
		localStorage.setItem(key, JSON.stringify({ person, rooms: next }));
		rooms = next;
	}
	function clearCheck() {
		checkVersion++;
		check = undefined;
		checkBusy = false;
		shareUrl = '';
		notice = '';
	}
	function readInvite() {
		if (!location.hash.startsWith('#circle=')) return;
		try {
			pending = readCircleFragment(location.hash);
			error = '';
		} catch {
			error = tr('Invalid share link.', 'קישור השיתוף אינו תקין.');
		}
	}
	onMount(() => {
		if (!isStaging || storyPreview) return;
		try {
			const saved = localStorage.getItem(key);
			if (saved) {
				const parsed = JSON.parse(saved) as {
					person: string;
					rooms: CircleRoom[];
				};
				person = parsed.person;
				rooms = parsed.rooms;
				const savedRoom = rooms.find((item) => item.semester !== undefined);
				selected = savedRoom?.circle.id ?? '';
				semester = savedRoom?.semester;
			} else person = crypto.randomUUID();
		} catch {
			error = tr(
				'Could not open saved circles.',
				'לא ניתן לפתוח את המעגלים השמורים.'
			);
			return;
		}
		readInvite();
		window.addEventListener('hashchange', readInvite);
		return () => window.removeEventListener('hashchange', readInvite);
	});
	function useInvite() {
		if (!pending) return;
		try {
			const localSemester = pendingRoom?.semester ?? slot;
			if (!semesterSlots.includes(localSemester)) return;
			persist(acceptCircleShare(rooms, pending, person, localSemester));
			semester = localSemester;
			selected = pending.circle.id;
			pending = undefined;
			history.replaceState(
				history.state,
				'',
				location.pathname + location.search
			);
			demo = false;
			clearCheck();
		} catch {
			error = tr('Could not add this circle.', 'לא ניתן להוסיף את המעגל.');
		}
	}
	async function share() {
		error = '';
		notice = '';
		shareUrl = '';
		if (!person) return;
		const circle = room?.circle ?? {
			id: crypto.randomUUID(),
			title: tr('Friends', 'חברים'),
			term: semesterName(slot)
		};
		const choice = canShare
			? {
					person,
					name: room?.own?.name ?? tr('Friend', 'חבר/ה'),
					updated: Math.max(Date.now(), (room?.own?.updated ?? 0) + 1),
					courses: [...new Set(semesterCourses)]
				}
			: undefined;
		let url: string;
		try {
			url =
				location.origin +
				withBase('/app/friends') +
				circleFragment({ circle, choice });
			const next = acceptCircleShare(rooms, { circle }, person, slot);
			persist(
				choice
					? next.map((item) =>
							item.circle.id === circle.id ? { ...item, own: choice } : item
						)
					: next
			);
			selected = circle.id;
		} catch {
			error = tr(
				'Could not create a link for this semester.',
				'לא ניתן ליצור קישור לסמסטר הזה.'
			);
			return;
		}
		try {
			await navigator.clipboard.writeText(url);
			notice = tr(
				'Link copied. Share a new link if your courses change.',
				'הקישור הועתק. אם הקורסים משתנים, שתפו קישור חדש.'
			);
		} catch {
			shareUrl = url;
		}
	}
	function examDay(exam: Test | null | undefined) {
		return exam ? `${exam.year}/${exam.monthIndex}/${exam.day}` : undefined;
	}
	async function tryCourse(code: string) {
		const request = ++checkVersion;
		checkBusy = true;
		check = undefined;
		try {
			const courses = await data.courseData;
			const course = courses[code];
			if (!course) {
				if (request === checkVersion)
					check = {
						code,
						messages: [
							tr(
								'Course details are not available in this catalog.',
								'פרטי הקורס אינם זמינים בקטלוג.'
							)
						]
					};
				return;
			}
			const comparisonSemester = demo ? 0 : slot;
			const semesters = demo ? [own] : user.d.semesters;
			const exemptions = demo ? [] : user.d.exemptions;
			const result = await getScheduleError(
				data.getCourseData,
				course,
				exemptions,
				semesters,
				comparisonSemester
			);
			const messages: string[] = [];
			if (result.dependencies.length)
				messages.push(
					tr(
						'Some prerequisites are missing from earlier semesters.',
						'חלק מדרישות הקדם חסרות בסמסטרים הקודמים.'
					)
				);
			if (result.adjacencies.length)
				messages.push(
					tr(
						'Check concurrent course requirements.',
						'יש לבדוק את דרישות הלימוד במקביל.'
					)
				);
			if (result.exclusives.length)
				messages.push(
					tr(
						'A mutually exclusive course is already in your plan.',
						'מקצוע ללא זיכוי נוסף כבר מופיע בתוכנית.'
					)
				);
			if (result.season?.length)
				messages.push(
					tr(
						'This semester is outside the course’s usual offering pattern.',
						'הסמסטר אינו תואם את דפוס ההיצע הרגיל של הקורס.'
					)
				);
			const rounds = [0, 1] as const;
			if (!demo && slot === user.d.currentSemester) {
				const exams = rounds
					.map((round) => examDay(getCourseExam(course, round)))
					.filter(Boolean);
				const clashes = semesterCourses.filter(
					(other) =>
						other !== code &&
						courses[other] &&
						rounds.some((round) => {
							const date = examDay(getCourseExam(courses[other], round));
							return date !== undefined && exams.includes(date);
						})
				);
				if (clashes.length)
					messages.push(
						tr('Same-day exam: ', 'בחינה באותו יום: ') +
							clashes.map((c) => courses[c].name ?? c).join(', ')
					);
				if (!exams.length)
					messages.push(
						tr(
							'No exam dates are published for this course.',
							'לא פורסמו מועדי בחינות לקורס זה.'
						)
					);
			} else
				messages.push(
					tr(
						'Exam clashes aren’t checked outside the current semester.',
						'התנגשויות בחינות נבדקות רק בסמסטר הנוכחי.'
					)
				);
			if (request === checkVersion) check = { code, messages };
		} catch {
			if (request === checkVersion)
				check = {
					code,
					messages: [
						tr(
							'Could not check the course. Try again.',
							'לא ניתן לבדוק את הקורס. אפשר לנסות שוב.'
						)
					]
				};
		} finally {
			if (request === checkVersion) checkBusy = false;
		}
	}
</script>

<div
	class="ui-page mx-auto grid max-w-4xl gap-4 text-content-primary"
	dir={content.lang.dir}
>
	{#if isStaging || storyPreview}
		<header class="flex flex-wrap items-center justify-between gap-2">
			<h1 class="text-base font-semibold">{tr('Friends', 'חברים')}</h1>
			<div class="flex flex-wrap items-center gap-2 text-sm">
				{#if demo}
					<Button
						variant="secondary"
						onclick={() => {
							demo = false;
							clearCheck();
						}}>{tr('Close demo', 'סגירת הדגמה')}</Button
					>
				{:else if !storyPreview && !pending}
					{#if savedRooms.length > 1}
						<select
							aria-label={tr('Circle', 'מעגל')}
							value={room?.circle.id ?? ''}
							onchange={(e) => {
								const chosen = savedRooms.find(
									(item) => item.circle.id === e.currentTarget.value
								);
								if (chosen) {
									selected = chosen.circle.id;
									semester = chosen.semester;
								}
								clearCheck();
							}}
						>
							{#if !room}<option value="" disabled
									>{tr('New circle', 'מעגל חדש')}</option
								>{/if}
							{#each savedRooms as item, index (item.circle.id)}
								<option value={item.circle.id}
									>{item.circle.term} · {index + 1}</option
								>
							{/each}
						</select>
					{/if}
					<select
						aria-label={tr('Semester', 'סמסטר')}
						value={slot}
						onchange={(e) => {
							semester = Number(e.currentTarget.value);
							clearCheck();
						}}
					>
						{#each semesterSlots as i (i)}
							<option value={i}>{semesterName(i)}</option>
						{/each}
					</select>
					<AsyncButton variant="primary" onclick={share} disabled={!person}>
						{canShare
							? tr('Share semester', 'שיתוף סמסטר')
							: tr('Copy invite', 'העתקת הזמנה')}
					</AsyncButton>
				{/if}
			</div>
		</header>
		{#if error}<p class="text-sm" role="alert">{error}</p>{/if}
		{#if notice}<p class="text-sm text-content-secondary" role="status">
				{notice}
			</p>{/if}
		{#if shareUrl}
			<input
				class="w-full rounded border border-border bg-card-primary p-2 text-sm"
				aria-label={tr('Share link', 'קישור לשיתוף')}
				readonly
				value={shareUrl}
				onfocus={(e) => e.currentTarget.select()}
			/>
		{/if}
		{#if pending}
			<div
				class="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2 text-sm"
			>
				<span>{pending.circle.term}</span>
				{#if !pendingRoom}
					<label class="flex flex-wrap items-center gap-2">
						{tr('Your semester', 'הסמסטר שלך')}
						<select
							value={slot}
							onchange={(e) => {
								semester = Number(e.currentTarget.value);
								clearCheck();
							}}
						>
							{#each semesterSlots as i (i)}
								<option value={i}>{semesterName(i)}</option>
							{/each}
						</select>
					</label>
				{/if}
				<Button variant="primary" onclick={useInvite}
					>{pending.choice
						? tr('Compare courses', 'השוואת קורסים')
						: tr('Join circle', 'הצטרפות למעגל')}</Button
				>
			</div>
		{/if}
		{#await data.courseData}
			<p class="text-sm text-content-secondary" role="status">
				{content.lang.common.loading}
			</p>
		{:then courses}
			<FriendComparison
				{comparison}
				{courses}
				mine={own}
				{he}
				onTry={tryCourse}
			/>
			{#if checkBusy}<p class="text-sm text-content-secondary" role="status">
					{content.lang.common.loading}
				</p>{/if}
			{#if check}
				<div class="border-t border-border pt-2 text-sm" role="status">
					<strong>{courses[check.code]?.name ?? check.code}</strong>
					{#if check.messages.length}
						<ul class="my-1 list-inside list-disc text-content-secondary">
							{#each check.messages as message (message)}<li>
									{message}
								</li>{/each}
						</ul>
					{:else}<p>
							{tr(
								'No conflicts found in the available data.',
								'לא נמצאו התנגשויות בנתונים הזמינים.'
							)}
						</p>{/if}
					<a
						class="underline"
						href={resolve(`/app/course/${encodeURIComponent(check.code)}`)}
						>{tr('Open course', 'פתיחת קורס')}</a
					>
				</div>
			{/if}
		{:catch}
			<p class="text-sm" role="alert">
				{tr('Could not load courses.', 'לא ניתן לטעון קורסים.')}
			</p>
		{/await}
		{#if !demo && !pending && !active?.friends.length}
			<div
				class="flex items-center justify-between gap-2 text-sm text-content-secondary"
			>
				<p>
					{tr(
						'Share a link to compare this semester.',
						'שתפו קישור כדי להשוות את הסמסטר.'
					)}
				</p>
				<button
					type="button"
					class="shrink-0 underline"
					onclick={() => {
						demo = true;
						clearCheck();
					}}>{tr('Try the demo', 'להדגמה')}</button
				>
			</div>
		{/if}
	{:else}
		<a href={resolve('/app/plan')}>{tr('Back to plan', 'חזרה לתוכנית')}</a>
	{/if}
</div>

<style>
	select {
		max-inline-size: 100%;
		min-block-size: 2.25rem;
		border: 1px solid rgb(var(--color-border));
		border-radius: var(--radius-card);
		background: rgb(var(--color-card-primary));
		padding-inline: 0.4rem;
	}
</style>
