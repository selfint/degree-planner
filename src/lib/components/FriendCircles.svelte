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
		type CircleRoom,
		type CircleShare
	} from '$lib/friendCircles';
	import FriendComparison from '$lib/components/FriendComparison.svelte';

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
	let pasted = $state('');
	let title = $state('');
	let term = $state('');
	let alias = $state('');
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
	const room = $derived(rooms.find((item) => item.circle.id === selected));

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
				selected = rooms[0]?.circle.id ?? '';
			} else person = crypto.randomUUID();
			if (location.hash.startsWith('#circle='))
				pending = readCircleFragment(location.hash);
		} catch {
			error = tr(
				'This link or the saved circles could not be opened.',
				'לא ניתן לפתוח את הקישור או את המעגלים השמורים.'
			);
		}
		const changed = () => {
			if (!location.hash.startsWith('#circle=')) return;
			try {
				pending = readCircleFragment(location.hash);
				error = '';
			} catch {
				error = tr('This circle link is invalid.', 'קישור המעגל אינו תקין.');
			}
		};
		window.addEventListener('hashchange', changed);
		return () => window.removeEventListener('hashchange', changed);
	});
	function previewLink(event: SubmitEvent) {
		event.preventDefault();
		error = '';
		try {
			pending = readCircleFragment(new URL(pasted).hash);
			pasted = '';
		} catch {
			error = tr('This circle link is invalid.', 'קישור המעגל אינו תקין.');
		}
	}
	function useInvite() {
		if (!pending) return;
		try {
			persist(acceptCircleShare(rooms, pending, person));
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
			error = tr(
				'Could not add this circle to this browser.',
				'לא ניתן להוסיף את המעגל בדפדפן זה.'
			);
		}
	}
	function create(event: SubmitEvent) {
		event.preventDefault();
		error = '';
		const circle = {
			id: crypto.randomUUID(),
			title: title.trim(),
			term: term.trim()
		};
		try {
			circleFragment({ circle });
			persist(acceptCircleShare(rooms, { circle }, person));
			selected = circle.id;
			title = '';
			term = '';
			demo = false;
			clearCheck();
		} catch {
			error = tr(
				'Enter a circle name and a semester.',
				'יש להזין שם למעגל וסמסטר.'
			);
		}
	}
	async function copy(share: CircleShare) {
		error = '';
		notice = '';
		shareUrl =
			location.origin + withBase('/app/friends') + circleFragment(share);
		try {
			await navigator.clipboard.writeText(shareUrl);
			notice = tr('Link copied.', 'הקישור הועתק.');
		} catch {
			notice = tr(
				'Select and copy the link below.',
				'אפשר לסמן ולהעתיק את הקישור כאן.'
			);
		}
	}
	async function publish(event: SubmitEvent) {
		event.preventDefault();
		if (!room || !user.persisted) return;
		const current = room;
		const choice = {
			person,
			name: alias.trim(),
			updated: Math.max(Date.now(), (current.own?.updated ?? 0) + 1),
			courses: [...new Set(semesterCourses)]
		};
		try {
			circleFragment({ circle: current.circle, choice });
			persist(
				rooms.map((item) =>
					item.circle.id === current.circle.id ? { ...item, own: choice } : item
				)
			);
			await copy({ circle: current.circle, choice });
		} catch {
			error = tr(
				'Enter a display name and share at most 24 courses.',
				'יש להזין שם לתצוגה ולשתף עד 24 קורסים.'
			);
		}
	}
	function selectRoom(value: string) {
		selected = value;
		demo = false;
		alias = rooms.find((r) => r.circle.id === value)?.own?.name ?? '';
		clearCheck();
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

<div class="ui-page friends" dir={content.lang.dir}>
	{#if !isStaging && !storyPreview}
		<h1>
			{tr(
				'Friend circles are not available yet',
				'מעגלי חברים עדיין לא זמינים'
			)}
		</h1>
		<a href={resolve('/app/plan')}>{tr('Back to plan', 'חזרה לתוכנית')}</a>
	{:else}
		<header>
			<h1>{tr('Plan with friends', 'תכנון עם חברים')}</h1>
			<p>
				{tr(
					'Compare what you’re taking together. Your own plan stays separate.',
					'השוו מה אתם מתכננים לקחת יחד. התוכניות האישיות נשארות נפרדות.'
				)}
			</p>
		</header>
		{#if error}<p role="alert">{error}</p>{/if}
		{#if pending}
			<section class="panel">
				<h2>{pending.circle.title} · {pending.circle.term}</h2>
				<p>
					{pending.choice
						? tr('Add choices from ', 'הוספת בחירות מאת ') + pending.choice.name
						: tr(
								'You’ve been invited to this circle.',
								'קיבלת הזמנה למעגל הזה.'
							)}
				</p>
				<button class="primary" onclick={useInvite}
					>{tr('Add to my circles', 'הוספה למעגלים שלי')}</button
				>
			</section>
		{/if}
		<div class="tools">
			{#if rooms.length}
				<label
					>{tr('My circles', 'המעגלים שלי')}
					<select
						value={selected}
						onchange={(e) => selectRoom(e.currentTarget.value)}
					>
						{#each rooms as item (item.circle.id)}
							<option value={item.circle.id}
								>{item.circle.title} · {item.circle.term}</option
							>
						{/each}
					</select>
				</label>
			{/if}
			<button
				onclick={() => {
					demo = !demo;
					clearCheck();
				}}
				>{demo
					? tr('Close demo', 'סגירת הדגמה')
					: tr('Try the demo', 'התנסות בהדגמה')}</button
			>
		</div>
		{#if active}
			<section class="panel">
				<h2>{active.circle.title} · {active.circle.term}</h2>
				{#if !demo && room}
					<p>
						{tr(
							'This preview uses links. Send a new link when your courses change. Anyone with a choices link can read those choices.',
							'הגרסה הזו משתמשת בקישורים. כשהקורסים משתנים, שלחו קישור חדש. כל מי שיש לו קישור לבחירות יכול לקרוא אותן.'
						)}
					</p>
					<button onclick={() => room && copy({ circle: room.circle })}
						>{tr('Copy invite link', 'העתקת קישור להזמנה')}</button
					>
					<form class="tools" onsubmit={publish}>
						<label
							>{tr('Semester in my plan', 'סמסטר בתוכנית שלי')}
							<select
								value={slot}
								onchange={(e) => {
									semester = Number(e.currentTarget.value);
									clearCheck();
								}}
							>
								{#each user.d.semesters as courses, i (i)}
									<option value={i}
										>{tr('Semester', 'סמסטר')}
										{i + 1} ({courses.length})</option
									>
								{/each}
							</select>
						</label>
						<label
							>{tr('Name to share', 'שם לשיתוף')}<input
								required
								maxlength="32"
								bind:value={alias}
								placeholder={room.own?.name ?? ''}
							/></label
						>
						<button class="primary" disabled={!user.persisted}
							>{tr('Copy my choices link', 'העתקת קישור לבחירות שלי')}</button
						>
					</form>
					{#if !user.persisted}
						<p>
							{tr(
								'Save your plan first to share a semester.',
								'יש לשמור את התוכנית לפני שיתוף סמסטר.'
							)}
						</p>
					{/if}
				{/if}
				{#if shareUrl}
					<label
						>{tr('Share link', 'קישור לשיתוף')}<input
							readonly
							value={shareUrl}
							onfocus={(e) => e.currentTarget.select()}
						/></label
					>
					<p role="status">{notice}</p>
				{/if}
				{#await data.courseData}
					<p role="status">
						{tr('Loading course names…', 'טוען שמות קורסים…')}
					</p>
				{:then courses}
					<FriendComparison {comparison} {courses} {he} onTry={tryCourse} />
					{#if checkBusy}<p role="status">{tr('Checking…', 'בודק…')}</p>{/if}
					{#if check}
						<div class="check" role="status">
							<strong>{courses[check.code]?.name ?? check.code}</strong>
							{#if check.messages.length}
								<ul>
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
							<a href={resolve(`/app/course/${encodeURIComponent(check.code)}`)}
								>{tr('Open course', 'פתיחת קורס')}</a
							>
							<p>
								{tr(
									'Nothing was added to your plan.',
									'לא נוספו קורסים לתוכנית שלך.'
								)}
							</p>
						</div>
					{/if}
				{:catch}
					<p role="alert">
						{tr(
							'The course catalog could not be loaded.',
							'לא ניתן לטעון את קטלוג הקורסים.'
						)}
					</p>
				{/await}
			</section>
		{/if}
		{#if !storyPreview}<div class="panels">
				<form class="panel" onsubmit={create}>
					<h2>{tr('Create a circle', 'יצירת מעגל')}</h2>
					<label
						>{tr('Circle name', 'שם המעגל')}<input
							required
							maxlength="48"
							bind:value={title}
						/></label
					>
					<label
						>{tr('Semester name', 'שם הסמסטר')}<input
							required
							maxlength="32"
							bind:value={term}
							placeholder={tr('e.g. Spring 2027', 'למשל אביב 2027')}
						/></label
					>
					<button class="primary">{tr('Create circle', 'יצירת מעגל')}</button>
				</form>
				<form class="panel" onsubmit={previewLink}>
					<h2>{tr('Join or import choices', 'הצטרפות או ייבוא בחירות')}</h2>
					<label
						>{tr('Circle link', 'קישור למעגל')}<input
							required
							type="url"
							maxlength="4000"
							bind:value={pasted}
						/></label
					>
					<button>{tr('Open link', 'פתיחת קישור')}</button>
				</form>
			</div>{/if}
	{/if}
</div>

<style>
	.friends {
		display: grid;
		gap: 1rem;
		max-inline-size: 56rem;
		margin-inline: auto;
	}
	h1 {
		font-weight: 650;
		font-size: 1.65rem;
	}
	h2 {
		font-weight: 600;
		font-size: 1.1rem;
	}
	p {
		color: rgb(var(--color-content-secondary));
	}
	.panels {
		display: grid;
		gap: 0.75rem;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr));
	}
	.panel {
		display: grid;
		gap: 0.75rem;
		border: 1px solid rgb(var(--color-border));
		border-radius: 0.65rem;
		padding: 1rem;
		min-inline-size: 0;
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		gap: 0.65rem;
	}
	label {
		display: grid;
		gap: 0.25rem;
		font-size: 0.875rem;
		min-inline-size: 0;
	}
	button,
	input,
	select {
		min-block-size: 2.5rem;
		padding: 0.4rem 0.65rem;
		border: 1px solid rgb(var(--color-border));
		border-radius: 0.4rem;
		background: rgb(var(--color-card-primary));
		color: rgb(var(--color-content-primary));
		max-inline-size: 100%;
	}
	input,
	select {
		inline-size: 100%;
	}
	button {
		justify-self: start;
	}
	button:disabled {
		opacity: 0.55;
	}
	.primary {
		border-color: rgb(var(--color-accent-primary));
	}
	.check {
		border-inline-start: 0.2rem solid rgb(var(--color-accent-primary));
		padding-inline-start: 0.75rem;
	}
	.check ul {
		list-style: disc inside;
		margin-block: 0.3rem;
	}
	a {
		text-decoration: underline;
	}
</style>
