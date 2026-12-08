import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { isDeviceActive, formatFullDateTime, matchesJsonata, mapSeverityToNumber, toLocalISOString, toUTCISOString, getDeviceStatus, sortDevices, formatBytes, formatQuota, getQuotaFormState, quotaFormToBytes, calculateNextPageSize } from './utils';

describe('utils', () => {
	describe('isDeviceActive', () => {
		beforeEach(() => {
			vi.useFakeTimers();
			vi.setSystemTime(new Date('2026-06-03T07:00:00Z'));
		});

		afterEach(() => {
			vi.useRealTimers();
		});

		it('returns false for null, undefined or empty string', () => {
			expect(isDeviceActive(null)).toBe(false);
			expect(isDeviceActive(undefined)).toBe(false);
			expect(isDeviceActive('')).toBe(false);
		});

		it('returns true if last seen is less than 10 minutes ago', () => {
			const nineMinutesAgo = '2026-06-03T06:51:00Z';
			expect(isDeviceActive(nineMinutesAgo)).toBe(true);
		});

		it('returns false if last seen is 10 minutes or more ago', () => {
			const tenMinutesAgo = '2026-06-03T06:50:00Z';
			expect(isDeviceActive(tenMinutesAgo)).toBe(false);
			const oneHourAgo = '2026-06-03T06:00:00Z';
			expect(isDeviceActive(oneHourAgo)).toBe(false);
		});

		it('handles string without timezone indicator (appends Z)', () => {
			// '2026-06-03T06:51:00' without Z -> should be parsed as UTC because cleanStr gets 'Z' appended
			const nineMinutesAgo = '2026-06-03T06:51:00';
			expect(isDeviceActive(nineMinutesAgo)).toBe(true);
		});

		it('handles Date objects', () => {
			const nineMinutesAgo = new Date('2026-06-03T06:51:00Z');
			expect(isDeviceActive(nineMinutesAgo)).toBe(true);
		});
	});

	describe('formatFullDateTime', () => {
		it('returns Never for null, undefined or empty string', () => {
			expect(formatFullDateTime(null)).toBe('Never');
			expect(formatFullDateTime(undefined)).toBe('Never');
			expect(formatFullDateTime('')).toBe('Never');
		});

		it('formats a date string correctly', () => {
			const dtStr = '2026-06-03T06:51:00Z';
			const formatted = formatFullDateTime(dtStr);
			expect(formatted).not.toBe('Never');
			expect(formatted).toContain('2026');
		});
	});

	describe('matchesJsonata', () => {
		const testObj = {
			meta: {
				device: 'MyLaptop',
				status: 'online'
			},
			alert: {
				event: 'malware_detected',
				severity: 'critical'
			}
		};

		it('returns true for empty query', async () => {
			expect(await matchesJsonata(testObj, '')).toBe(true);
			expect(await matchesJsonata(testObj, '   ')).toBe(true);
		});

		it('evaluates basic fields', async () => {
			expect(await matchesJsonata(testObj, 'meta.device = "MyLaptop"')).toBe(true);
			expect(await matchesJsonata(testObj, 'meta.device = "Other"')).toBe(false);
			expect(await matchesJsonata(testObj, 'alert.severity = "critical"')).toBe(true);
		});

		it('supports and, or, not operators and parentheses', async () => {
			expect(await matchesJsonata(testObj, 'meta.device = "MyLaptop" and alert.severity = "critical"')).toBe(true);
			expect(await matchesJsonata(testObj, 'meta.device = "MyLaptop" and alert.severity = "low"')).toBe(false);
			expect(await matchesJsonata(testObj, 'meta.device = "Other" or alert.severity = "critical"')).toBe(true);
			expect(await matchesJsonata(testObj, 'not(meta.status = "offline")')).toBe(true);
			expect(await matchesJsonata(testObj, '(meta.device = "MyLaptop" or meta.device = "Other") and alert.severity = "critical"')).toBe(true);
		});

		it('returns false for invalid jsonata query', async () => {
			expect(await matchesJsonata(testObj, 'invalid syntax ===')).toBe(false);
		});

		it('evaluates status and last_seen matching behavior', async () => {
			const onlineObj = {
				meta: {
					device: 'MyLaptop',
					status: 'online'
				},
				alert: {}
			};
			const offlineObj = {
				meta: {
					device: 'MyLaptop',
					status: 'offline',
					last_seen: 'June 3, 2026, 3:00 PM'
				},
				alert: {}
			};

			expect(await matchesJsonata(onlineObj, 'meta.status = "online"')).toBe(true);
			expect(await matchesJsonata(onlineObj, 'meta.status = "offline"')).toBe(false);
			expect(await matchesJsonata(onlineObj, 'meta.last_seen')).toBe(false);

			expect(await matchesJsonata(offlineObj, 'meta.status = "offline"')).toBe(true);
			expect(await matchesJsonata(offlineObj, 'meta.last_seen')).toBe(true);
			expect(await matchesJsonata(offlineObj, 'meta.last_seen = "June 3, 2026, 3:00 PM"')).toBe(true);
		});
	});

	describe('mapSeverityToNumber', () => {
		it('maps standard levels correctly', () => {
			expect(mapSeverityToNumber('trace')).toBe(1);
			expect(mapSeverityToNumber('debug')).toBe(1);
			expect(mapSeverityToNumber('info')).toBe(1);
			expect(mapSeverityToNumber('warn')).toBe(3);
			expect(mapSeverityToNumber('error')).toBe(4);
			expect(mapSeverityToNumber('fatal')).toBe(5);
		});

		it('maps custom/syslog levels correctly', () => {
			expect(mapSeverityToNumber('low')).toBe(2);
			expect(mapSeverityToNumber('medium')).toBe(3);
			expect(mapSeverityToNumber('med')).toBe(3);
			expect(mapSeverityToNumber('high')).toBe(4);
			expect(mapSeverityToNumber('critical')).toBe(5);
			expect(mapSeverityToNumber('crit')).toBe(5);
			expect(mapSeverityToNumber('alert')).toBe(5);
			expect(mapSeverityToNumber('emergency')).toBe(5);
			expect(mapSeverityToNumber('emerg')).toBe(5);
			expect(mapSeverityToNumber('notice')).toBe(1);
			expect(mapSeverityToNumber('warning')).toBe(3);
			expect(mapSeverityToNumber('informational')).toBe(1);
		});

		it('handles casing, spacing, and numbers', () => {
			expect(mapSeverityToNumber('  ERROR  ')).toBe(4);
			expect(mapSeverityToNumber('CRITICAL')).toBe(5);
			expect(mapSeverityToNumber('5')).toBe(5);
			expect(mapSeverityToNumber(3)).toBe(3);
			expect(mapSeverityToNumber(null)).toBe(0);
			expect(mapSeverityToNumber(undefined)).toBe(0);
			expect(mapSeverityToNumber('unknown')).toBe(0);
			
			// OpenTelemetry severity mapping checks
			expect(mapSeverityToNumber(9)).toBe(1);  // INFO (9-12) -> 1
			expect(mapSeverityToNumber('13')).toBe(3); // WARN (13-16) -> 3
			expect(mapSeverityToNumber(17)).toBe(4); // ERROR (17-20) -> 4
			expect(mapSeverityToNumber('21')).toBe(5); // FATAL (21-24) -> 5

			// Out-of-bounds numbers and invalid numeric strings
			expect(mapSeverityToNumber(0)).toBe(0);
			expect(mapSeverityToNumber(-1)).toBe(0);
			expect(mapSeverityToNumber(25)).toBe(0);
			expect(mapSeverityToNumber('100')).toBe(0);
			expect(mapSeverityToNumber('5a')).toBe(0);
		});
	});

	describe('toLocalISOString', () => {
		it('returns empty string for empty inputs', () => {
			expect(toLocalISOString(null)).toBe('');
			expect(toLocalISOString(undefined)).toBe('');
			expect(toLocalISOString('')).toBe('');
		});

		it('appends Z to timezone-naive ISO strings and converts to local time correctly', () => {
			const input = '2026-08-08T18:45';
			const parsedDate = new Date(input + 'Z');
			const pad = (num: number) => String(num).padStart(2, '0');
			const expectedHours = pad(parsedDate.getHours());
			const expectedMinutes = pad(parsedDate.getMinutes());
			const expectedLocal = `${parsedDate.getFullYear()}-${pad(parsedDate.getMonth() + 1)}-${pad(parsedDate.getDate())}T${expectedHours}:${expectedMinutes}`;
			expect(toLocalISOString(input)).toBe(expectedLocal);
		});

		it('does not modify strings with Z or offsets', () => {
			const utcInput = '2026-08-08T18:45Z';
			const date = new Date(utcInput);
			const pad = (num: number) => String(num).padStart(2, '0');
			const expectedHours = pad(date.getHours());
			const expectedMinutes = pad(date.getMinutes());
			const expectedLocal = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${expectedHours}:${expectedMinutes}`;
			expect(toLocalISOString(utcInput)).toBe(expectedLocal);

			const offsetInput = '2026-08-08T18:45+02:00';
			const dateWithOffset = new Date(offsetInput);
			const expectedHoursOffset = pad(dateWithOffset.getHours());
			const expectedMinutesOffset = pad(dateWithOffset.getMinutes());
			const expectedLocalOffset = `${dateWithOffset.getFullYear()}-${pad(dateWithOffset.getMonth() + 1)}-${pad(dateWithOffset.getDate())}T${expectedHoursOffset}:${expectedMinutesOffset}`;
			expect(toLocalISOString(offsetInput)).toBe(expectedLocalOffset);
		});

		it('handles Date objects directly', () => {
			const date = new Date('2026-08-08T18:45Z');
			const pad = (num: number) => String(num).padStart(2, '0');
			const expectedHours = pad(date.getHours());
			const expectedMinutes = pad(date.getMinutes());
			const expectedLocal = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${expectedHours}:${expectedMinutes}`;
			expect(toLocalISOString(date)).toBe(expectedLocal);
		});
	});

	describe('toUTCISOString', () => {
		it('returns empty string for empty inputs', () => {
			expect(toUTCISOString(null)).toBe('');
			expect(toUTCISOString(undefined)).toBe('');
			expect(toUTCISOString('')).toBe('');
		});

		it('converts local datetime string to UTC ISO string correctly', () => {
			const localInput = '2026-08-08T18:45';
			const expectedUtc = new Date(localInput).toISOString();
			expect(toUTCISOString(localInput)).toBe(expectedUtc);
		});
	});

	describe('getDeviceStatus', () => {
		beforeEach(() => {
			vi.useFakeTimers();
			vi.setSystemTime(new Date('2026-06-03T07:00:00Z'));
		});

		afterEach(() => {
			vi.useRealTimers();
		});

		it('returns offline for null, undefined, or empty last_seen', () => {
			expect(getDeviceStatus({ last_seen: null })).toBe('offline');
			expect(getDeviceStatus({ last_seen: undefined })).toBe('offline');
			expect(getDeviceStatus({ last_seen: '' })).toBe('offline');
		});

		it('returns offline if last_seen was more than 10 minutes ago, even if healthy is false', () => {
			expect(getDeviceStatus({ last_seen: '2026-06-03T06:45:00Z', healthy: false })).toBe('offline');
			expect(getDeviceStatus({ last_seen: '2026-06-03T06:45:00Z', healthy: true })).toBe('offline');
			expect(getDeviceStatus({ last_seen: '2026-06-03T06:45:00Z', healthy: null })).toBe('offline');
		});

		it('returns unhealthy if device is active and healthy is false', () => {
			expect(getDeviceStatus({ last_seen: '2026-06-03T06:55:00Z', healthy: false })).toBe('unhealthy');
		});

		it('returns healthy if device is active and healthy is true', () => {
			expect(getDeviceStatus({ last_seen: '2026-06-03T06:55:00Z', healthy: true })).toBe('healthy');
		});

		it('returns healthy if device is active and healthy is null or undefined (online case)', () => {
			expect(getDeviceStatus({ last_seen: '2026-06-03T06:55:00Z', healthy: null })).toBe('healthy');
			expect(getDeviceStatus({ last_seen: '2026-06-03T06:55:00Z', healthy: undefined })).toBe('healthy');
			expect(getDeviceStatus({ last_seen: '2026-06-03T06:55:00Z' })).toBe('healthy');
		});
	});

	describe('sortDevices', () => {
		beforeEach(() => {
			vi.useFakeTimers();
			vi.setSystemTime(new Date('2026-06-03T07:00:00Z'));
		});

		afterEach(() => {
			vi.useRealTimers();
		});

		it('returns empty array when given empty list', () => {
			expect(sortDevices([])).toEqual([]);
		});

		it('does not mutate the original array', () => {
			const original = [
				{ id: 1, name: 'Zebra', last_seen: '2026-06-03T06:55:00Z', healthy: true },
				{ id: 2, name: 'Alpha', last_seen: '2026-06-03T06:55:00Z', healthy: false }
			];
			const copy = [...original];
			const sorted = sortDevices(original);
			expect(original).toEqual(copy);
			expect(sorted).not.toBe(original);
		});

		it('sorts first by status (unhealthy -> healthy -> offline), then by name (a->z)', () => {
			const devices = [
				{ id: 1, name: 'Zebra Offline', last_seen: '2026-06-03T05:00:00Z', healthy: false },
				{ id: 2, name: 'Charlie Healthy', last_seen: '2026-06-03T06:55:00Z', healthy: true },
				{ id: 3, name: 'Zebra Unhealthy', last_seen: '2026-06-03T06:55:00Z', healthy: false },
				{ id: 4, name: 'Bravo Online', last_seen: '2026-06-03T06:55:00Z', healthy: null },
				{ id: 5, name: 'Alpha Unhealthy', last_seen: '2026-06-03T06:55:00Z', healthy: false },
				{ id: 6, name: 'Alpha Offline', last_seen: '2026-06-03T05:00:00Z', healthy: true }
			];

			const sorted = sortDevices(devices);
			expect(sorted.map((d) => d.name)).toEqual([
				'Alpha Unhealthy', // unhealthy
				'Zebra Unhealthy', // unhealthy
				'Bravo Online',    // healthy (online)
				'Charlie Healthy', // healthy
				'Alpha Offline',   // offline
				'Zebra Offline'    // offline
			]);
		});

		it('breaks ties using device id if names and statuses are identical', () => {
			const devices = [
				{ id: 10, name: 'SameName', last_seen: '2026-06-03T06:55:00Z', healthy: true },
				{ id: 3, name: 'SameName', last_seen: '2026-06-03T06:55:00Z', healthy: true },
				{ id: 7, name: 'SameName', last_seen: '2026-06-03T06:55:00Z', healthy: true }
			];

			const sorted = sortDevices(devices);
			expect(sorted.map((d) => d.id)).toEqual([3, 7, 10]);
		});
	});

	describe('formatBytes', () => {
		it('returns 0 B for null, undefined, NaN, and non-positive numbers', () => {
			expect(formatBytes(null)).toBe('0 B');
			expect(formatBytes(undefined)).toBe('0 B');
			expect(formatBytes(NaN)).toBe('0 B');
			expect(formatBytes(0)).toBe('0 B');
			expect(formatBytes(-100)).toBe('0 B');
		});

		it('formats bytes correctly', () => {
			expect(formatBytes(1)).toBe('1 B');
			expect(formatBytes(512)).toBe('512 B');
			expect(formatBytes(1023)).toBe('1023 B');
		});

		it('formats kilobytes correctly', () => {
			expect(formatBytes(1024)).toBe('1.0 KB');
			expect(formatBytes(1536)).toBe('1.5 KB');
			expect(formatBytes(10240)).toBe('10 KB');
			expect(formatBytes(102400)).toBe('100 KB');
		});

		it('formats megabytes correctly', () => {
			expect(formatBytes(1024 * 1024)).toBe('1.0 MB');
			expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
			expect(formatBytes(150 * 1024 * 1024)).toBe('150 MB');
		});

		it('formats gigabytes correctly', () => {
			expect(formatBytes(1024 * 1024 * 1024)).toBe('1.0 GB');
			expect(formatBytes(2.5 * 1024 * 1024 * 1024)).toBe('2.5 GB');
		});
	});

	describe('calculateNextPageSize', () => {
		it('probes upward on the first request when there is no previous latency', () => {
			expect(calculateNextPageSize(100, 1200)).toBe(150);
			expect(calculateNextPageSize(200, 800)).toBe(300);
		});

		it('scales up when the next page is faster than the previous page even on high-load servers (> 600ms)', () => {
			// High load server: prev was 2000ms, next was 1000ms for same size 100 -> 2x faster -> 200
			expect(calculateNextPageSize(100, 1000, 2000, 100)).toBe(200);

			// Prev was 3000ms, next was 2000ms for same size 200 -> 1.5x faster -> 300
			expect(calculateNextPageSize(200, 2000, 3000, 200)).toBe(300);
		});

		it('scales up when throughput improves even if raw latency increased for a larger batch', () => {
			// Prev: 100 items in 1000ms (10ms/item). Curr: 200 items in 1200ms (6ms/item).
			// Speed ratio: (200/1200) / (100/1000) = 1.67x faster throughput -> 200 * 1.67 = 333 -> 350
			expect(calculateNextPageSize(200, 1200, 1000, 100)).toBe(350);
		});

		it('scales down when the next page is slower than the previous page', () => {
			// Prev was 1000ms, curr was 2000ms for same size 200 -> 0.5x slower -> 100
			expect(calculateNextPageSize(200, 2000, 1000, 200)).toBe(100);

			// High load server: prev was 2000ms, curr was 4000ms for same size 400 -> 0.5x slower -> 200
			expect(calculateNextPageSize(400, 4000, 2000, 400)).toBe(200);
		});

		it('gently probes higher when speed is steady (within ±5%)', () => {
			// Prev: 100 items in 1000ms, Curr: 100 items in 1000ms -> speed ratio 1.0 -> gently probes to 150
			expect(calculateNextPageSize(100, 1000, 1000, 100)).toBe(150);

			// Prev: 200 items in 1500ms, Curr: 200 items in 1500ms -> speed ratio 1.0 -> gently probes to 250
			expect(calculateNextPageSize(200, 1500, 1500, 200)).toBe(250);
		});

		it('clamps page size to minimum 100 and maximum 5000', () => {
			// Cannot go below 100
			expect(calculateNextPageSize(100, 10000, 1000, 100)).toBe(100);

			// Cannot exceed 5000
			expect(calculateNextPageSize(4000, 500, 2000, 4000)).toBe(5000);
			expect(calculateNextPageSize(5000, 500, 1000, 5000)).toBe(5000);
		});

		it('safely handles instant / 0ms responses without error', () => {
			expect(calculateNextPageSize(100, 0, 0, 100)).toBe(150);
			expect(calculateNextPageSize(100, 0, 1000, 100)).toBe(200);
		});
	});

	describe('quota helpers', () => {
		it('formats null, undefined, and negative values as Unlimited', () => {
			expect(formatQuota(null)).toBe('Unlimited');
			expect(formatQuota(undefined)).toBe('Unlimited');
			expect(formatQuota(-1)).toBe('Unlimited');
			expect(formatQuota(1024 * 1024)).toBe('1.0 MB');
		});

		it('maps stored quota_bytes to form state and back', () => {
			expect(getQuotaFormState(null)).toEqual({ mode: 'default', value: '1', unit: 'GB' });
			expect(getQuotaFormState(-1)).toEqual({ mode: 'unlimited', value: '1', unit: 'GB' });
			expect(getQuotaFormState(2 * 1024 * 1024 * 1024)).toEqual({ mode: 'custom', value: '2', unit: 'GB' });
			expect(getQuotaFormState(500 * 1024 * 1024)).toEqual({ mode: 'custom', value: '500', unit: 'MB' });

			expect(quotaFormToBytes('default', '1', 'GB')).toBeNull();
			expect(quotaFormToBytes('unlimited', '1', 'GB')).toBe(-1);
			expect(quotaFormToBytes('custom', '500', 'MB')).toBe(500 * 1024 * 1024);
			expect(quotaFormToBytes('custom', '2', 'GB')).toBe(2 * 1024 * 1024 * 1024);
		});
	});
});


