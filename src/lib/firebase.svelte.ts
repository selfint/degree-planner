import { markPersistedPlan } from './ownSavedPlanView';
import { analyticsEnabled } from './deploymentEnvironment';
import { observeAnalyticsAuth } from './analyticsAuth';
import { initializeApp, type FirebaseApp } from 'firebase/app';
import { browser } from '$app/environment';
import {
	getAuth,
	connectAuthEmulator,
	type Auth as FirebaseAuth,
	signInWithPopup,
	GoogleAuthProvider,
	browserLocalPersistence
} from 'firebase/auth';
import type { Analytics as FirebaseAnalytics } from 'firebase/analytics';
import { assertPlanWritable } from '$lib/planAccess';
import {
	getFirestore,
	type Firestore as FirebaseFirestore,
	connectFirestoreEmulator,
	type DocumentReference,
	type Unsubscribe as FirestoreUnsubscribe
} from 'firebase/firestore';
import {
	collection,
	getDoc,
	doc,
	setDoc,
	type QueryDocumentSnapshot
} from 'firebase/firestore';
import type { StorageMethod } from './stores.svelte';
import { onSnapshot } from 'firebase/firestore';

const firebaseConfig = {
	apiKey: 'AIzaSyBU4Z-kNIh2B1pVy5QZMuZsY9NqTp487i4',
	authDomain: 'degree-planner-d8f8d.firebaseapp.com',
	projectId: 'degree-planner-d8f8d',
	storageBucket: 'degree-planner-d8f8d.firebasestorage.app',
	messagingSenderId: '625307050657',
	appId: '1:625307050657:web:9c6134abdc1ac0fc5cc6e0',
	measurementId: 'G-9XWSYCZWZX'
};

export type FirebaseServices = {
	app: FirebaseApp;
	auth: FirebaseAuth;
	firestore: FirebaseFirestore;
	analytics?: FirebaseAnalytics;
};

type FirestoreData =
	| {
			version: 2;
			semesters: string[];
			currentSemester: number;
			wishlist: string[];
			degree: [string, string, string] | null;
			path: string | null;
	  }
	| {
			version: 3;
			exemptions: string[];
			semesters: string[];
			currentSemester: number;
			wishlist: string[];
			degree: [string, string, string] | null;
			path: string | null;
	  }
	| {
			version: 4;
			exemptions: string[];
			semesters: string[];
			currentSemester: number;
			wishlist: string[];
			degree: [string, string, string] | null;
			path: string | null;
	  };

export async function initFirebase(): Promise<FirebaseServices> {
	const app = initializeApp(firebaseConfig);

	const auth = getAuth(app);
	const firestore = getFirestore(app);

	if (!import.meta.env.PROD) {
		connectAuthEmulator(auth, 'http://127.0.0.1:9099');
		connectFirestoreEmulator(firestore, '127.0.0.1', 8080);
	}

	await auth.setPersistence(browserLocalPersistence);
	if (browser) observeAnalyticsAuth(auth);

	const services: FirebaseServices = { app, auth, firestore };

	return services;
}

/** Optional instrumentation never delays console authentication or data boot. */
export async function startOptionalAnalytics(
	services: FirebaseServices
): Promise<void> {
	if (!analyticsEnabled || !browser || !navigator.onLine) return;
	try {
		const { isSupported, getAnalytics } = await import('firebase/analytics');
		if (await isSupported()) services.analytics = getAnalytics(services.app);
	} catch {
		/* Planning remains available when instrumentation is blocked. */
	}
}

