<script lang="ts">
	import { trackFirstDegreeSelection } from '$lib/analytics';
	import { resolve } from '$app/paths';
	import { onMount, tick } from 'svelte';
	import { isStaging } from '$lib/deploymentEnvironment';
	import planitLogo from '$lib/assets/logo.webp';
	import { user, content, writeStorage, setUser } from '$lib/stores.svelte';

	import DegreeSection from './components/DegreeSection.svelte';
	import SemesterSection from './components/SemesterSection.svelte';
	import UploadSection from './components/UploadSection.svelte';

	import { signIn } from '$lib/firebase.svelte';
	import {
		signInErrorKind,
		type SignInErrorKind
	} from '$lib/pwa/sign-in-error';
	import { pwaMessages } from '$lib/pwa/messages';
	import CourseRow from '$lib/components/CourseRow.svelte';
	import CourseElement from '$lib/components/CourseElement.svelte';
	import AsyncButton from '$lib/components/AsyncButton.svelte';
	import Spinner from '$lib/components/Spinner.svelte';
	import googleLogo from '$lib/assets/google.svg';

	const { data: pageData } = $props();
	const { getCourseData, firebase, catalogs } = $derived(pageData);

	let signInError = $state<SignInErrorKind | undefined>();
	let signInHostname = $state('');
	async function onSignInWithGoogle() {
		signInError = undefined;
		signInHostname = location.hostname;
		try {
			await signIn(firebase);
		} catch (error) {
			signInError = signInErrorKind(error);
		}
	}

	const userDegree = $derived(user.d.degree);
	const userPath = $derived(user.d.path);

	async function onChange(
		newDegree: Degree,
		newPath?: string
	): Promise<boolean> {
		const hadDegree = user.d.degree !== undefined;
		setUser(
			await writeStorage({
				...user.d,
				degree: newDegree,
				path: newPath
			})
		);

		trackFirstDegreeSelection(hadDegree);
		return true;
	}

	const semesterChoice = $derived(user.d.currentSemester);
	const totalSemestersChoice = $derived(user.d.semesters.length);

	let currentUser = $derived(firebase.auth.currentUser);
	$effect(() => {
		const unsubscribe = firebase.auth.onAuthStateChanged(
			(u) => (currentUser = u)
		);

		return () => unsubscribe();
	});

	let buttonNamespace = $state('');

	const inviteHash = '#friend-invite-preview';
	let inviteOpened = $state(false);
	let inviteQr = $state('');
	let inviteQrError = $state(false);
	let friendsSection: HTMLElement;
	const inviteStrings = $derived(content.lang.settings.inviteQr);

	onMount(() => {
		if (!isStaging) return;
		const readInvite = async () => {
			inviteOpened = location.hash === inviteHash;
			if (!inviteOpened) return;
			await tick();
			friendsSection?.scrollIntoView({ block: 'start' });
		};
		void readInvite();
		window.addEventListener('hashchange', readInvite);
		return () => window.removeEventListener('hashchange', readInvite);
	});

	async function toggleInviteQr() {
		if (inviteQr) {
			inviteQr = '';
			return;
		}
		inviteQrError = false;
		try {
			const { toDataURL } = await import('qrcode');
			const invite = location.origin + resolve('/app/settings') + inviteHash;
			inviteQr = await toDataURL(invite, {
				errorCorrectionLevel: 'H',
				margin: 4,
				scale: 8
			});
		} catch {
			inviteQrError = true;
		}
	}
</script>

