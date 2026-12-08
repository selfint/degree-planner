<script lang="ts">
	import FriendCircles from '$lib/components/FriendCircles.svelte';
	import type { PageData } from './$types';

	const { data }: { data: PageData } = $props();
</script>

<FriendCircles {data} />
