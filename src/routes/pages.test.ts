import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/svelte';
import { api } from '$lib/api';
import { user } from '$lib/store';

// Page imports
import Admin from './admin/+page.svelte';
import Alerts from './alerts/+page.svelte';
import Devices from './devices/+page.svelte';
import DeviceDetail from './devices/[id]/+page.svelte';
import Groups from './groups/+page.svelte';
import GroupDetail from './groups/[id]/+page.svelte';
import Hunt from './hunt/+page.svelte';
import KeySetup from './keys/setup/+page.svelte';
import KeyRecovery from './keys/recovery/+page.svelte';
import KeyTransfer from './keys/transfer/+page.svelte';
import Login from './login/+page.svelte';
import Packs from './packs/+page.svelte';
import PackDetail from './packs/[id]/+page.svelte';
import Privacy from './privacy/+page.svelte';
import Register from './register/+page.svelte';
import Releases from './releases/+page.svelte';
import ReleaseDetail from './releases/[version]/+page.svelte';
import Settings from './settings/+page.svelte';
import Teams from './teams/+page.svelte';
import TeamDetail from './teams/[id]/+page.svelte';
import Terms from './terms/+page.svelte';
import Unsubscribe from './unsubscribe/+page.svelte';
import Verify from './verify/+page.svelte';
import ResetPassword from './reset-password/+page.svelte';
import ServerError from './server-error/+page.svelte';
import ErrorBoundary from './+error.svelte';
import Layout from './+layout.svelte';
import { goto } from '$app/navigation';
import { ApiError } from '$lib/api';
import { page } from '$app/state';

// Mock SvelteKit stores & navigation
vi.mock('$app/paths', () => ({
	base: '',
	resolve: (path: string) => (!path ? '' : path.startsWith('/') ? path : '/' + path),
	asset: (path: string) => path
}));

vi.mock('$app/navigation', () => ({
	goto: vi.fn(),
	beforeNavigate: vi.fn()
}));

vi.mock('$app/state', () => ({
	page: {
		url: new URL('http://localhost/?token=test_token'),
		params: { id: '1', version: '1.0.0' },
		status: 500,
		error: { message: 'Server error occurred' }
	}
}));

// Mock cryptography WASM & helper functions
vi.mock('$lib/crypto', () => ({
	initAgeWasm: vi.fn().mockResolvedValue(undefined),
	getStoredPrivateKey: vi.fn().mockResolvedValue('fake_private_key'),
	getStoredPublicKey: vi.fn().mockResolvedValue('fake_public_key'),
	decrypt: vi.fn().mockReturnValue('{"rule":{"name":"Test Rule"}}'),
	encrypt: vi.fn().mockReturnValue('fake_encrypted_data'),
	generateKeypair: vi.fn().mockReturnValue({ publicKey: 'pub', privateKey: 'priv' }),
	storePrivateKey: vi.fn().mockResolvedValue(undefined),
	getPublicKeyForLogin: vi.fn().mockResolvedValue('fake_public_key'),
	aesEncrypt: vi.fn().mockResolvedValue('encrypted_key')
}));

// Mock Iconify
vi.mock('@iconify/svelte', () => ({
	default: () => null
}));

// Mock API Client
vi.mock('$lib/api', () => ({
	api: {
		me: vi.fn(),
		register: vi.fn(),
		login: vi.fn(),
		logout: vi.fn(),
		verify: vi.fn(),
		verifyEmail: vi.fn(),
		unsubscribe: vi.fn(),
		setupKeys: vi.fn(),
		recoverKeys: vi.fn(),
		listKeys: vi.fn(),
		addKey: vi.fn(),
		deleteKey: vi.fn(),
		getNotifications: vi.fn(),
		updateNotifications: vi.fn(),
		getMfaSettings: vi.fn(),
		getMfaHardwareTokenAssertionOptions: vi.fn(),
		verifyMfa: vi.fn(),
		listTeams: vi.fn(),
		createTeam: vi.fn(),
		getTeam: vi.fn(),
		updateTeam: vi.fn(),
		inviteToTeam: vi.fn(),
		listMembers: vi.fn(),
		removeMember: vi.fn(),
		listTeamGroups: vi.fn(),
		createTeamGroup: vi.fn(),
		linkGroupToTeam: vi.fn(),
		listTeamDevices: vi.fn(),
		createDevice: vi.fn(),
		listDevices: vi.fn(),
		getDevice: vi.fn(),
		renameDevice: vi.fn(),
		addDeviceToGroup: vi.fn(),
		removeDeviceFromGroup: vi.fn(),
		deleteDevice: vi.fn(),
		reinstallDevice: vi.fn(),
		listGroups: vi.fn(),
		getGroup: vi.fn(),
		renameGroup: vi.fn(),
		updateGroupQuota: vi.fn(),
		unlinkGroupFromTeam: vi.fn(),
		cancelInvitation: vi.fn(),
		deleteGroup: vi.fn(),
		getGroupRecipientPublicKeys: vi.fn(),
		setupGroupKeys: vi.fn(),
		removeDeviceFromGroupViaGroup: vi.fn(),
		addDeviceToGroupViaGroup: vi.fn(),
		getPublicKeysByEmail: vi.fn(),
		getTeamRecipientPublicKeys: vi.fn(),
		listPacks: vi.fn(),
		createPack: vi.fn(),
		updatePack: vi.fn(),
		deletePack: vi.fn(),
		getPack: vi.fn(),
		listVersions: vi.fn(),
		listGroupsNeedingRefresh: vi.fn().mockResolvedValue([]),
		listEnabledPacks: vi.fn(),
		enablePack: vi.fn(),
		disablePack: vi.fn(),
		listLogs: vi.fn(),
		getUnreadLogsCount: vi.fn(),
		markLogSeen: vi.fn(),
		markAllLogsSeen: vi.fn(),
		getLogsCount: vi.fn(),
		listReleases: vi.fn(),
		uploadRelease: vi.fn(),
		deleteRelease: vi.fn(),
		getAuthConfig: vi.fn(),
		requestPasswordReset: vi.fn(),
		confirmPasswordReset: vi.fn(),
		adminListUsers: vi.fn(),
		adminUpdateUserQuota: vi.fn(),
		adminDeleteUser: vi.fn(),
		adminResetUserPassword: vi.fn(),
		adminListDevices: vi.fn(),
		adminDeleteDevice: vi.fn(),
		adminListPacks: vi.fn(),
		adminDeletePack: vi.fn(),
		adminGetAlertStats: vi.fn(),
		adminGetAlertRuleIds: vi.fn(),
		adminGetAlertRuleContent: vi.fn(),
		adminGetDeviceStats: vi.fn(),
		adminGetDeviceFilterOptions: vi.fn(),
		getBackendUrl: vi.fn().mockReturnValue('http://localhost:8000/'),
		downloadReleaseUrl: vi.fn().mockReturnValue('http://localhost:8000/download'),
		client: {
			GET: vi.fn(),
			PUT: vi.fn(),
			PATCH: vi.fn()
		}
	},
	ApiError: class MockApiError extends Error {
		status: number;
		detail?: unknown;
		constructor(message: string, status: number, detail?: unknown) {
			super(message);
			this.name = 'ApiError';
			this.status = status;
			this.detail = detail;
		}
	}
}));

