import { beforeEach, describe, expect, it, vi } from 'vitest';
import { observeAnalyticsAuth } from './analyticsAuth';

const mocks = vi.hoisted(() => ({
	app: {},
	auth: {
		setPersistence: vi.fn(),
		currentUser: { uid: 'test-user' } as { uid: string } | null
	},
	firestore: {},
	analytics: {},
	isSupported: vi.fn(),
	getAnalytics: vi.fn(),
	withConverter:
		vi.fn<(converter: { toFirestore(data: UserData): unknown }) => object>()
}));

const policy = vi.hoisted(() => ({ analyticsEnabled: true }));
vi.mock('./deploymentEnvironment', () => policy);

vi.mock('./analyticsAuth', () => ({ observeAnalyticsAuth: vi.fn() }));

vi.mock('$app/environment', () => ({ browser: true }));
vi.mock('firebase/app', () => ({ initializeApp: () => mocks.app }));
vi.mock('firebase/auth', () => ({
	getAuth: () => mocks.auth,
	connectAuthEmulator: vi.fn(),
	browserLocalPersistence: {},
	signInWithPopup: vi.fn(),
	GoogleAuthProvider: vi.fn()
}));
vi.mock('firebase/firestore', () => ({
	getFirestore: () => mocks.firestore,
	connectFirestoreEmulator: vi.fn(),
	collection: () => ({ withConverter: mocks.withConverter }),
	getDoc: vi.fn(),
	doc: vi.fn(),
	setDoc: vi.fn(),
	onSnapshot: vi.fn()
}));
vi.mock('firebase/analytics', () => ({
	isSupported: mocks.isSupported,
	getAnalytics: mocks.getAnalytics
}));

import {
	buildFirebaseStorage,
	initFirebase,
	startOptionalAnalytics
} from './firebase.svelte';

beforeEach(async () => {
	vi.resetAllMocks();
	const { doc } = await import('firebase/firestore');
	vi.mocked(doc).mockReturnValue({} as never);
	policy.analyticsEnabled = true;
	mocks.auth.currentUser = { uid: 'test-user' };
	mocks.auth.setPersistence.mockResolvedValue(undefined);
	mocks.isSupported.mockResolvedValue(false);
	mocks.getAnalytics.mockReturnValue(mocks.analytics);
});

describe('Firebase plan serialization', () => {
	const selectedDegree: Degree = [
		'2024_200',
		'00002120',
		'SC00001314_CG00006245'
	];

	it.each([undefined, selectedDegree])(
		'preserves persisted codes and serializes degree %j',
		async (degree) => {
			const services = await initFirebase();
			const data: UserData = {
				exemptions: ['09999997'],
				semesters: [['09999998', '02340124'], []],
				currentSemester: 1,
				wishlist: ['09999999'],
				degree,
				path: degree ? 'CG00006246' : undefined
			};
			await expect(buildFirebaseStorage(services).write(data)).resolves.toBe(
				data
			);
			const converter = mocks.withConverter.mock.calls[0][0];

			expect(converter.toFirestore(data)).toEqual({
				version: 4,
				exemptions: ['09999997'],
				semesters: ['09999998-02340124', ''],
				currentSemester: 1,
				wishlist: ['09999999'],
				degree: degree ?? null,
				path: degree ? 'CG00006246' : null
			});
		}
	);
});

it('rejects a cloud save after sign-out instead of treating it as saved', async () => {
	const { setDoc } = await import('firebase/firestore');
	const storage = buildFirebaseStorage(await initFirebase());
	mocks.auth.currentUser = null;

	const draft: UserData = {
		exemptions: [],
		semesters: [['02340124']],
		currentSemester: 0,
		wishlist: []
	};
	await expect(storage.write(draft)).rejects.toThrow(
		'Cannot save the cloud plan without a signed-in account'
	);
	expect(setDoc).not.toHaveBeenCalled();
});

