import {api, type Log, type Device, type LogSeverity} from '$lib/api';
import { decrypt } from '$lib/crypto';
import { getAlertStates } from '$lib/alertHelpers';
import { isDeviceActive, formatFullDateTime, preprocessQuery, mapSeverityToNumber, calculateNextPageSize } from '$lib/utils';
import jsonata from 'jsonata';

export interface DecryptionResult {
	success: boolean;
	parsed?: any;
	error?: string;
}

export interface HuntProgress {
	active: boolean;
	interrupted: boolean;
	pagesFetched: number;
	totalFetched: number;
	earliestFetched: string | null;
	latestFetched: string | null;
}

export class LogManager {
	logs = $state<Log[]>([]);
	decryptionState = $state<Record<string | number, DecryptionResult>>({});
	filteredLogs = $state<Log[]>([]);
	searchError = $state('');
	loading = $state(true);
	isSearching = $state(false);
	knownLogIds = new Set<number>();
	isInitialLoad = true;

	huntProgress = $state<HuntProgress>({
		active: false,
		interrupted: false,
		pagesFetched: 0,
		totalFetched: 0,
		earliestFetched: null,
		latestFetched: null
	});
	lastSearchQuery = '';

	currentPage = $state(1);
	totalPages = $state(1);
	totalLogs = $state(0);
	limit = 100;

	filterCriteria = $state<{
		severities: string[];
		groupIds: number[];
		deviceIds: number[];
		rules: string[];
		states: string[];
		searchQuery: string;
	}>({
		severities: [],
		groupIds: [],
		deviceIds: [],
		rules: [],
		states: [],
		searchQuery: ''
	});

	allMatchedLogs: Log[] = [];
	backendOffset = 0;
	hasMoreBackendLogs = true;
	knownTotalCount: number | null = null;
	lastFromTime: string | null = null;
	lastToTime: string | null = null;
	lastMinLevel: LogSeverity | null = null;
	lastFiltersJson = '';
	isExtendedEdr = false;

	devices: Device[] = [];
	deviceMap = new Map<number, Device>();

	private privateKey: string | null = null;
	private onNewAlert?: (log: Log, devObj?: Device) => void;

	constructor(privateKey: string | null, onNewAlert?: (log: Log, devObj?: Device) => void) {
		this.privateKey = privateKey;
		this.onNewAlert = onNewAlert;
	}

	setDevices(devices: Device[]) {
		this.devices = devices;
		this.deviceMap = new Map<number, Device>(devices.map(d => [d.id, d]));
	}

