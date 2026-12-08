<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { api } from '$lib/api';
	import { AUTO_RETRY_INTERVAL_SECONDS, startAutoRetryPoller } from '$lib/serverRetry';
	import Icon from '@iconify/svelte';

	let isServerError = $derived(page.status >= 500);
	let secondsUntilRetry = $state(AUTO_RETRY_INTERVAL_SECONDS);
	let checkingServer = $state(false);

	onMount(() => {
		if (!isServerError) return;
		return startAutoRetryPoller({
			backendUrl: api.getBackendUrl(),
			onTick: (remaining, checking) => {
				secondsUntilRetry = remaining;
				checkingServer = checking;
			},
			onRecovered: () => {
				window.location.reload();
			}
		});
	});
</script>

<svelte:head>
	<title>{page.status} Error - Radegast</title>
</svelte:head>

<div class="row justify-content-center mt-5">
	<div class="col-md-8 col-lg-6 text-center">
		<div class="card p-4 shadow-sm bg-body-tertiary">
			<div class="mb-3 text-danger">
				{#if page.status === 404}
					<Icon icon="lucide:file-question" style="font-size: 3.5rem;" />
				{:else}
					<Icon icon="lucide:server-crash" style="font-size: 3.5rem;" />
				{/if}
			</div>
			<h2 class="mb-3 fw-bold">
				{page.status} - {page.status === 404
					? 'Page Not Found'
					: page.status >= 500 ? 'Server Error' : 'Error'}
			</h2>
			<p class="text-body-secondary {isServerError ? 'mb-3' : 'mb-4'}">
				{page.error?.message || (page.status === 404 ? 'The requested page could not be found.' : 'An unexpected error occurred.')}
			</p>
			{#if isServerError}
				<p class="text-body-secondary small mb-4">
					{#if checkingServer}
						Checking server availability...
					{:else}
						Automatically retrying in <span class="font-monospace">{secondsUntilRetry}s</span>...
					{/if}
				</p>
			{/if}
			<div class="d-flex justify-content-center gap-3">
				<button class="btn btn-primary d-inline-flex align-items-center gap-2" onclick={() => window.location.reload()}>
					<Icon icon="lucide:refresh-cw" />
					<span>Try Again</span>
				</button>
				<a
					href={resolve('/')}
					class="btn btn-outline-secondary d-inline-flex align-items-center gap-2"
				><Icon icon="lucide:home" /><span>Dashboard</span></a>
			</div>
		</div>
	</div>
</div>
