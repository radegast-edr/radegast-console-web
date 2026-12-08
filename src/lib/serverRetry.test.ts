import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
	AUTO_RETRY_INTERVAL_SECONDS,
	checkBackendHealth,
	startAutoRetryPoller
} from './serverRetry';

describe('serverRetry', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('checkBackendHealth probes /api/v1/health and handles success, 503, and network errors', async () => {
		const okFetch = vi.fn().mockResolvedValue({ ok: true });
		expect(await checkBackendHealth('http://localhost:8000/', okFetch as any)).toBe(true);
		expect(okFetch).toHaveBeenCalledWith('http://localhost:8000/api/v1/health', {
			credentials: 'include',
			cache: 'no-store'
		});

		const errFetch = vi.fn().mockResolvedValue({ ok: false, status: 503 });
		expect(await checkBackendHealth('http://localhost:8000', errFetch as any)).toBe(false);

		const netErrFetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
		expect(await checkBackendHealth('http://localhost:8000', netErrFetch as any)).toBe(false);
	});

	it('startAutoRetryPoller retries every 60 seconds until backend recovers', async () => {
		const fetchMock = vi
			.fn()
			.mockResolvedValueOnce({ ok: false, status: 503 })
			.mockResolvedValueOnce({ ok: true, status: 200 });

		const ticks: Array<[number, boolean]> = [];
		const onRecovered = vi.fn();

		const stop = startAutoRetryPoller({
			backendUrl: 'http://localhost:8000/',
			onTick: (rem, checking) => ticks.push([rem, checking]),
			onRecovered,
			fetchFn: fetchMock as any
		});

		expect(ticks[0]).toEqual([AUTO_RETRY_INTERVAL_SECONDS, false]);

		// Advance 59 seconds -> no health check yet
		await vi.advanceTimersByTimeAsync(59_000);
		expect(fetchMock).not.toHaveBeenCalled();
		expect(onRecovered).not.toHaveBeenCalled();
		expect(ticks[ticks.length - 1]).toEqual([1, false]);

		// Advance 1 more second (60s total) -> first health check fails, resets countdown to 60
		await vi.advanceTimersByTimeAsync(1_000);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect(onRecovered).not.toHaveBeenCalled();
		expect(ticks[ticks.length - 1]).toEqual([AUTO_RETRY_INTERVAL_SECONDS, false]);

		// Advance another 60 seconds (120s total) -> second health check succeeds, triggers recovery
		await vi.advanceTimersByTimeAsync(60_000);
		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(onRecovered).toHaveBeenCalledTimes(1);

		// Further ticks do nothing
		await vi.advanceTimersByTimeAsync(60_000);
		expect(fetchMock).toHaveBeenCalledTimes(2);
		stop();
	});

	it('stops polling when cleanup is called', async () => {
		const fetchMock = vi.fn().mockResolvedValue({ ok: true });
		const onRecovered = vi.fn();

		const stop = startAutoRetryPoller({
			backendUrl: 'http://localhost:8000',
			onTick: vi.fn(),
			onRecovered,
			fetchFn: fetchMock as any
		});

		stop();
		await vi.advanceTimersByTimeAsync(120_000);
		expect(fetchMock).not.toHaveBeenCalled();
		expect(onRecovered).not.toHaveBeenCalled();
	});
});