	getAlertObject(log: Log, explicitDecState?: DecryptionResult): any {
		const devObj = this.deviceMap.get(log.device_id);
		const deviceName = devObj ? devObj.name : `Device #${log.device_id}`;
		let status = 'offline';
		let last_seen: string | undefined = undefined;
		if (devObj) {
			if (isDeviceActive(devObj.last_seen)) {
				if (devObj.healthy === false) {
					status = 'unhealthy';
				} else if (devObj.healthy === true) {
					status = 'healthy';
				} else {
					status = 'online';
				}
			} else {
				status = 'offline';
				last_seen = formatFullDateTime(devObj.last_seen);
			}
		}

		let cleanTime = log.time;
		if (typeof cleanTime === 'string' && !cleanTime.endsWith('Z') && !cleanTime.includes('+')) {
			cleanTime = cleanTime + 'Z';
		}
		const reported_timestamp = new Date(cleanTime).toISOString();
		const decState = explicitDecState !== undefined ? explicitDecState : this.decryptionState[log.id];
		let severityVal: any = log.severity;
		if (decState && decState.success && decState.parsed && typeof decState.parsed === 'object' && decState.parsed.severity !== undefined) {
			severityVal = decState.parsed.severity;
		}

		const severity_number = (severityVal !== null && severityVal !== undefined) ? mapSeverityToNumber(severityVal) : undefined;

		const meta: any = {
			alert_id: log.id,
			device_id: log.device_id,
			reported_timestamp: reported_timestamp,
			device: deviceName,
			status: status
		};
		if (last_seen !== undefined) meta.last_seen = last_seen;
		if (severityVal !== null && severityVal !== undefined) meta.severity = severityVal;
		if (severity_number !== undefined) meta.severity_number = severity_number;
		if (log.excluded_by) meta.excluded_by = log.excluded_by;
		if (log.triggered_rule) {
			meta.rule_id = log.triggered_rule.rule_id;
			meta.rule_type = log.triggered_rule.rule_type;
			meta.pack = {
				id: log.triggered_rule.pack_id,
				name: log.triggered_rule.pack_name,
				version: log.triggered_rule.pack_version
			};
		}

		if (!decState) {
			let alertVal = 'encrypted alert';
			if (this.privateKey) alertVal = 'decrypting...';
			return { meta, alert: alertVal };
		}

		if (decState.success) {
			return { meta, alert: decState.parsed };
		} else {
			const failedMeta: any = {
				alert_id: log.id,
				device_id: log.device_id,
				reported_timestamp: reported_timestamp
			};
			if (severityVal !== null && severityVal !== undefined) failedMeta.severity = severityVal;
			if (severity_number !== undefined) failedMeta.severity_number = severity_number;
			if (log.excluded_by) failedMeta.excluded_by = log.excluded_by;
			if (log.triggered_rule) {
				failedMeta.rule_id = log.triggered_rule.rule_id;
				failedMeta.rule_type = log.triggered_rule.rule_type;
				failedMeta.pack = {
					id: log.triggered_rule.pack_id,
					name: log.triggered_rule.pack_name,
					version: log.triggered_rule.pack_version
				};
			}
			return { meta: failedMeta, alert: `decrpytion failed: ${decState.error}` };
		}
	}

	async evalAlertMatch(
		log: Log,
		alertObj: any,
		filters: {
			severities?: string[];
			groupIds?: number[];
			deviceIds?: number[];
			rules?: string[];
			states?: string[];
			searchQuery?: string;
		},
		isExtendedEdr: boolean,
		compiledExpr?: any,
		isTextFallback = false
	): Promise<boolean> {
		if (filters.severities && filters.severities.length > 0) {
			const sev = alertObj.meta?.severity || log.severity;
			if (!sev || !filters.severities.map((s) => s.toLowerCase()).includes(String(sev).toLowerCase())) {
				return false;
			}
		}

		if (filters.deviceIds && filters.deviceIds.length > 0) {
			if (!filters.deviceIds.includes(log.device_id)) {
				return false;
			}
		}

		if (filters.groupIds && filters.groupIds.length > 0) {
			const devObj = this.deviceMap.get(log.device_id);
			const devGroups: number[] = (devObj as any)?.group_ids || [];
			const excludedGroupId = log.excluded_by?.group?.id;
			const matchesGroup = filters.groupIds.some(
				(gid) => devGroups.includes(gid) || excludedGroupId === gid
			);
			if (!matchesGroup) {
				return false;
			}
		}

		if (filters.rules && filters.rules.length > 0) {
			const alertData = typeof alertObj.alert === 'object' && alertObj.alert !== null ? alertObj.alert : {};
			const ruleCandidates: string[] = [];
			if (alertData['rule.name']) ruleCandidates.push(String(alertData['rule.name']));
			if (alertData?.rule?.name) ruleCandidates.push(String(alertData.rule.name));
			if (log.triggered_rule?.rule_id) ruleCandidates.push(String(log.triggered_rule.rule_id));
			if (log.triggered_rule?.pack_name) ruleCandidates.push(String(log.triggered_rule.pack_name));
			if (log.rule_id) ruleCandidates.push(String(log.rule_id));

			const matchesRule = filters.rules.some((r) =>
				ruleCandidates.some((c) => c.toLowerCase() === r.toLowerCase())
			);
			if (!matchesRule) {
				return false;
			}
		}

		if (filters.states && filters.states.length > 0) {
			const alertStates = getAlertStates(log, isExtendedEdr);
			const matchesState = filters.states.some((s) => alertStates.includes(s));
			if (!matchesState) {
				return false;
			}
		}

		const query = filters.searchQuery?.trim();
		if (query) {
			if (compiledExpr) {
				try {
					const res = await compiledExpr.evaluate(alertObj);
					const isMatch = typeof res === 'boolean' ? res : !!res;
					if (!isMatch) return false;
				} catch {
					return false;
				}
			} else if (isTextFallback) {
				const queryLower = query.toLowerCase();
				const alertStr = typeof alertObj.alert === 'object' ? JSON.stringify(alertObj.alert) : String(alertObj.alert);
				const metaStr = JSON.stringify(alertObj.meta);
				if (!alertStr.toLowerCase().includes(queryLower) && !metaStr.toLowerCase().includes(queryLower)) {
					return false;
				}
			}
		}

		return true;
	}

