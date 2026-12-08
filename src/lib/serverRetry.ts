export const AUTO_RETRY_INTERVAL_SECONDS = 60;

/**
 * Probe the backend health endpoint directly without triggering errorMiddleware redirects.
 */
export async function checkBackendHealth(
	backendUrl: string,
	fetchFn: typeof fetch = globalThis.fetch
): Promise<boolean> {
	try {
		const base = backendUrl.replace(/\/+$/, '');
		const res = await fetchFn(`${base}/api/v1/health`, {
			credentials: 'include',
			cache: 'no-store'
		});
		return res.ok;
	} catch {
		return false;
	}
}

export interface AutoRetryCallbacks {
	backendUrl: string;
	onTick: (secondsRemaining: number, checking: boolean) => void;
	onRecovered: () => void;
	intervalSeconds?: number;
	fetchFn?: typeof fetch;
}

/**
 * Poll backend health every `intervalSeconds` (default 60s) and invoke `onRecovered` once reachable.
 * Returns a cleanup function that stops the timer.
 */
export function startAutoRetryPoller({
	backendUrl,
	onTick,
	onRecovered,
	intervalSeconds = AUTO_RETRY_INTERVAL_SECONDS,
	fetchFn = globalThis.fetch
}: AutoRetryCallbacks): () => void {
	let remaining = intervalSeconds;
	let checking = false;
	let stopped = false;

	onTick(remaining, checking);

	const timer = setInterval(async () => {
		if (stopped || checking) return;
		remaining -= 1;
		if (remaining > 0) {
			onTick(remaining, false);
			return;
		}
		checking = true;
		onTick(0, true);
		const healthy = await checkBackendHealth(backendUrl, fetchFn);
		if (stopped) return;
		checking = false;
		if (healthy) {
			stopped = true;
			clearInterval(timer);
			onRecovered();
		} else {
			remaining = intervalSeconds;
			onTick(remaining, false);
		}
	}, 1000);

	return () => {
		stopped = true;
		clearInterval(timer);
	};
}
