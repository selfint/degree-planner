<script lang="ts">
	import { resolve } from '$app/paths';
	import { getContext, onMount, tick } from 'svelte';
	import { OWN_PLAN_DISPLAY_READY } from '$lib/ownSavedPlanView';
	import type { User } from 'firebase/auth';
	import type { Firestore } from 'firebase/firestore';
	import {
		findFriendInvite,
		friendCodeFromHash,
		getOrCreateFriendCode,
		parseFriendCode,
		sendFriendRequest,
		respondToFriendRequest,
		watchFriendRequests,
		type FriendInvite,
		type FriendRequest
	} from '$lib/friends';
	import { content } from '$lib/stores.svelte';
	import planitLogo from '$lib/assets/logo.webp';
	import Button from '$lib/components/Button.svelte';
	import AsyncButton from '$lib/components/AsyncButton.svelte';
	import Spinner from '$lib/components/Spinner.svelte';

	const { account, firestore }: { account: User | null; firestore: Firestore } =
		$props();
	const labels = $derived(content.lang.settings);
	const inviteStrings = $derived(labels.inviteQr);
	let friendsSection: HTMLElement;
	let inviteDialog = $state<HTMLDialogElement>();
	let inviteQr = $state('');
	let inviteQrError = $state(false);
	let generating = false;
	let ownCode = $state('');
	let showAdd = $state(false);
	let enteredCode = $state('');
	let target = $state<FriendInvite>();
	let connectionList = $state<FriendRequest[]>();
	let connectionError = $state(false);
	let notice = $state<'invalid' | 'notFound' | 'self' | 'unavailable'>();
	let inviteSent = $state(false);
	let lookupSequence = 0;

	const incoming = $derived(
		connectionList?.filter(
			(request) => request.to === account?.uid && request.status === 'pending'
		) ?? []
	);
	const outgoing = $derived(
		connectionList?.filter(
			(request) => request.from === account?.uid && request.status === 'pending'
		) ?? []
	);
	const friends = $derived(
		connectionList?.filter((request) => request.status === 'accepted') ?? []
	);
	const existing = $derived(
		target &&
			connectionList?.find(
				(request) => request.to === target?.uid || request.from === target?.uid
			)
	);

	$effect(() => {
		if (!account) return;
		return watchFriendRequests(
			firestore,
			account.uid,
			(requests) => {
				connectionError = false;
				connectionList = requests;
			},
			() => {
				connectionError = true;
			}
		);
	});

	const displayReady =
		getContext<() => boolean>(OWN_PLAN_DISPLAY_READY) ?? (() => true);
	let linkHash = $state('');
	let handledHash = '';
	onMount(() => {
		const readLink = () => {
			linkHash = location.hash;
		};
		readLink();
		window.addEventListener('hashchange', readLink);
		return () => window.removeEventListener('hashchange', readLink);
	});

	$effect(() => {
		const hash = linkHash;
		const isPersonalInvite = hash.startsWith('#friend=');
		if (
			!isPersonalInvite &&
			hash !== '#settings-friends' &&
			hash !== '#friend-invite-preview'
		) {
			handledHash = hash;
			return;
		}
		if (hash === handledHash || !displayReady()) return;
		const isSignedIn = account !== null;
		let current = true;
		void (async () => {
			if (isPersonalInvite) {
				showAdd = true;
				const code = friendCodeFromHash(hash) ?? '';
				enteredCode = code;
				if (isSignedIn) await lookupInvite(code);
			}
			// Settings is hidden during account loading. Scroll only when its destination can render.
			await tick();
			if (!current) return;
			handledHash = hash;
			const destination =
				isPersonalInvite && !isSignedIn
					? document.getElementById('settings-account')
					: friendsSection;
			destination?.scrollIntoView({ block: 'start' });
		})();
		return () => {
			current = false;
		};
	});

	async function showInviteQr() {
		if (!account || !inviteDialog) return;
		inviteDialog.showModal();
		if (inviteQr || generating) return;
		inviteQrError = false;
		generating = true;
		try {
			const [{ toDataURL }, code] = await Promise.all([
				import('qrcode'),
				getOrCreateFriendCode(firestore, account)
			]);
			ownCode = code;
			const invite =
				location.origin + resolve('/app/settings') + '#friend=' + code;
			inviteQr = await toDataURL(invite, {
				errorCorrectionLevel: 'H',
				margin: 4,
				scale: 8
			});
		} catch {
			inviteQrError = true;
		} finally {
			generating = false;
		}
	}

	async function lookupInvite(input: string) {
		const version = ++lookupSequence;
		notice = undefined;
		target = undefined;
		inviteSent = false;
		const code = parseFriendCode(input);
		if (!code) {
			notice = 'invalid';
			return;
		}
		try {
			const result = await findFriendInvite(firestore, code);
			if (version !== lookupSequence) return;
			if (!result) notice = 'notFound';
			else if (result.uid === account?.uid) notice = 'self';
			else target = result;
		} catch {
			if (version === lookupSequence) notice = 'unavailable';
		}
	}

	async function sendRequest() {
		if (!account || !target) return;
		const version = lookupSequence;
		notice = undefined;
		try {
			await sendFriendRequest(firestore, account, target);
			if (version === lookupSequence) inviteSent = true;
		} catch {
			if (version === lookupSequence) notice = 'unavailable';
		}
	}

	async function respond(
		request: FriendRequest,
		status: 'accepted' | 'declined'
	) {
		notice = undefined;
		try {
			await respondToFriendRequest(firestore, request, status);
		} catch {
			notice = 'unavailable';
		}
	}