	async runFilter(searchQuery: string, isExtendedEdr = false) {
		this.lastSearchQuery = searchQuery;
		this.filterCriteria.searchQuery = searchQuery;

		let compiledExpr: any = null;
		let isTextFallback = false;
		const trimmedQuery = searchQuery.trim();
		if (trimmedQuery) {
			try {
				const processed = preprocessQuery(trimmedQuery);
				compiledExpr = jsonata(processed);
				this.searchError = '';
			} catch {
				isTextFallback = true;
				this.searchError = '';
			}
		} else {
			this.searchError = '';
		}

		// Re-evaluate on existing allMatchedLogs/logs if they are in memory
		const sourceLogs = this.allMatchedLogs.length > 0 ? this.allMatchedLogs : this.logs;
		const matching: Log[] = [];
		for (const log of sourceLogs) {
			const alertObj = this.getAlertObject(log);
			const isMatch = await this.evalAlertMatch(
				log,
				alertObj,
				this.filterCriteria,
				isExtendedEdr || this.isExtendedEdr,
				compiledExpr,
				isTextFallback
			);
			if (isMatch) {
				matching.push(log);
			}
		}

		this.filteredLogs = matching.slice(0, this.limit);
		this.totalLogs = matching.length;
		this.totalPages = Math.max(1, Math.ceil(matching.length / this.limit));

		// If less than limit matching and more exist on backend, fetch more to fill
		if (matching.length < this.limit && this.hasMoreBackendLogs) {
			await this.performSearch(
				this.lastFromTime,
				this.lastToTime,
				this.lastMinLevel,
				1,
				isExtendedEdr || this.isExtendedEdr
			);
		}
	}

