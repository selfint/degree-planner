<script lang="ts">
	import { hasCourseExam } from '$lib/courseExams';
	import { keyedItems } from '$lib/keyedItems';
	import { generateColor } from '$lib/colors';
	import { content } from '$lib/stores.svelte';

	type Props = {
		scheduleError: ScheduleError;
	};

	let { scheduleError }: Props = $props();
</script>

{#if scheduleError.season !== undefined}
	<div class="warning-section items-baseline">
		<h2 class="mb-1 text-start text-xs font-semibold text-content-primary">
			{content.lang.common.semester}
		</h2>
		<div class="flex w-full flex-row justify-start">
			{#each keyedItems(scheduleError.season, (season) => season) as { key, value: season } (key)}
				<p class="me-2 text-start text-xs text-content-secondary">
					{content.lang.common.seasons[season]}
				</p>
			{/each}
		</div>
	</div>
{/if}
{#if scheduleError.dependencies.length > 0}
	<div class="warning-section">
		<h2 class="mb-1 text-start text-xs font-semibold text-content-primary">
			{content.lang.common.dependencies}
		</h2>
		<div class="mb-0 gap-y-2 text-start text-xs">
			{#each keyedItems( scheduleError.dependencies, (group) => JSON.stringify(group.map(({ course }) => course.code)) ) as { key, value: group }, i (key)}
				{#if i !== 0}
					<p class="w-full text-center text-content-secondary">
						{content.lang.common.or}
					</p>
				{/if}
				<div>
					{#each keyedItems(group, ({ course }) => course.code) as { key, value: { course: dep, taken } } (key)}
						<div class="mb-1 flex flex-row justify-start text-content-primary">
							<div
								style="background: {generateColor(dep.code)}"
								class="me-1.5 mt-1 h-2 w-2 min-w-2 {hasCourseExam(dep)
									? 'rounded-full'
									: ''}"
							></div>
							<div class="flex flex-row flex-wrap gap-x-1 overflow-hidden">
								<div class="truncate">
									<span dir="rtl">
										{#if taken}
											<span class="line-through">
												{dep.name}
											</span>
										{:else}
											<span>
												{dep.name}
											</span>
										{/if}
									</span>
								</div>
								<span class="flex-nowrap tabular-nums text-content-secondary">
									{dep.code}
								</span>
							</div>
						</div>
					{/each}
				</div>
			{/each}
		</div>
	</div>
{/if}

{#if scheduleError.adjacencies.length > 0}
	<div class="warning-section">
		<h2 class="mb-1 text-start text-xs font-semibold text-content-primary">
			{content.lang.common.adjacencies}
		</h2>
		<div class="space-y-1 text-start text-xs">
			{#each keyedItems(scheduleError.adjacencies, ({ course }) => course.code) as { key, value: { course: adj, taken } } (key)}
				<div class="text-content-primary">
					<div class="flex flex-row justify-between">
						<div>
							{#if taken}
								<span dir="rtl" class="line-through">
									{adj.name}
								</span>
							{:else}
								<span dir="rtl">
									{adj.name}
								</span>
							{/if}
							<span class="text-content-secondary">
								{adj.code}
							</span>
						</div>
						<div
							style="background: {generateColor(adj.code)}"
							class="ms-1.5 mt-1 h-2 w-2 min-w-2 {hasCourseExam(adj)
								? 'rounded-full'
								: ''}"
						></div>
					</div>
				</div>
			{/each}
		</div>
	</div>
{/if}

{#if scheduleError.exclusives.length > 0}
	<div class="warning-section">
		<h2 class="mb-1 text-start text-xs font-semibold text-content-primary">
			{content.lang.common.exclusives}
		</h2>
		<div class="space-y-1 text-start text-xs">
			{#each keyedItems(scheduleError.exclusives, (course) => course.code) as { key, value: course } (key)}
				<div class="text-content-primary">
					<div class="flex flex-row justify-between">
						<div>
							<span dir="rtl">
								{course.name}
							</span>
							<span class="text-content-secondary">
								{course.code}
							</span>
						</div>
						<div
							style="background: {generateColor(course.code)}"
							class="ms-1.5 mt-1 h-2 w-2 min-w-2 {hasCourseExam(course)
								? 'rounded-full'
								: ''}"
						></div>
					</div>
				</div>
			{/each}
		</div>
	</div>
{/if}

<style>
	.warning-section {
		padding: 0.625rem;
		line-height: 1.5;
	}
	.warning-section + .warning-section {
		border-block-start: 0.0625rem solid rgb(var(--color-border));
	}
</style>
