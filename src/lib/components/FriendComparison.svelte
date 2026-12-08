<script lang="ts">
	import type { compareChoices } from '$lib/friendCircles';
	type Props = {
		comparison: ReturnType<typeof compareChoices>;
		courses: CourseData;
		he: boolean;
		onTry: (code: string) => void;
	};
	const { comparison, courses, he, onTry }: Props = $props();
</script>

<h3>{he ? 'השוואת קורסים' : 'Course comparison'}</h3>
{#if comparison.length}
	<ul>
		{#each comparison as item (item.code)}
			<li>
				<div>
					<strong>{courses[item.code]?.name ?? item.code}</strong>
					<p class="who">{item.names.join(', ')}</p>
				</div>
				{#if item.shared}
					<span>{he ? 'גם בתוכנית שלך' : 'In your plan too'}</span>
				{:else}
					<button type="button" onclick={() => onTry(item.code)}
						>{he ? 'בדיקה בתוכנית שלי' : 'Try in my plan'}</button
					>
				{/if}
			</li>
		{/each}
	</ul>
{:else}
	<p>
		{he ? 'עדיין לא נוספו בחירות של חברים.' : 'No friends’ choices added yet.'}
	</p>
{/if}

<style>
	h3 {
		font-weight: 600;
	}
	ul {
		display: grid;
		gap: 0.4rem;
	}
	li {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 0.4rem;
		border: 1px solid rgb(var(--color-border));
		border-radius: 0.4rem;
		padding: 0.5rem 0.65rem;
	}
	.who,
	span {
		color: rgb(var(--color-content-secondary));
		font-size: 0.875rem;
		overflow-wrap: anywhere;
	}
	button {
		min-block-size: 2.25rem;
		border: 1px solid rgb(var(--color-border));
		border-radius: 0.35rem;
		padding: 0.25rem 0.55rem;
	}
</style>