	async performSearch(
		fromTime: string | null,
		toTime: string | null,
		min_level: LogSeverity | null = null,
		page = 1,
		isExtendedEdr = false,
		filters?: Partial<{
			severities: string[];
			groupIds: number[];
			deviceIds: number[];
			rules: string[];
			states: string[];
			searchQuery: string;
		}>,
		forceReset = false
	) {
		this.isSearching = true;
		this.loading = true;
		this.isExtendedEdr = isExtendedEdr;

		if (filters) {
			this.filterCriteria = {
				...this.filterCriteria,
				...filters
			};
		}

		const fromUtc = fromTime ? new Date(fromTime).toISOString() : null;
		const toUtc = toTime ? new Date(toTime).toISOString() : null;

		const timeRangeChanged = this.lastFromTime !== fromTime || this.lastToTime !== toTime || this.lastMinLevel !== min_level;
		const currentFiltersJson = JSON.stringify(this.filterCriteria);
		const filtersChanged = currentFiltersJson !== this.lastFiltersJson;

		const querySeverities = this.filterCriteria.severities.length > 0
			? (this.filterCriteria.severities as LogSeverity[])
			: null;
		const queryDeviceIds = this.filterCriteria.deviceIds.length > 0
			? this.filterCriteria.deviceIds
			: null;
		const queryGroupIds = this.filterCriteria.groupIds.length > 0
			? this.filterCriteria.groupIds
			: null;
		const queryStates = this.filterCriteria.states.length > 0
			? this.filterCriteria.states
			: null;
		const queryRuleIds = this.filterCriteria.rules.length > 0
			? this.filterCriteria.rules
			: null;

		if (timeRangeChanged || filtersChanged || forceReset || this.knownTotalCount === null) {
			this.allMatchedLogs = [];
			this.backendOffset = 0;
			this.hasMoreBackendLogs = true;
			this.currentPage = page;
			this.lastFromTime = fromTime;
			this.lastToTime = toTime;
			this.lastMinLevel = min_level;
			this.lastFiltersJson = currentFiltersJson;

			try {
				if (typeof api.getLogsCount === 'function') {
					const countRes = await api.getLogsCount(
						null,
						fromUtc,
						toUtc,
						min_level,
						queryDeviceIds,
						queryGroupIds,
						querySeverities,
						queryRuleIds,
						queryStates
					);
					if (countRes && typeof countRes.total_count === 'number') {
						this.knownTotalCount = countRes.total_count;
						this.totalLogs = this.knownTotalCount;
						this.totalPages = Math.max(1, Math.ceil(this.totalLogs / this.limit));
					}
				}
			} catch (e) {
				console.error("Failed to fetch logs count:", e);
				this.knownTotalCount = null;
			}
		} else {
			this.currentPage = page;
		}

		let compiledExpr: any = null;
		let isTextFallback = false;
		const trimmedQuery = (this.filterCriteria.searchQuery ?? '').trim();
		if (trimmedQuery) {
			try {
				const processed = preprocessQuery(trimmedQuery);
				compiledExpr = jsonata(processed);
				this.searchError = '';
			} catch {
				isTextFallback = true;
				this.searchError = '';
			}
		} else {
			this.searchError = '';
		}

		const targetCount = this.currentPage * this.limit;

		try {
			while (this.allMatchedLogs.length < targetCount && this.hasMoreBackendLogs) {
				const batchLimit = this.limit;

				const logsData = await api.listLogs(
					1,
					batchLimit,
					null,
					fromUtc,
					toUtc,
					min_level,
					this.backendOffset,
					queryDeviceIds,
					queryGroupIds,
					querySeverities,
					queryRuleIds,
					queryStates
				);

				if (!logsData || logsData.length === 0) {
					this.hasMoreBackendLogs = false;
					break;
				}

				this.backendOffset += logsData.length;
				if (logsData.length < batchLimit) {
					this.hasMoreBackendLogs = false;
				}

				if (this.privateKey) {
					for (const log of logsData) {
						if (this.decryptionState[log.id]) continue;
						try {
							const dec = decrypt(log.content, this.privateKey);
							let parsed: any;
							try {
								parsed = JSON.parse(dec);
							} catch {
								parsed = dec;
							}
							this.decryptionState[log.id] = { success: true, parsed };
						} catch (e) {
							this.decryptionState[log.id] = { success: false, error: (e as Error).message };
						}
					}
				}

				for (const log of logsData) {
					const alertObj = this.getAlertObject(log);
					const isMatch = await this.evalAlertMatch(
						log,
						alertObj,
						this.filterCriteria,
						isExtendedEdr,
						compiledExpr,
						isTextFallback
					);

					if (isMatch) {
						this.allMatchedLogs.push(log);
						if (!this.isInitialLoad && !this.knownLogIds.has(log.id)) {
							this.knownLogIds.add(log.id);
							if (!log.seen && this.onNewAlert) {
								this.onNewAlert(log, this.deviceMap.get(log.device_id));
							}
						}
					}
				}
			}

			// If allMatchedLogs is empty, but this.logs has items (e.g. manually set in tests)
			if (this.allMatchedLogs.length === 0 && this.logs.length > 0 && !this.hasMoreBackendLogs) {
				for (const log of this.logs) {
					const alertObj = this.getAlertObject(log);
					const isMatch = await this.evalAlertMatch(
						log,
						alertObj,
						this.filterCriteria,
						isExtendedEdr,
						compiledExpr,
						isTextFallback
					);
					if (isMatch) {
						this.allMatchedLogs.push(log);
					}
				}
			}

			if (trimmedQuery) {
				if (!this.hasMoreBackendLogs) {
					this.totalLogs = this.allMatchedLogs.length;
					this.totalPages = Math.max(1, Math.ceil(this.totalLogs / this.limit));
				} else {
					this.totalPages = Math.max(this.currentPage + 1, Math.ceil(this.allMatchedLogs.length / this.limit));
					this.totalLogs = Math.max(this.allMatchedLogs.length, this.currentPage * this.limit + 1);
				}
			} else {
				if (this.knownTotalCount !== null) {
					this.totalLogs = this.knownTotalCount;
					this.totalPages = Math.max(1, Math.ceil(this.totalLogs / this.limit));
				} else if (!this.hasMoreBackendLogs || (this.totalLogs === 0 && this.allMatchedLogs.length > 0)) {
					this.totalLogs = this.allMatchedLogs.length;
					this.totalPages = Math.max(1, Math.ceil(this.totalLogs / this.limit));
				} else {
					this.totalPages = Math.max(this.currentPage + 1, Math.ceil(this.allMatchedLogs.length / this.limit));
					this.totalLogs = Math.max(this.allMatchedLogs.length, this.currentPage * this.limit + 1);
				}
				if (this.totalLogs > 0 && this.allMatchedLogs.length >= this.totalLogs) {
					this.hasMoreBackendLogs = false;
				}
			}

			if (this.currentPage > this.totalPages) {
				this.currentPage = this.totalPages;
			}
			if (this.currentPage < 1) {
				this.currentPage = 1;
			}

			const startIdx = (this.currentPage - 1) * this.limit;
			this.filteredLogs = this.allMatchedLogs.slice(startIdx, startIdx + this.limit);
			this.logs = this.allMatchedLogs;
		} catch (e) {
			console.error("performSearch error:", e);
		} finally {
			this.loading = false;
			this.isSearching = false;
			this.isInitialLoad = false;
		}
	}