describe('Firebase startup', () => {
	it('does not wait for an analytics support probe that never settles', async () => {
		mocks.isSupported.mockReturnValue(new Promise(() => {}));
		const services = await initFirebase();
		expect(services.auth).toBe(mocks.auth);
		expect(observeAnalyticsAuth).toHaveBeenCalledWith(mocks.auth);
		expect(services.firestore).toBe(mocks.firestore);
		expect(mocks.isSupported).not.toHaveBeenCalled();
	}, 250);

	it('does not fail startup when the analytics probe rejects', async () => {
		mocks.isSupported.mockRejectedValue(new Error('IndexedDB unavailable'));
		const services = await initFirebase();
		await expect(startOptionalAnalytics(services)).resolves.toBeUndefined();
		expect(mocks.getAnalytics).not.toHaveBeenCalled();
	});

	it('contains analytics initialization errors', async () => {
		mocks.isSupported.mockResolvedValue(true);
		mocks.getAnalytics.mockImplementation(() => {
			throw new Error('Analytics blocked');
		});
		const services = await initFirebase();
		await expect(startOptionalAnalytics(services)).resolves.toBeUndefined();
	});

	it('still waits for auth persistence instead of assuming a guest session', async () => {
		let resolvePersistence!: () => void;
		mocks.auth.setPersistence.mockReturnValue(
			new Promise<void>((resolve) => {
				resolvePersistence = resolve;
			})
		);
		let ready = false;
		const startup = initFirebase().then((services) => {
			ready = true;
			return services;
		});
		await Promise.resolve();
		await Promise.resolve();
		expect(ready).toBe(false);
		resolvePersistence();
		await startup;
		expect(ready).toBe(true);
	});

	it('does not swallow auth failures or switch storage to a guest account', async () => {
		mocks.auth.setPersistence.mockRejectedValue(new Error('Auth unavailable'));
		await expect(initFirebase()).rejects.toThrow('Auth unavailable');
	});
});

it('staging preserves Firebase auth and Firestore without probing or initializing GA', async () => {
	policy.analyticsEnabled = false;
	mocks.isSupported.mockResolvedValue(true);
	const services = await initFirebase();
	await startOptionalAnalytics(services);
	expect(services.auth).toBe(mocks.auth);
	expect(services.firestore).toBe(mocks.firestore);
	expect(mocks.auth.setPersistence).toHaveBeenCalledOnce();
	expect(observeAnalyticsAuth).toHaveBeenCalledWith(mocks.auth);
	expect(mocks.isSupported).not.toHaveBeenCalled();
	expect(mocks.getAnalytics).not.toHaveBeenCalled();
});

describe('persisted account snapshot provenance', () => {
	it.each([true, false])('read pending writes=%s', async (pending) => {
		const { getDoc } = await import('firebase/firestore');
		const { isPersistedPlan } = await import('./ownSavedPlanView');
		const data = {
			semesters: [['private-course']],
			wishlist: [],
			exemptions: [],
			currentSemester: 0
		} as UserData;
		vi.mocked(getDoc).mockResolvedValue({
			data: () => data,
			metadata: { hasPendingWrites: pending }
		} as never);
		const result = await buildFirebaseStorage(await initFirebase()).read();
		expect(isPersistedPlan(result)).toBe(!pending);
	});
	it('waits for server acknowledgement metadata before treating a snapshot as saved', async () => {
		const { onSnapshot } = await import('firebase/firestore');
		const { subscribeFirebase } = await import('./firebase.svelte');
		const { isPersistedPlan } = await import('./ownSavedPlanView');
		const change = vi.fn();
		subscribeFirebase(await initFirebase(), change);
		const callback = vi.mocked(onSnapshot).mock.calls[0][1] as unknown as (
			snapshot: unknown
		) => void;
		for (const pending of [true, false]) {
			callback({
				exists: () => true,
				data: () => ({
					semesters: [['private-course']],
					wishlist: [],
					exemptions: [],
					currentSemester: 0
				}),
				metadata: { hasPendingWrites: pending }
			});
			expect(isPersistedPlan(change.mock.lastCall![0])).toBe(!pending);
		}
	});
});