function getUserDocRef(
	firebase: FirebaseServices
): DocumentReference<UserData> | undefined {
	if (firebase.auth.currentUser === null) {
		return undefined;
	}

	const courseSeparator = '-';
	function encodeSemesters(semesters: CourseCode[][]): string[] {
		return semesters.map((semester) => semester.join(courseSeparator));
	}

	function decodeSemesters(encodedSemesters: string[]): CourseCode[][] {
		return encodedSemesters.map((s) =>
			s.split(courseSeparator).filter((c) => c !== '')
		);
	}

	const users = collection(firebase.firestore, 'users').withConverter({
		toFirestore: (data: UserData) => {
			// Serialize the selected tuple without expanding the catalog's full
			// Degree union through the nullish expression.
			const degree: [string, string, string] | undefined = data.degree;
			const firestoreData: FirestoreData = {
				version: 4,
				exemptions: data.exemptions,
				semesters: encodeSemesters(
					data.semesters.length > 0 ? data.semesters : Array(12).fill([])
				),
				currentSemester: data.currentSemester ?? 0,
				wishlist: data.wishlist,
				degree: degree ?? null,
				path: data.path ?? null
			};

			return firestoreData;
		},
		fromFirestore: (snap: QueryDocumentSnapshot): UserData => {
			const data = snap.data() as FirestoreData;

			switch (data.version) {
				case 2:
					return {
						exemptions: [],
						semesters: decodeSemesters(data.semesters),
						currentSemester: data.currentSemester,
						wishlist: data.wishlist,
						degree: (data.degree ?? undefined) as Degree | undefined,
						path: data.path ?? undefined
					};

				case 3:
					return {
						exemptions: data.exemptions,
						semesters:
							data.semesters.length === 0
								? Array(12).fill([])
								: decodeSemesters(data.semesters),
						currentSemester: data.currentSemester,
						wishlist: data.wishlist,
						degree: (data.degree ?? undefined) as Degree | undefined,
						path: data.path ?? undefined
					};

				case 4:
					return {
						exemptions: data.exemptions,
						semesters: decodeSemesters(data.semesters),
						currentSemester: data.currentSemester,
						wishlist: data.wishlist,
						degree: (data.degree ?? undefined) as Degree | undefined,
						path: data.path ?? undefined
					};
			}
		}
	});

	const userDoc = doc(users, firebase.auth.currentUser.uid);

	return userDoc;
}

async function writeFirebase(
	firebase: FirebaseServices,
	data: UserData
): Promise<UserData> {
	const userDoc = getUserDocRef(firebase);
	if (userDoc === undefined) {
		throw new Error('Cannot save the cloud plan without a signed-in account');
	}

	assertPlanWritable();
	await setDoc(userDoc, data);

	return data;
}

async function readFirebase(
	firebase: FirebaseServices
): Promise<UserData | undefined> {
	const userDoc = getUserDocRef(firebase);
	if (userDoc === undefined) {
		return;
	}

	const snapshot = await getDoc(userDoc);
	const data = snapshot.data();
	return data && snapshot.metadata.hasPendingWrites === false
		? markPersistedPlan(data)
		: data;
}

export function buildFirebaseStorage(
	firebase: FirebaseServices
): StorageMethod {
	return {
		read: async () => {
			const remote = await readFirebase(firebase);
			if (remote !== undefined) {
				return remote;
			}

			return {
				exemptions: [],
				semesters: Array(12).fill([]),
				currentSemester: 0,
				wishlist: [],
				username: undefined,
				degree: undefined,
				path: undefined
			};
		},
		write: async (data) => writeFirebase(firebase, data)
	};
}

export function subscribeFirebase(
	firebase: FirebaseServices,
	onchange: (data: UserData) => unknown
): FirestoreUnsubscribe | undefined {
	const userDoc = getUserDocRef(firebase);
	if (userDoc === undefined) {
		return undefined;
	}

	return onSnapshot(userDoc, (doc) => {
		if (doc.exists()) {
			const data = doc.data();
			onchange(
				doc.metadata.hasPendingWrites === false ? markPersistedPlan(data) : data
			);
		}
	});
}

export async function signIn(firebase: FirebaseServices) {
	const result = await signInWithPopup(firebase.auth, new GoogleAuthProvider());

	const credential = GoogleAuthProvider.credentialFromResult(result);
	if (credential === null) {
		return;
	}
}