	get earliestFetched(): string | null {
		return this.huntProgress.earliestFetched;
	}

	get latestFetched(): string | null {
		return this.huntProgress.latestFetched;
	}

	interruptHunt() {
		this.huntProgress = {
			...this.huntProgress,
			active: false,
			interrupted: true
		};
		this.loading = false;
		this.isSearching = false;
	}

	async performHuntSearch(
		fromTime: string | null,
		toTime: string | null,
		min_level: LogSeverity | null = null,
		query: string | null = null
	) {
		if (this.isSearching) {
			this.interruptHunt();
		}

		this.isSearching = true;
		this.loading = true;
		this.currentPage = 1;

		this.huntProgress = {
			active: true,
			interrupted: false,
			pagesFetched: 0,
			totalFetched: 0,
			earliestFetched: null,
			latestFetched: null
		};

		this.logs = [];
		this.filteredLogs = [];
		this.decryptionState = {};

		const fromUtc = fromTime ? new Date(fromTime).toISOString() : null;
		const toUtc = toTime ? new Date(toTime).toISOString() : null;

		let earliestMs: number | null = null;
		let latestMs: number | null = null;
		let earliestTime: string | null = null;
		let latestTime: string | null = null;

		const trimmedQuery = (query ?? this.lastSearchQuery ?? '').trim();
		this.lastSearchQuery = trimmedQuery;
		let compiledExpr: any = null;
		let isTextFallback = false;

		if (trimmedQuery) {
			try {
				const processed = preprocessQuery(trimmedQuery);
				compiledExpr = jsonata(processed);
				this.searchError = '';
			} catch {
				isTextFallback = true;
				this.searchError = '';
			}
		} else {
			this.searchError = '';
		}

		try {
			const matchingLogs: Log[] = [];
			const newDecryptionState: Record<string | number, DecryptionResult> = {};
			let page = 1;
			let offset = 0;
			let totalExamined = 0;
			let currentLimit = this.limit || 100;
			let prevElapsedMs: number | null = null;
			let prevLimit: number | null = null;

			while (true) {
				if (this.huntProgress.interrupted) {
					break;
				}

				const startTime = performance.now();
				const logsData = await api.listLogs(page, currentLimit, null, fromUtc, toUtc, min_level, offset);
				const elapsedMs = performance.now() - startTime;

				if (this.huntProgress.interrupted) {
					break;
				}

				if (!logsData || logsData.length === 0) {
					break;
				}

				totalExamined += logsData.length;
				offset += logsData.length;

				for (const log of logsData) {
					if (log.time) {
						const t = new Date(log.time).getTime();
						if (!isNaN(t)) {
							if (earliestMs === null || t < earliestMs) {
								earliestMs = t;
								earliestTime = log.time;
							}
							if (latestMs === null || t > latestMs) {
								latestMs = t;
								latestTime = log.time;
							}
						}
					}
				}

				// Process each log in batch: decrypt, evaluate filter, only retain matches
				for (const log of logsData) {
					let decState: DecryptionResult | undefined = undefined;
					if (this.privateKey) {
						try {
							const dec = decrypt(log.content, this.privateKey);
							let parsed: any;
							try {
								parsed = JSON.parse(dec);
							} catch {
								parsed = dec;
							}
							decState = { success: true, parsed };
						} catch (e) {
							decState = { success: false, error: (e as Error).message };
						}
					}

					const alertObj = this.getAlertObject(log, decState);
					let isMatch = true;

					if (trimmedQuery) {
						if (compiledExpr) {
							try {
								const res = await compiledExpr.evaluate(alertObj);
								isMatch = typeof res === 'boolean' ? res : !!res;
							} catch {
								isMatch = false;
							}
						} else if (isTextFallback) {
							const queryLower = trimmedQuery.toLowerCase();
							const alertStr = typeof alertObj.alert === 'object' ? JSON.stringify(alertObj.alert) : String(alertObj.alert);
							const metaStr = JSON.stringify(alertObj.meta);
							isMatch = alertStr.toLowerCase().includes(queryLower) || metaStr.toLowerCase().includes(queryLower);
						}
					}

					if (isMatch) {
						matchingLogs.push(log);
						if (decState) {
							newDecryptionState[log.id] = decState;
						}
						if (!this.isInitialLoad && !this.knownLogIds.has(log.id)) {
							this.knownLogIds.add(log.id);
							if (!log.seen && this.onNewAlert) {
								this.onNewAlert(log, this.deviceMap.get(log.device_id));
							}
						}
					}
				}

				this.logs = [...matchingLogs];
				this.filteredLogs = this.logs;
				this.decryptionState = { ...newDecryptionState };
				this.totalLogs = matchingLogs.length;

				this.huntProgress = {
					active: true,
					interrupted: false,
					pagesFetched: page,
					totalFetched: totalExamined,
					earliestFetched: earliestTime,
					latestFetched: latestTime
				};

				if (logsData.length < currentLimit) {
					break;
				}

				if (this.limit >= 100) {
					const nextLimit = calculateNextPageSize(currentLimit, elapsedMs, prevElapsedMs, prevLimit);
					prevElapsedMs = elapsedMs;
					prevLimit = currentLimit;
					currentLimit = nextLimit;
				}
				page++;
			}

			if (this.isInitialLoad) {
				for (const log of matchingLogs) {
					this.knownLogIds.add(log.id);
				}
			}

			this.logs = matchingLogs;
			this.filteredLogs = matchingLogs;
			this.decryptionState = newDecryptionState;
			this.totalLogs = matchingLogs.length;
			this.totalPages = 1;
		} catch (e) {
			if (!this.huntProgress.interrupted) {
				console.error("performHuntSearch error:", e);
				throw e;
			}
		} finally {
			this.huntProgress = {
				...this.huntProgress,
				active: false
			};
			this.loading = false;
			this.isSearching = false;
			this.isInitialLoad = false;
		}
	}
}
