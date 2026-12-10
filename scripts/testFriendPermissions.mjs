/*
 * Run with the Auth and Firestore emulators:
 * firebase emulators:exec --project degree-planner-d8f8d --only auth,firestore \
 *   'node scripts/testFriendPermissions.mjs'
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { deleteApp, initializeApp } from 'firebase/app';
import {
	connectAuthEmulator,
	createUserWithEmailAndPassword,
	getAuth,
	updateProfile
} from 'firebase/auth';
import {
	collection,
	connectFirestoreEmulator,
	doc,
	getDocFromServer,
	getDocsFromServer,
	getFirestore,
	serverTimestamp,
	setDoc,
	updateDoc
} from 'firebase/firestore';
import {
	findFriendInvite,
	getOrCreateFriendCode,
	respondToFriendRequest,
	sendFriendRequest,
	watchFriendRequests
} from '../src/lib/friends.ts';

const tag = randomUUID();
const apps = [];
async function makeAccount(name) {
	const app = initializeApp(
		{ apiKey: 'demo-key', projectId: 'degree-planner-d8f8d' },
		name || 'guest'
	);
	apps.push(app);
	const db = getFirestore(app);
	connectFirestoreEmulator(db, '127.0.0.1', 8080);
	const auth = getAuth(app);
	connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
	if (!name) return { db };
	const { user } = await createUserWithEmailAndPassword(
		auth,
		name + tag + '@example.test',
		'not-a-real-password'
	);
	await updateProfile(user, { displayName: name });
	await user.getIdToken(true);
	return { user, db };
}

const denied = (operation) =>
	assert.rejects(operation, { code: 'permission-denied' });

function waitForRequests(account, predicate) {
	return new Promise((resolve, reject) => {
		const timer = setTimeout(() => {
			stop();
			reject(new Error('Timed out waiting for requests'));
		}, 8000);
		const stop = watchFriendRequests(
			account.db,
			account.user.uid,
			(requests) => {
				if (predicate(requests)) {
					clearTimeout(timer);
					stop();
					resolve(requests);
				}
			},
			(error) => {
				clearTimeout(timer);
				stop();
				reject(error);
			}
		);
	});
}

try {
	const [alice, bob, outsider, guest] = await Promise.all([
		makeAccount('Alice'),
		makeAccount('Bob'),
		makeAccount('Outsider'),
		makeAccount('')
	]);
	const [code, duplicateCode] = await Promise.all([
		getOrCreateFriendCode(alice.db, alice.user),
		getOrCreateFriendCode(alice.db, alice.user)
	]);
	assert.equal(code, duplicateCode);
	assert.match(code, /^[0-9A-HJKMNP-TV-Z]{10}$/);
	const bobCode = await getOrCreateFriendCode(bob.db, bob.user);
	const invite = await findFriendInvite(bob.db, code);
	assert.equal(invite?.name, 'Alice');
	await denied(findFriendInvite(guest.db, code));
	await denied(getDocsFromServer(collection(bob.db, 'stagingFriendCodes')));
	await denied(
		getDocFromServer(doc(bob.db, 'stagingFriendProfiles', alice.user.uid))
	);

	const alicePlan = (db) => doc(db, 'users', alice.user.uid);
	await setDoc(alicePlan(alice.db), { fixture: true });
	assert.equal(
		(await getDocFromServer(alicePlan(alice.db))).get('fixture'),
		true
	);
	await denied(getDocFromServer(alicePlan(bob.db)));
	await denied(setDoc(alicePlan(bob.db), { fixture: false }));

	const id = bob.user.uid + ':' + alice.user.uid;
	const requestDoc = (db) => doc(db, 'stagingFriendRequests', id);
	await denied(
		setDoc(requestDoc(bob.db), {
			from: bob.user.uid,
			to: alice.user.uid,
			fromName: 'Someone else',
			toName: 'Alice',
			status: 'pending',
			code,
			sentAt: serverTimestamp()
		})
	);
	await sendFriendRequest(bob.db, bob.user, invite);
	const [pending] = await waitForRequests(alice, (requests) =>
		requests.some((r) => r.status === 'pending')
	);
	assert.equal(pending.fromName, 'Bob');
	await denied(
		sendFriendRequest(
			alice.db,
			alice.user,
			await findFriendInvite(alice.db, bobCode)
		)
	);
	await denied(getDocFromServer(requestDoc(outsider.db)));
	await denied(
		getDocsFromServer(collection(outsider.db, 'stagingFriendRequests'))
	);
	await denied(updateDoc(requestDoc(bob.db), { status: 'accepted' }));
	await denied(
		updateDoc(requestDoc(alice.db), { status: 'accepted', fromName: 'Forged' })
	);
	await respondToFriendRequest(alice.db, pending, 'accepted');
	const after = await Promise.all(
		[alice, bob].map((account) =>
			waitForRequests(account, (rows) =>
				rows.some((r) => r.status === 'accepted')
			)
		)
	);
	assert.ok(
		after.every((rows) => rows.find((r) => r.id === id)?.status === 'accepted')
	);
	await denied(getDocFromServer(alicePlan(bob.db)));
	console.log(
		'Passed: stable code, private lookup, request, acceptance, two-account visibility, and unchanged private plan access'
	);
} finally {
	await Promise.all(apps.map(deleteApp));
}