<div class="settings-page">
	<h1 class="sr-only">{content.lang.landing.settings.header}</h1>

	<section class="account-section">
		<div
			class="account-identity"
			class:guest-identity={currentUser?.displayName == null}
		>
			<h2>{currentUser?.displayName ?? content.lang.settings.guest}</h2>
		</div>
		{#if currentUser === null}
			<AsyncButton variant="secondary" onclick={onSignInWithGoogle}>
				<span class="account-action">
					<span>{content.lang.settings.signInWith}</span>
					<img
						src={googleLogo}
						loading="lazy"
						alt="Google Logo"
						class="h-5 w-5 shrink-0"
					/>
				</span>
			</AsyncButton>
		{:else}
			<AsyncButton
				variant="secondary"
				onclick={async () => await firebase.auth.signOut()}
				bind:buttonNamespace
				name="signout"
			>
				<span class="account-action">
					<span>{content.lang.settings.signOut}</span>
					<svg
						xmlns="http://www.w3.org/2000/svg"
						viewBox="0 0 24 24"
						class="h-5 w-5 shrink-0"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<path
							d="M15 3h5a2 2 0 012 2v14a2 2 0 01-2 2h-5M10 17l5-5-5-5M15 12H3"
						/>
					</svg>
				</span>
			</AsyncButton>
		{/if}
		{#if signInError}
			<p role="alert" class="sign-in-error" data-testid="sign-in-error">
				{pwaMessages[content.lang.lang].signInErrors[signInError]}
				{#if signInError === 'domain'}<span dir="ltr">{signInHostname}</span
					>{/if}
			</p>
		{/if}
	</section>

	{#await catalogs}
		<section class="loading-section">
			<h2 class="section-title">{content.lang.settings.degree}</h2>
			<div class="loading-state" role="status">
				<span class="h-5 w-5 shrink-0" aria-hidden="true"><Spinner /></span>
				<span>{content.lang.common.loading}</span>
			</div>
		</section>
	{:then catalogs}
		<DegreeSection
			{catalogs}
			{userDegree}
			{userPath}
			{onChange}
			onReset={() => {}}
			recommended={undefined}
			bind:buttonNamespace
		/>
	{/await}

	{#if userDegree !== undefined}
		<SemesterSection
			{semesterChoice}
			{totalSemestersChoice}
			bind:buttonNamespace
		/>
	{/if}
	{#if userDegree !== undefined && user.d.semesters.flat().length === 0}
		<UploadSection {getCourseData} bind:buttonNamespace />
	{/if}
	{#if user.d.exemptions.length > 0}
		<section class="exemptions-section">
			<h2 class="section-title">{content.lang.settings.exemptions}</h2>
			<CourseRow {getCourseData} courses={user.d.exemptions}>
				{#snippet children({ code, course })}
					<a class="block" href={resolve(`/app/course/${code}`)}>
						<CourseElement {code} {course} />
					</a>
				{/snippet}
			</CourseRow>
		</section>
	{/if}

	<section aria-labelledby="settings-friends" bind:this={friendsSection}>
		<h2 class="section-title" id="settings-friends">
			{content.lang.settings.friends}
		</h2>
		{#if isStaging && inviteOpened}
			<p class="text-sm" role="status">{inviteStrings.arrival}</p>
		{:else}
			<p class="text-sm text-content-secondary">
				{content.lang.settings.noFriends}
			</p>
		{/if}
		{#if isStaging}
			<div class="mt-2">
				<AsyncButton variant="secondary" onclick={toggleInviteQr}>
					{inviteQr ? inviteStrings.hide : inviteStrings.show}
				</AsyncButton>
			</div>
			{#if inviteQrError}
				<p class="mt-2 text-sm" role="alert">{inviteStrings.error}</p>
			{/if}
			{#if inviteQr}
				<figure class="mt-2 grid gap-1.5">
					<div class="invite-qr">
						<img
							src={inviteQr}
							alt={inviteStrings.alt}
							width="248"
							height="248"
						/>
						<span class="invite-qr-logo" aria-hidden="true">
							<img src={planitLogo} alt="" width="30" height="30" />
						</span>
					</div>
					<figcaption class="text-sm text-content-secondary">
						{inviteStrings.instructions}
					</figcaption>
				</figure>
			{/if}
		{/if}
	</section>
</div>

<style>
	.invite-qr {
		position: relative;
		inline-size: min(100%, 248px);
	}
	.invite-qr > img {
		display: block;
		inline-size: 100%;
		block-size: auto;
	}
	.invite-qr-logo {
		position: absolute;
		inset: 50% auto auto 50%;
		transform: translate(-50%, -50%);
		display: grid;
		place-items: center;
		inline-size: 16%;
		aspect-ratio: 1;
		padding: 2px;
		background: white;
		border-radius: 4px;
	}
	.invite-qr-logo img {
		inline-size: 100%;
		block-size: auto;
	}
	.settings-page {
		position: relative;
		display: grid;
		grid-template-columns: minmax(0.75rem, 1fr) minmax(0, 46.5rem) minmax(
				0.75rem,
				1fr
			);
		inline-size: 100%;
		padding-block: 0.625rem;
		row-gap: 0.875rem;
		text-align: start;
	}
	.settings-page > h1 {
		grid-column: 1 / -1;
		inset-block-start: 0;
		inset-inline-start: 0;
		margin: 0;
	}
	/* Keep forms locally inset while the exemptions scrollport reaches both edges. */
	.settings-page > :global(*) {
		grid-column: 2;
		max-inline-size: 46.5rem;
	}
	.settings-page > .exemptions-section {
		grid-column: 1 / -1;
		max-inline-size: none;
	}
	.exemptions-section .section-title {
		margin-inline: 0.75rem;
	}
	.loading-section,
	.exemptions-section {
		min-inline-size: 0;
		padding-block-start: 0.75rem;
	}
	.account-section {
		min-inline-size: 0;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.account-action {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.account-identity {
		flex: 1 1 auto;
		min-inline-size: 0;
	}
	.account-identity h2 {
		overflow-wrap: anywhere;
		font-size: 0.875rem;
		font-weight: 600;
	}
	.guest-identity h2 {
		white-space: nowrap;
	}
	.sign-in-error {
		flex-basis: 100%;
		overflow-wrap: anywhere;
		font-size: 0.875rem;
	}
	.section-title {
		margin-block-end: 0.5rem;
		font-size: 0.9375rem;
		font-weight: 600;
		line-height: 1.4;
	}
	.loading-state {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		color: rgb(var(--color-content-secondary));
		font-size: 0.875rem;
	}
</style>