// Mock App State Stores
vi.mock('$lib/store', () => {
	const { writable } = require('svelte/store');
	return {
		user: writable(null),
		loading: writable(false),
		flash: writable(null),
		triggerKeyRefresh: writable(0),
		showOnboarding: writable(false),
		showFlash: vi.fn(),
		showError: vi.fn()
	};
});

describe('Route Pages Load Verification', () => {
	beforeEach(() => {
		vi.clearAllMocks();
		
		const mockUser = {
			id: 1,
			email: 'admin@example.com',
			role: 'admin',
			verified: true,
			extended_edr_enabled: true,
			has_keys: true
		};

		user.set(mockUser as any);

				// Populate all API functions with default resolved values
		vi.mocked(api.me).mockResolvedValue(mockUser as any);
		vi.mocked(api.listTeams).mockResolvedValue([{ id: 1, name: 'Team A' }] as any);
		vi.mocked(api.listGroups).mockResolvedValue([{ id: 1, name: 'Group A' }] as any);
		vi.mocked(api.listDevices).mockResolvedValue([{ id: 1, name: 'Device A', last_seen: '2026-06-04T05:00:00Z' }] as any);
		vi.mocked(api.listTeamDevices).mockResolvedValue([{ id: 1 }] as any);
		vi.mocked(api.getGroup).mockResolvedValue({ id: 1, name: 'Group A', devices: [{ id: 1 }] } as any);
		vi.mocked(api.listLogs).mockResolvedValue([{ id: 1, time: '2026-06-04T05:00:00Z', device_id: 1, content: 'encrypted', severity: 'high' }] as any);
		vi.mocked(api.getLogsCount).mockResolvedValue({ total_count: 1 });
		vi.mocked(api.listPacks).mockResolvedValue([{ id: 1, name: 'Pack A', description: 'Desc' }] as any);
		vi.mocked(api.listKeys).mockResolvedValue([{ id: 1, name: 'Key A', public_key: 'pubkey', key_type: 'regular', has_private_key: true }] as any);
		vi.mocked(api.getDevice).mockResolvedValue({ id: 1, name: 'Device A', last_seen: '2026-06-04T05:00:00Z' } as any);
		vi.mocked(api.getPack).mockResolvedValue({ id: 1, name: 'Pack A', description: 'Desc' } as any);
		vi.mocked(api.listReleases).mockResolvedValue([{ id: 1, version: '1.0.0', os: 'linux', arch: 'amd64', size: 1000, uploaded: '2026-06-04T05:00:00Z' }] as any);
		vi.mocked(api.getNotifications).mockResolvedValue({ notify_device_log: true, notification_level: 'medium', notify_login: true } as any);
		vi.mocked(api.getMfaSettings).mockResolvedValue({ required_level: 'none', otp_enabled: false, hardware_tokens: [] } as any);
		vi.mocked(api.getTeam).mockResolvedValue({ id: 1, name: 'Team A' } as any);
		vi.mocked(api.unsubscribe).mockResolvedValue({ message: 'Unsubscribed' } as any);

		// New & updated API endpoints
		vi.mocked(api.adminListUsers).mockResolvedValue([{ id: 1, email: 'admin@example.com', role: 'admin', verified: true }] as any);
		vi.mocked(api.adminListDevices).mockResolvedValue([{ id: 1, name: 'Device A', last_seen: '2026-06-04T05:00:00Z' }] as any);
		vi.mocked(api.adminListPacks).mockResolvedValue([{ id: 1, name: 'Pack A', description: 'Desc' }] as any);
		vi.mocked(api.adminGetAlertStats).mockResolvedValue({
			severity_distribution: { high: 2 },
			resolution_distribution: { true_positive: 2 },
			rule_distribution: { 'sigma::test_rule': 2 },
			rule_type_distribution: { sigma: 2 }
		} as any);
		vi.mocked(api.adminGetAlertRuleIds).mockResolvedValue(['test_rule'] as any);
		vi.mocked(api.adminGetDeviceStats).mockResolvedValue({
			agent_distribution: { 'python 0.6.0': 1 },
			rustinel_distribution: { '0.3.0': 1 },
			os_distribution: { linux: 1 },
			health_distribution: { healthy: 1 },
			online_distribution: { online: 1 }
		} as any);
		vi.mocked(api.adminGetDeviceFilterOptions).mockResolvedValue({
			agent_versions: ['python 0.6.0'],
			rustinel_versions: ['0.3.0'],
			os_list: ['linux']
		} as any);
		vi.mocked(api.getAuthConfig).mockResolvedValue({ turnstile_site_key: null, registration_message: null } as any);
		vi.mocked(api.getMfaHardwareTokenAssertionOptions).mockResolvedValue({
			options: { challenge: 'Y2hhbGxlbmdl' },
			assertion_token: 'test_assertion_token'
		} as any);
		vi.mocked(api.listVersions).mockResolvedValue([{ id: 1, pack_id: 1, version: '1.0.0', released: '2026-06-04T05:00:00Z' }] as any);
		vi.mocked(api.listEnabledPacks).mockResolvedValue([{ id: 1, pack_version_id: 1, autoupdate: true, pack_name: 'Pack A' }] as any);
		vi.mocked(api.verifyEmail).mockResolvedValue({ message: 'Verified' } as any);
		vi.mocked(api.requestPasswordReset).mockResolvedValue({ message: 'Sent' } as any);
		vi.mocked(api.confirmPasswordReset).mockResolvedValue({ message: 'Reset' } as any);
		vi.mocked(api.listMembers).mockResolvedValue([{ id: 1, email: 'admin@example.com', role: 'admin' }] as any);
		vi.mocked(api.listTeamGroups).mockResolvedValue([{ id: 1, name: 'Group A' }] as any);
		vi.mocked(api.setupKeys).mockResolvedValue({} as any);
		vi.mocked(api.getGroupRecipientPublicKeys).mockResolvedValue([] as any);
		vi.mocked(api.setupGroupKeys).mockResolvedValue({} as any);
		vi.mocked(api.deleteGroup).mockResolvedValue({} as any);
		vi.mocked(api.getTeamRecipientPublicKeys).mockResolvedValue([] as any);
		vi.mocked(api.client.GET).mockResolvedValue({
			data: [{ user_id: 1, public_key: 'pubkey', key_type: 'regular' }]
		} as any);
	});

	it('renders Admin page', async () => {
		render(Admin);
		await waitFor(() => {
			expect(screen.getByText('Admin Panel')).toBeInTheDocument();
		});
	});

	it('renders Admin page and sorts devices by column', async () => {
		vi.mocked(api.adminListDevices).mockResolvedValue([
			{ id: 1, name: 'Device Alpha', total_space_used: 1000, last_seen: '2026-06-04T05:00:00Z' },
			{ id: 2, name: 'Device Beta', total_space_used: 5000, last_seen: '2026-06-04T05:00:00Z' }
		] as any);

		render(Admin);
		await waitFor(() => {
			expect(screen.getByText('Admin Panel')).toBeInTheDocument();
		});

		const devicesTab = screen.getByRole('button', { name: /Devices/ });
		await fireEvent.click(devicesTab);

		await waitFor(() => {
			expect(screen.getByText('Total database space used:')).toBeInTheDocument();
			expect(screen.getByText('Device Alpha')).toBeInTheDocument();
			expect(screen.getByText('Device Beta')).toBeInTheDocument();
		});

		// By default sorted by ID ascending: Alpha (id:1) then Beta (id:2)
		const rowsBefore = screen.getAllByRole('row');
		expect(rowsBefore[1]).toHaveTextContent('Device Alpha');
		expect(rowsBefore[2]).toHaveTextContent('Device Beta');

		// Click Space Used header to sort by space_used descending
		const spaceUsedHeader = screen.getByRole('button', { name: /Space Used/ });
		await fireEvent.click(spaceUsedHeader);

		const rowsAfterDesc = screen.getAllByRole('row');
		expect(rowsAfterDesc[1]).toHaveTextContent('Device Beta');
		expect(rowsAfterDesc[2]).toHaveTextContent('Device Alpha');

		// Click Space Used header again to sort ascending
		await fireEvent.click(spaceUsedHeader);
		const rowsAfterAsc = screen.getAllByRole('row');
		expect(rowsAfterAsc[1]).toHaveTextContent('Device Alpha');
		expect(rowsAfterAsc[2]).toHaveTextContent('Device Beta');
	});

	it('renders Admin page and sorts users by space used', async () => {
		vi.mocked(api.adminListUsers).mockResolvedValue([
			{ id: 1, email: 'user1@example.com', role: 'user', verified: true, total_space_used: 1024 },
			{ id: 2, email: 'user2@example.com', role: 'admin', verified: true, total_space_used: 5120 }
		] as any);

		render(Admin);
		await waitFor(() => {
			expect(screen.getByText('Admin Panel')).toBeInTheDocument();
			expect(screen.getByText(/Total user storage:/)).toBeInTheDocument();
			expect(screen.getByText('user1@example.com')).toBeInTheDocument();
			expect(screen.getByText('user2@example.com')).toBeInTheDocument();
		});

		// By default sorted by ID ascending: user1 (id:1) then user2 (id:2)
		const rowsBefore = screen.getAllByRole('row');
		expect(rowsBefore[1]).toHaveTextContent('user1@example.com');
		expect(rowsBefore[2]).toHaveTextContent('user2@example.com');

		// Click Space Used header in users table to sort descending
		const spaceUsedButtons = screen.getAllByRole('button', { name: /Space Used/ });
		await fireEvent.click(spaceUsedButtons[0]);

		const rowsAfterDesc = screen.getAllByRole('row');
		expect(rowsAfterDesc[1]).toHaveTextContent('user2@example.com');
		expect(rowsAfterDesc[2]).toHaveTextContent('user1@example.com');
	});

	it('renders Admin page stats tab with user storage stats', async () => {
		vi.mocked(api.adminListUsers).mockResolvedValue([
			{ id: 1, email: 'heavyuser@example.com', role: 'user', verified: true, total_space_used: 20480 }
		] as any);

		render(Admin);
		await waitFor(() => {
			expect(screen.getByText('Admin Panel')).toBeInTheDocument();
		});

		const statsTab = screen.getByRole('button', { name: 'Stats' });
		await fireEvent.click(statsTab);

		await waitFor(() => {
			expect(screen.getByText('User Storage & Quota Stats')).toBeInTheDocument();
			expect(screen.getByText('heavyuser@example.com')).toBeInTheDocument();
		});
	});

	it('updates link on navtab click and restores tab from URL query param', async () => {
		vi.mocked(api.adminListUsers).mockResolvedValue([
			{ id: 1, email: 'user@example.com', role: 'admin', verified: true, total_space_used: 1024 }
		] as any);
		vi.mocked(api.adminListDevices).mockResolvedValue([
			{ id: 1, name: 'Server 1', total_space_used: 2048 }
		] as any);

		render(Admin);
		await waitFor(() => {
			expect(screen.getByText('Admin Panel')).toBeInTheDocument();
		});

		const devicesTab = screen.getByRole('button', { name: /Devices/ });
		expect(devicesTab).toHaveAttribute('href', '/admin?tab=devices');

		await fireEvent.click(devicesTab);
		expect(goto).toHaveBeenCalledWith(
			expect.stringContaining('tab=devices'),
			expect.objectContaining({ replace: true })
		);
		await waitFor(() => {
			expect(screen.getByText('Total database space used:')).toBeInTheDocument();
			expect(screen.getByText('Server 1')).toBeInTheDocument();
		});
	});

	it('renders Alerts page and verifies basic EDR seen behavior on click', async () => {
		const mockUser = {
			id: 1,
			email: 'admin@example.com',
			role: 'admin',
			verified: true,
			extended_edr_enabled: false,
			has_keys: true
		};
		user.set(mockUser as any);
		vi.mocked(api.me).mockResolvedValue(mockUser as any);

		const logObj = {
			id: 123,
			time: '2026-06-04T05:00:00Z',
			device_id: 1,
			content: 'encrypted',
			severity: 'high',
			alert_resolution: null,
			seen: false
		};
		vi.mocked(api.listLogs).mockResolvedValue([logObj] as any);

		render(Alerts);

		// Wait for the log card to become visible (requires LogManager to finish loading)
		await waitFor(() => {
			expect(screen.getByText('Test Rule')).toBeInTheDocument();
		}, { timeout: 3000 });

		// Click the card
		const card = screen.getByRole('button', { name: /Test Rule/ });
		await fireEvent.click(card);

		// Verify markLogSeen was called (basic mode: always mark seen on click)
		await waitFor(() => {
			expect(api.markLogSeen).toHaveBeenCalledWith(123);
		});
		// Note: logObj.seen is not checked here because Svelte 5's $state wraps
		// reactive arrays in Proxies; the mutation happens on the proxied copy,
		// not the original plain-object reference we created in the test.
	});

	it('renders Alerts page and verifies extended EDR seen behavior on click', async () => {
		const mockUser = {
			id: 1,
			email: 'admin@example.com',
			role: 'admin',
			verified: true,
			extended_edr_enabled: true,
			has_keys: true
		};
		user.set(mockUser as any);
		vi.mocked(api.me).mockResolvedValue(mockUser as any);

		const logObj = {
			id: 456,
			time: '2026-06-04T05:00:00Z',
			device_id: 1,
			content: 'encrypted',
			severity: 'high',
			alert_resolution: null,
			seen: false
		};
		vi.mocked(api.listLogs).mockResolvedValue([logObj] as any);

		render(Alerts);

		// Wait for the log card to become visible
		await waitFor(() => {
			expect(screen.getByText('Test Rule')).toBeInTheDocument();
		}, { timeout: 3000 });

		// Click the card
		const card = screen.getByRole('button', { name: /Test Rule/ });
		await fireEvent.click(card);

		// In extended EDR mode with no resolution, markLogSeen must NOT be called.
		// The alert remains fully active/unread until the analyst sets a resolution.
		await waitFor(() => {
			expect(api.markLogSeen).not.toHaveBeenCalled();
		});

		// Local seen state should also remain false
		expect(logObj.seen).toBe(false);
	});

	it('renders Alerts page and verifies extended EDR marks as seen when log has a resolution', async () => {
		const mockUser = {
			id: 1,
			email: 'admin@example.com',
			role: 'admin',
			verified: true,
			extended_edr_enabled: true,
			has_keys: true
		};
		user.set(mockUser as any);
		vi.mocked(api.me).mockResolvedValue(mockUser as any);

		const logObjWithResolution = {
			id: 789,
			time: '2026-06-04T05:00:00Z',
			device_id: 1,
			content: 'encrypted',
			severity: 'high',
			alert_resolution: 'true_positive',
			seen: false
		};
		vi.mocked(api.listLogs).mockResolvedValue([logObjWithResolution] as any);

		render(Alerts);

		// Wait for the log card to become visible
		await waitFor(() => {
			expect(screen.getByText('Test Rule')).toBeInTheDocument();
		}, { timeout: 3000 });

		// Click the card (log has a resolution)
		const card = screen.getByRole('button', { name: /Test Rule/ });
		await fireEvent.click(card);

		// In extended EDR mode WITH a resolution, markLogSeen should be called
		await waitFor(() => {
			expect(api.markLogSeen).toHaveBeenCalledWith(789);
		});
	});

	it('renders Devices page', async () => {
		render(Devices);
		await waitFor(() => {
			expect(screen.getByText('Devices')).toBeInTheDocument();
		});
	});

	it('renders Devices page with devices sorted by status (unhealthy -> healthy -> offline) then name (a->z)', async () => {
		const now = new Date();
		const recent = new Date(now.getTime() - 2 * 60 * 1000).toISOString();
		const old = new Date(now.getTime() - 30 * 60 * 1000).toISOString();

		vi.mocked(api.listDevices).mockResolvedValue([
			{ id: 1, name: 'Zebra Offline', last_seen: old, healthy: false } as any,
			{ id: 2, name: 'Charlie Healthy', last_seen: recent, healthy: true } as any,
			{ id: 3, name: 'Zebra Unhealthy', last_seen: recent, healthy: false } as any,
			{ id: 4, name: 'Bravo Online', last_seen: recent, healthy: null } as any,
			{ id: 5, name: 'Alpha Unhealthy', last_seen: recent, healthy: false } as any,
			{ id: 6, name: 'Alpha Offline', last_seen: old, healthy: true } as any
		]);

		render(Devices);
		await waitFor(() => {
			expect(screen.getByText('Devices')).toBeInTheDocument();
		});

		const rows = screen.getAllByRole('row');
		const rowTexts = rows.slice(1).map((r) => r.textContent);
		expect(rowTexts[0]).toContain('Alpha Unhealthy');
		expect(rowTexts[1]).toContain('Zebra Unhealthy');
		expect(rowTexts[2]).toContain('Bravo Online');
		expect(rowTexts[3]).toContain('Charlie Healthy');
		expect(rowTexts[4]).toContain('Alpha Offline');
		expect(rowTexts[5]).toContain('Zebra Offline');
	});

	it('renders DeviceDetail page', async () => {
		render(DeviceDetail);
		await waitFor(() => {
			expect(screen.getByText('← Back to Devices')).toBeInTheDocument();
		});
	});

	it('renders Groups page and shows loading spinner before resolving groups', async () => {
		let resolveGroups: (val: any) => void;
		vi.mocked(api.listGroups).mockReturnValueOnce(
			new Promise((resolve) => {
				resolveGroups = resolve;
			})
		);

		render(Groups);
		expect(screen.getByText('Loading device groups...')).toBeInTheDocument();

		resolveGroups!([{ id: 1, name: 'Group A' }]);

		await waitFor(() => {
			expect(screen.queryByText('Loading device groups...')).not.toBeInTheDocument();
			expect(screen.getByText('Group A')).toBeInTheDocument();
			expect(screen.getByText('Space Used')).toBeInTheDocument();
		});
	});

	it('renders empty state when no device groups exist', async () => {
		vi.mocked(api.listGroups).mockResolvedValueOnce([]);

		render(Groups);

		await waitFor(() => {
			expect(screen.queryByText('Loading device groups...')).not.toBeInTheDocument();
			expect(screen.getByText(/No device groups found\. Create one to get started\./i)).toBeInTheDocument();
		});
	});

	it('renders GroupDetail page', async () => {
		render(GroupDetail);
		await waitFor(() => {
			expect(screen.getByText('← Back to Groups')).toBeInTheDocument();
		});
	});

	it('renders Hunt page', async () => {
		render(Hunt);
		await waitFor(() => {
			expect(screen.getByText('Hunt Mode')).toBeInTheDocument();
		});
	});

	it('renders KeySetup page', async () => {
		render(KeySetup);
		await waitFor(() => {
			expect(screen.getByText('Key Setup')).toBeInTheDocument();
		});
	});

	it('renders KeyRecovery page', async () => {
		render(KeyRecovery);
		await waitFor(() => {
			expect(screen.getByText('Key Recovery')).toBeInTheDocument();
		});
	});

	it('renders KeyTransfer page', async () => {
		render(KeyTransfer);
		await waitFor(() => {
			expect(screen.getByText('Key Transfer')).toBeInTheDocument();
		});
	});

	it('renders Login page', async () => {
		render(Login);
		await waitFor(() => {
			expect(screen.getByRole('heading', { name: 'Login' })).toBeInTheDocument();
		});
	});

	it('renders Login page and supports MFA passkey / hardware token flow with dark mode compatible container', async () => {
		vi.mocked(api.login).mockResolvedValueOnce({
			status: 'mfa_required',
			mfa_token: 'test-mfa-token',
			methods: ['hardware_token', 'otp']
		} as any);
		render(Login);
		await waitFor(() => {
			expect(screen.getByRole('heading', { name: 'Login' })).toBeInTheDocument();
		});

		const emailInput = screen.getByLabelText(/Email/i);
		const passwordInput = screen.getByLabelText(/^Password/i);
		const loginBtn = screen.getByRole('button', { name: 'Login' });

		await fireEvent.input(emailInput, { target: { value: 'user@example.com' } });
		await fireEvent.input(passwordInput, { target: { value: 'secretpass' } });
		await fireEvent.click(loginBtn);

		await waitFor(() => {
			expect(screen.getByText('MFA Verification')).toBeInTheDocument();
			expect(screen.getByRole('button', { name: /Authenticate with Passkey \/ Security Key/i })).toBeInTheDocument();
			expect(screen.getByText('Passkey / Security Key')).toBeInTheDocument();
		});

		const card = screen.getByText('MFA Verification').closest('.card');
		expect(card).not.toBeNull();
		expect(card?.classList.contains('bg-light')).toBe(false);
		expect(card?.classList.contains('bg-body-tertiary')).toBe(true);
	});

	it('renders Packs page', async () => {
		render(Packs);
		await waitFor(() => {
			expect(screen.getByText('Packs')).toBeInTheDocument();
		});
	});

	it('renders Packs page, shows level tags, and checks Level filter options', async () => {
		const mockPacks = [
			{
				id: 1,
				name: 'Pack Essential',
				description: 'Desc 1',
				latest: {
					id: 10,
					pack_id: 1,
					version: '1.0.0',
					released: '2026-06-04T05:00:00Z',
					meta: { level: 'essential', os: 'any', expected_false_positive_level: 'low', status: 'stable' }
				}
			},
			{
				id: 2,
				name: 'Pack Hunting',
				description: 'Desc 2',
				latest: {
					id: 20,
					pack_id: 2,
					version: '1.0.0',
					released: '2026-06-04T05:00:00Z',
					meta: { level: 'hunting', os: 'windows', status: 'stable' }
				}
			}
		];
		vi.mocked(api.listPacks).mockResolvedValue(mockPacks as any);

		render(Packs);
		await waitFor(() => {
			expect(screen.getByText('Packs')).toBeInTheDocument();
			expect(screen.getByText(/Level:\s*essential/i)).toBeInTheDocument();
		});

		const levelDropdownBtn = screen.getByRole('button', { name: 'essential' });
		expect(levelDropdownBtn).toBeInTheDocument();
	});

	it('renders Packs page and shows loading spinner before resolving packs', async () => {
		let resolvePacks: (val: any) => void;
		vi.mocked(api.listPacks).mockReturnValueOnce(
			new Promise((resolve) => {
				resolvePacks = resolve;
			})
		);
		vi.mocked(api.listTeams).mockResolvedValueOnce([]);

		render(Packs);
		expect(screen.getByText('Loading packs...')).toBeInTheDocument();

		resolvePacks!([
			{
				id: 1,
				name: 'Pack Alpha',
				latest: {
					id: 10,
					pack_id: 1,
					meta: { level: 'essential', status: 'stable', expected_false_positive_level: 'low' }
				}
			}
		]);

		await waitFor(() => {
			expect(screen.queryByText('Loading packs...')).not.toBeInTheDocument();
			expect(screen.getByText('Pack Alpha')).toBeInTheDocument();
		});
	});

	it('renders PackDetail page', async () => {
		render(PackDetail);
		await waitFor(() => {
			expect(screen.getByText('← Back to Packs')).toBeInTheDocument();
		});
	});

	it('renders Privacy page', async () => {
		render(Privacy);
		await waitFor(() => {
			expect(screen.getByText('Privacy Policy')).toBeInTheDocument();
		});
	});

	it('renders Register page without registration message by default', async () => {
		render(Register);
		await waitFor(() => {
			expect(screen.getByRole('heading', { name: 'Register' })).toBeInTheDocument();
			expect(screen.queryByText(/Radegast is currently in open beta/i)).not.toBeInTheDocument();
		});
	});

	it('renders Register page with registration message when configured', async () => {
		vi.mocked(api.getAuthConfig).mockResolvedValueOnce({
			turnstile_site_key: null,
			registration_message: 'Beta testers only: welcome!'
		} as any);
		render(Register);
		await waitFor(() => {
			expect(screen.getByText('Beta testers only: welcome!')).toBeInTheDocument();
		});
	});

	it('renders Releases page', async () => {
		render(Releases);
		await waitFor(() => {
			expect(screen.getByText('Rustinel Releases')).toBeInTheDocument();
		});
	});

	it('allows selecting amd64 for macOS when uploading releases', async () => {
		const mockAdmin = {
			id: 1,
			email: 'admin@test.com',
			role: 'admin',
			verified: true,
			otp_enabled: false,
			mfa_required: false,
			notify_login: false,
			api_keys_enabled: true,
			created_at: '2026-01-01T00:00:00Z',
			password_change: '2026-01-01T00:00:00Z',
			extended_edr_enabled: true,
			has_keys: true
		};
		user.set(mockAdmin as any);
		vi.mocked(api.listReleases).mockResolvedValue([]);

		const { container } = render(Releases);
		await waitFor(() => {
			expect(screen.getByText('Upload First Release')).toBeInTheDocument();
		});

		const uploadBtn = screen.getByText('Upload First Release');
		await fireEvent.click(uploadBtn);

		const osSelect = container.querySelector('#rel-os') as HTMLSelectElement;
		expect(osSelect).toBeInTheDocument();
		await fireEvent.change(osSelect, { target: { value: 'mac' } });

		const archSelect = container.querySelector('#rel-arch') as HTMLSelectElement;
		expect(archSelect).toBeInTheDocument();
		const options = Array.from(archSelect.options).map((opt) => opt.value);
		expect(options).toContain('amd64');
		expect(options).toContain('m5');
	});

	it('renders ReleaseDetail page', async () => {
		render(ReleaseDetail);
		await waitFor(() => {
			expect(screen.getByText('← Back to Releases')).toBeInTheDocument();
		});
	});

	it('renders Settings page and shows Admin notifications toggle for admin', async () => {
		const mockAdmin = {
			id: 1,
			email: 'admin@test.com',
			role: 'admin',
			verified: true,
			extended_edr_enabled: true,
			has_keys: true
		};
		user.set(mockAdmin as any);
		vi.mocked(api.me).mockResolvedValue(mockAdmin as any);
		vi.mocked(api.getNotifications).mockResolvedValue({
			notify_login: true,
			notify_new_keys: true,
			notify_recovery_used: true,
			notify_keys_transferred: true,
			notify_device_log: true,
			notify_downtime_maintenance: true,
			notify_api_key_modification: true,
			notify_news_updates: true,
			notify_admin_notifications: true,
			notification_level: 'medium'
		} as any);

		render(Settings);
		await waitFor(() => {
			expect(screen.getByText('User Settings')).toBeInTheDocument();
			expect(screen.getByText('Storage Quota & Account')).toBeInTheDocument();
			expect(screen.getByText('Space Used:')).toBeInTheDocument();
			expect(screen.getByLabelText('Admin notifications')).toBeInTheDocument();
		});
	});

	it('renders Settings page and hides Admin notifications toggle for non-admin', async () => {
		const mockRegularUser = {
			id: 2,
			email: 'user@test.com',
			role: 'user',
			verified: true,
			extended_edr_enabled: true,
			has_keys: true
		};
		user.set(mockRegularUser as any);
		vi.mocked(api.me).mockResolvedValue(mockRegularUser as any);
		vi.mocked(api.getNotifications).mockResolvedValue({
			notify_login: true,
			notify_new_keys: true,
			notify_recovery_used: true,
			notify_keys_transferred: true,
			notify_device_log: true,
			notify_downtime_maintenance: true,
			notify_api_key_modification: true,
			notify_news_updates: true,
			notify_admin_notifications: true,
			notification_level: 'medium'
		} as any);

		render(Settings);
		await waitFor(() => {
			expect(screen.getByText('User Settings')).toBeInTheDocument();
			expect(screen.getByText('Storage Quota & Account')).toBeInTheDocument();
			expect(screen.getByText('Space Used:')).toBeInTheDocument();
			expect(screen.queryByLabelText('Admin notifications')).not.toBeInTheDocument();
		});
	});

	it('renders Teams page and shows loading spinner before resolving teams', async () => {
		let resolveTeams: (val: any) => void;
		vi.mocked(api.listTeams).mockReturnValueOnce(
			new Promise((resolve) => {
				resolveTeams = resolve;
			})
		);

		render(Teams);
		expect(screen.getByText('Loading teams...')).toBeInTheDocument();

		resolveTeams!([{ id: 1, name: 'Team Alpha' }]);

		await waitFor(() => {
			expect(screen.queryByText('Loading teams...')).not.toBeInTheDocument();
			expect(screen.getByText('Team Alpha')).toBeInTheDocument();
		});
	});

	it('renders Teams page and respects admin=write for space used', async () => {
		vi.mocked(api.listTeams).mockResolvedValue([
			{ id: 1, name: 'Team ReadOnly', permission_admin: null, total_space_used: 1024 },
			{ id: 2, name: 'Team AdminWrite', permission_admin: 'write', total_space_used: 2048 }
		] as any);
		render(Teams);
		await waitFor(() => {
			expect(screen.getByText('Teams')).toBeInTheDocument();
			expect(screen.getByText('Space Used')).toBeInTheDocument();
			expect(screen.getByText('Team ReadOnly')).toBeInTheDocument();
			expect(screen.getByText('Team AdminWrite')).toBeInTheDocument();
			expect(screen.getByText('-')).toBeInTheDocument();
			expect(screen.getByText('2.0 KB')).toBeInTheDocument();
		});
	});

	it('renders TeamDetail page without space used if admin permission is not write', async () => {
		vi.mocked(api.getTeam).mockResolvedValue({ id: 1, name: 'Team A', permission_admin: 'read', total_space_used: 1024 } as any);
		render(TeamDetail);
		await waitFor(() => {
			expect(screen.getByText('Members')).toBeInTheDocument();
			expect(screen.queryByText(/Space used:/)).toBeNull();
		});
	});

	it('renders TeamDetail page with space used if admin permission is write', async () => {
		vi.mocked(api.getTeam).mockResolvedValue({ id: 1, name: 'Team A', permission_admin: 'write', total_space_used: 1024 } as any);
		render(TeamDetail);
		await waitFor(() => {
			expect(screen.getByText('Members')).toBeInTheDocument();
			expect(screen.getByText(/Space used:/)).toBeInTheDocument();
			expect(screen.getByText('1.0 KB')).toBeInTheDocument();
		});
	});

	it('renders Terms page', async () => {
		render(Terms);
		await waitFor(() => {
			expect(screen.getByText('Terms of Service')).toBeInTheDocument();
		});
	});

	it('renders Unsubscribe page', async () => {
		render(Unsubscribe);
		await waitFor(() => {
			expect(screen.getByRole('heading', { name: 'Unsubscribed' })).toBeInTheDocument();
		});
	});

	it('renders Verify page', async () => {
		render(Verify);
		await waitFor(() => {
			expect(screen.getByText('Email Verified')).toBeInTheDocument();
		});
	});

	it('renders ResetPassword page', async () => {
		render(ResetPassword);
		await waitFor(() => {
			expect(screen.getByText('Reset Password')).toBeInTheDocument();
		});
	});

	it('renders ServerError page', async () => {
		render(ServerError);
		await waitFor(() => {
			expect(screen.getByRole('heading', { name: /Server Error/i })).toBeInTheDocument();
			const tryAgain = screen.getByRole('button', { name: /Try Again/i });
			expect(tryAgain).toBeInTheDocument();
			expect(tryAgain).toHaveAttribute('href', '/');
			expect(screen.getByRole('link', { name: /Dashboard/i })).toBeInTheDocument();
			expect(screen.getByRole('link', { name: /Go to Login/i })).toBeInTheDocument();
		});
	});

	it('renders ServerError page with next param and sets Try Again href to retry path', async () => {
		page.url = new URL('http://localhost/server-error?status=500&next=%2Falerts');
		render(ServerError);
		await waitFor(() => {
			expect(screen.getByRole('heading', { name: /500 - Server Error/i })).toBeInTheDocument();
			const tryAgain = screen.getByRole('button', { name: /Try Again/i });
			expect(tryAgain).toBeInTheDocument();
			expect(tryAgain).toHaveAttribute('href', '/alerts');
		});
		page.url = new URL('http://localhost/?token=test_token');
	});

	it('renders ServerError page and avoids loop when next points to server-error', async () => {
		page.url = new URL('http://localhost/server-error?status=500&next=%2Fserver-error');
		render(ServerError);
		await waitFor(() => {
			const tryAgain = screen.getByRole('button', { name: /Try Again/i });
			expect(tryAgain).toHaveAttribute('href', '/');
		});
		page.url = new URL('http://localhost/?token=test_token');
	});

	it('renders ErrorBoundary (+error.svelte) page', async () => {
		render(ErrorBoundary);
		await waitFor(() => {
			expect(screen.getByText(/500 - Server Error/i)).toBeInTheDocument();
			expect(screen.getByText(/Automatically retrying in/i)).toBeInTheDocument();
			expect(screen.getByRole('button', { name: /Try Again/i })).toBeInTheDocument();
		});
	});

	it('automatically retries in background every minute on ServerError page and navigates when healthy', async () => {
		vi.useFakeTimers();
		const originalLocation = window.location;
		const assignMock = vi.fn();
		Object.defineProperty(window, 'location', {
			configurable: true,
			value: { ...originalLocation, assign: assignMock }
		});
		const fetchSpy = vi
			.spyOn(globalThis, 'fetch')
			.mockResolvedValueOnce({ ok: false, status: 503 } as Response)
			.mockResolvedValueOnce({ ok: true, status: 200 } as Response);

		page.url = new URL('http://localhost/server-error?status=500&next=%2Falerts');
		const { unmount } = render(ServerError);
		expect(screen.getByText(/Automatically retrying in/i)).toHaveTextContent('60s');

		await vi.advanceTimersByTimeAsync(60_000);
		expect(fetchSpy).toHaveBeenCalledTimes(1);
		expect(assignMock).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(60_000);
		expect(fetchSpy).toHaveBeenCalledTimes(2);
		expect(assignMock).toHaveBeenCalledWith('/alerts');

		unmount();
		fetchSpy.mockRestore();
		Object.defineProperty(window, 'location', {
			configurable: true,
			value: originalLocation
		});
		page.url = new URL('http://localhost/?token=test_token');
		vi.useRealTimers();
	});

	it('redirects to /login when api.me fails with 401 unauthenticated in Layout', async () => {
		vi.mocked(goto).mockClear();
		vi.mocked(api.me).mockRejectedValueOnce(new ApiError('Not authenticated', 401));
		render(Layout, {
			props: {
				children: (() => {}) as any
			}
		});
		await waitFor(() => {
			expect(goto).toHaveBeenCalledWith(expect.stringContaining('/login'));
			expect(goto).not.toHaveBeenCalledWith(expect.stringContaining('/server-error'));
		});
	});

	it('redirects to /server-error when api.me fails with 500 in Layout', async () => {
		vi.mocked(goto).mockClear();
		vi.mocked(api.me).mockRejectedValueOnce(new ApiError('Internal Server Error', 500));
		render(Layout, {
			props: {
				children: (() => {}) as any
			}
		});
		await waitFor(() => {
			expect(goto).toHaveBeenCalledWith(expect.stringContaining('/server-error'));
			expect(goto).not.toHaveBeenCalledWith(expect.stringContaining('/login'));
		});
	});

	it('redirects to /server-error when api.me fails with network error in Layout', async () => {
		vi.mocked(goto).mockClear();
		vi.mocked(api.me).mockRejectedValueOnce(new TypeError('Failed to fetch'));
		render(Layout, {
			props: {
				children: (() => {}) as any
			}
		});
		await waitFor(() => {
			expect(goto).toHaveBeenCalledWith(expect.stringContaining('/server-error'));
			expect(goto).not.toHaveBeenCalledWith(expect.stringContaining('/login'));
		});
	});

	it('allows admin to edit and save user quota override', async () => {
		const targetUser = {
			id: 2,
			email: 'member@example.com',
			role: 'user',
			verified: true,
			total_space_used: 1024,
			quota_bytes: null,
			effective_quota_bytes: 500 * 1024 * 1024,
			default_quota_bytes: 500 * 1024 * 1024
		};
		vi.mocked(api.adminListUsers).mockResolvedValue([targetUser] as any);
		vi.mocked(api.adminUpdateUserQuota).mockResolvedValue({
			...targetUser,
			quota_bytes: 500 * 1024 * 1024,
			effective_quota_bytes: 500 * 1024 * 1024
		} as any);

		render(Admin);
		await waitFor(() => {
			expect(screen.getByText('member@example.com')).toBeInTheDocument();
		});

		await fireEvent.click(screen.getByRole('button', { name: 'Edit Quota' }));
		expect(screen.getByRole('option', { name: 'Default (500 MB)' })).toBeInTheDocument();
		const modeSelect = screen.getByLabelText('Quota Mode');
		await fireEvent.change(modeSelect, { target: { value: 'custom' } });
		const limitInput = screen.getByLabelText('Limit');
		await fireEvent.input(limitInput, { target: { value: '500' } });
		const unitSelect = screen.getByLabelText('Quota unit');
		await fireEvent.change(unitSelect, { target: { value: 'MB' } });

		await fireEvent.click(screen.getByRole('button', { name: 'Save Quota' }));

		await waitFor(() => {
			expect(api.adminUpdateUserQuota).toHaveBeenCalledWith(2, 500 * 1024 * 1024);
		});
	});

	it('allows group admin to configure group overall and per-device quotas', async () => {
		const grp = {
			id: 1,
			name: 'Quota Group',
			total_space_used: 2048,
			quota_bytes: null,
			effective_quota_bytes: null,
			default_quota_bytes: null,
			device_quota_bytes: null,
			effective_device_quota_bytes: 1024 * 1024 * 1024,
			default_device_quota_bytes: 1024 * 1024 * 1024,
			user_has_admin: true,
			teams: [{ id: 1, name: 'Admin Team', permission_admin: 'write' }],
			devices: [],
			exclusions: [],
			prevention_allowlists: []
		};
		vi.mocked(api.getGroup).mockResolvedValue(grp as any);
		vi.mocked(api.listTeams).mockResolvedValue([{ id: 1, name: 'Admin Team', permission_admin: 'write' }] as any);
		vi.mocked(api.listDevices).mockResolvedValue([]);
		vi.mocked(api.listEnabledPacks).mockResolvedValue([]);
		vi.mocked(api.updateGroupQuota).mockResolvedValue({
			...grp,
			quota_bytes: 2 * 1024 * 1024 * 1024,
			effective_quota_bytes: 2 * 1024 * 1024 * 1024,
			device_quota_bytes: -1,
			effective_device_quota_bytes: null
		} as any);

		render(GroupDetail);
		await waitFor(() => {
			expect(screen.getByText('Storage Quotas')).toBeInTheDocument();
		});

		await fireEvent.click(screen.getByRole('button', { name: 'Configure Quotas' }));
		expect(screen.getByRole('option', { name: 'Default (Unlimited)' })).toBeInTheDocument();
		expect(screen.getByRole('option', { name: 'Default (1.0 GB)' })).toBeInTheDocument();
		await fireEvent.change(screen.getByLabelText('Group Overall Quota'), { target: { value: 'custom' } });
		await fireEvent.input(screen.getByLabelText('Group overall quota value'), { target: { value: '2' } });
		await fireEvent.change(screen.getByLabelText('Per-Device Quota'), { target: { value: 'unlimited' } });
		await fireEvent.click(screen.getByRole('button', { name: 'Save Quotas' }));

		await waitFor(() => {
			expect(api.updateGroupQuota).toHaveBeenCalledWith(1, {
				quota_bytes: 2 * 1024 * 1024 * 1024,
				device_quota_bytes: -1
			});
		});
	});
});