</script>

<section aria-labelledby="settings-friends" bind:this={friendsSection}>
	<h2 class="friend-heading" id="settings-friends">{labels.friends}</h2>
	{#if !account}
		<p class="text-sm text-content-secondary">{inviteStrings.signIn}</p>
	{:else}
		{#if connectionError}
			<p class="text-sm" role="alert">{inviteStrings.loadError}</p>
		{:else if connectionList && !friends.length && !incoming.length && !outgoing.length}
			<p class="text-sm text-content-secondary">{labels.noFriends}</p>
		{/if}

		{#if friends.length}
			<ul class="friend-list" aria-label={labels.friends}>
				{#each friends as friend (friend.id)}
					<li dir="auto">
						{friend.from === account.uid ? friend.toName : friend.fromName}
					</li>
				{/each}
			</ul>
		{/if}

		{#if incoming.length}
			<h3 class="friend-subheading">{inviteStrings.incoming}</h3>
			<ul class="friend-list">
				{#each incoming as request (request.id)}
					<li class="friend-row">
						<span dir="auto">{request.fromName}</span>
						<div class="friend-actions">
							<AsyncButton
								variant="secondary"
								onclick={() => respond(request, 'declined')}
								>{inviteStrings.decline}</AsyncButton
							>
							<AsyncButton
								variant="primary"
								onclick={() => respond(request, 'accepted')}
								>{inviteStrings.accept}</AsyncButton
							>
						</div>
					</li>
				{/each}
			</ul>
		{/if}

		{#if outgoing.length}
			<h3 class="friend-subheading">{inviteStrings.outgoing}</h3>
			<ul class="friend-list">
				{#each outgoing as request (request.id)}
					<li dir="auto">{request.toName}</li>
				{/each}
			</ul>
		{/if}

		<div class="friend-actions mt-2">
			<Button
				variant="secondary"
				aria-haspopup="dialog"
				onclick={(event) => {
					event.currentTarget.focus();
					void showInviteQr();
				}}>{inviteStrings.show}</Button
			>
			<Button
				variant="secondary"
				aria-expanded={showAdd}
				onclick={() => {
					showAdd = !showAdd;
				}}>{inviteStrings.add}</Button
			>
		</div>

		{#if showAdd}
			<div class="mt-3">
				<label class="block text-sm" for="friend-code"
					>{inviteStrings.code}</label
				>
				<div class="friend-actions mt-1">
					<input
						id="friend-code"
						class="friend-input"
						dir="ltr"
						type="text"
						maxlength="10"
						autocomplete="off"
						autocapitalize="characters"
						spellcheck={false}
						bind:value={enteredCode}
						oninput={() => {
							lookupSequence++;
							target = undefined;
							inviteSent = false;
							notice = undefined;
						}}
						onkeydown={(event) => {
							if (event.key === 'Enter') void lookupInvite(enteredCode);
						}}
					/>
					<AsyncButton
						variant="secondary"
						onclick={() => lookupInvite(enteredCode)}
						>{inviteStrings.find}</AsyncButton
					>
				</div>

				{#if target}
					<div class="friend-actions mt-2">
						<span dir="auto">{target.name}</span>
						{#if existing?.status === 'accepted'}
							<span class="text-sm" role="status"
								>{inviteStrings.alreadyFriends}</span
							>
						{:else if existing?.status === 'pending' || inviteSent}
							<span class="text-sm" role="status">{inviteStrings.pending}</span>
						{:else if existing?.status === 'declined'}
							<span class="text-sm" role="status">{inviteStrings.declined}</span
							>
						{:else}
							<AsyncButton
								variant="primary"
								disabled={!connectionList || connectionError}
								onclick={sendRequest}>{inviteStrings.send}</AsyncButton
							>
						{/if}
					</div>
				{/if}
			</div>
		{/if}
		{#if notice}
			<p class="mt-2 text-sm" role="alert">{inviteStrings[notice]}</p>
		{/if}
	{/if}
</section>

{#if account}
	<dialog
		class="invite-dialog"
		aria-labelledby="invite-dialog-title"
		bind:this={inviteDialog}
	>
		<header class="invite-dialog-header">
			<h2 id="invite-dialog-title">{inviteStrings.title}</h2>
			<form method="dialog">
				<button
					type="submit"
					class="invite-close"
					aria-label={inviteStrings.close}
				>
					<svg
						viewBox="0 0 24 24"
						class="h-5 w-5"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						aria-hidden="true"
					>
						<path d="m6 6 12 12M18 6 6 18" />
					</svg>
				</button>
			</form>
		</header>
		{#if inviteQrError}
			<p class="text-sm" role="alert">{inviteStrings.error}</p>
		{:else if inviteQr}
			<figure class="invite-figure">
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
					<strong class="block tracking-widest" dir="ltr">{ownCode}</strong>
				</figcaption>
			</figure>
		{:else}
			<div
				class="invite-loading"
				role="status"
				aria-label={content.lang.common.loading}
			>
				<span class="h-6 w-6" aria-hidden="true"><Spinner /></span>
			</div>
		{/if}
	</dialog>
{/if}

<style>
	.invite-dialog {
		position: fixed;
		inset: 0;
		margin: auto;
		inline-size: min(22rem, calc(100% - 2rem));
		max-block-size: calc(100dvh - 2rem);
		overflow: auto;
		padding: 1.125rem;
		border: 1px solid rgb(var(--color-content-secondary) / 0.2);
		border-radius: 1.25rem;
		background: rgb(var(--color-surface-raised));
		color: rgb(var(--color-content-primary));
		box-shadow: 0 18px 48px rgb(0 0 0 / 0.24);
	}
	.invite-dialog::backdrop {
		background: rgb(0 0 0 / 0.48);
	}
	.invite-dialog-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		margin-block-end: 0.75rem;
	}
	.invite-dialog-header h2 {
		font-weight: 600;
	}
	.invite-close {
		display: grid;
		place-items: center;
		inline-size: 2.75rem;
		block-size: 2.75rem;
		border-radius: 50%;
	}
	.invite-close:hover {
		background: rgb(var(--color-content-secondary) / 0.1);
	}
	.invite-figure,
	.invite-loading {
		display: grid;
		justify-items: center;
		gap: 0.75rem;
		text-align: center;
	}
	.invite-loading {
		place-items: center;
		min-block-size: 12rem;
	}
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
	.friend-heading {
		margin-block-end: 0.5rem;
		font-size: 0.9375rem;
		font-weight: 600;
	}
	.friend-subheading {
		margin-block-start: 0.75rem;
		font-size: 0.875rem;
		font-weight: 600;
	}
	.friend-list {
		display: grid;
		gap: 0.375rem;
		margin-block: 0.375rem;
		font-size: 0.875rem;
	}
	.friend-row,
	.friend-actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem;
	}
	.friend-row {
		justify-content: space-between;
	}
	.friend-input {
		inline-size: 10ch;
		min-inline-size: 9rem;
		border: 1px solid rgb(var(--color-border));
		border-radius: var(--radius-card);
		padding: 0.375rem 0.5rem;
		color: rgb(var(--color-content-primary));
		background: rgb(var(--color-card-primary));
	}
</style>
