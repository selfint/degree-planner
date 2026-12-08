<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import CourseElement from './CourseElement.svelte';
	import type { compareChoices } from '$lib/friendCircles';
	type Entry = ReturnType<typeof compareChoices>[number];
	type Props = {
		comparison: Entry[];
		courses: CourseData;
		mine?: readonly string[];
		he: boolean;
		onTry: (code: string) => void;
	};
	const { comparison, courses, mine = [], he, onTry }: Props = $props();
	const shared = $derived(comparison.filter((item) => item.shared));
	const theirs = $derived(comparison.filter((item) => !item.shared));
	const yours = $derived(
		mine
			.filter((code) => !shared.some((item) => item.code === code))
			.map((code) => ({ code, names: [], shared: false }))
	);
</script>

{#snippet row(title: string, entries: Entry[], tryCourse = false)}
	<section class="grid gap-1.5 border-t border-border pt-2">
		<h2 class="text-sm font-medium">{title}</h2>
		<ul class="course-grid" aria-label={title}>
			{#each entries as item (item.code)}
				<li class="min-w-0">
					<CourseElement
						code={item.code}
						course={courses[item.code] ?? { code: item.code }}
						onOpen={() => {
							if (tryCourse) onTry(item.code);
							else
								void goto(
									resolve(`/app/course/${encodeURIComponent(item.code)}`)
								);
						}}
					/>
				</li>
			{/each}
		</ul>
	</section>
{/snippet}
{#if shared.length}{@render row(he ? 'לומדים יחד' : 'Together', shared)}{/if}
{#if theirs.length}
	{@render row(he ? 'הקורסים של החברים' : 'Friends’ courses', theirs, true)}
	<p class="text-xs text-content-secondary">
		{he
			? 'לחצו על קורס כדי לבדוק התאמה לתוכנית.'
			: 'Tap a course to check whether it fits your plan.'}
	</p>
{/if}
{#if yours.length}{@render row(he ? 'הקורסים שלי' : 'My courses', yours)}{/if}

<style>
	.course-grid {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	@media (max-width: 35rem) {
		.course-grid {
			display: grid;
			grid-template-columns: repeat(3, minmax(0, 1fr));
			gap: 0.375rem;
		}
		.course-grid :global(.course-card),
		.course-grid :global(.course-width) {
			inline-size: 100%;
			min-inline-size: 0;
			max-inline-size: none;
		}
	}
</style>
