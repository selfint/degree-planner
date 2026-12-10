import {
	collection,
	doc,
	getDocFromServer,
	onSnapshot,
	query,
	runTransaction,
	serverTimestamp,
	setDoc,
	updateDoc,
	where,
	type DocumentData,
	type Firestore,
	type QueryDocumentSnapshot
} from 'firebase/firestore';
import type { User } from 'firebase/auth';

const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const codes = 'stagingFriendCodes';
const profiles = 'stagingFriendProfiles';
const requests = 'stagingFriendRequests';

export type FriendInvite = { uid: string; name: string; code: string };
export type FriendRequest = {
	id: string;
	from: string;
	to: string;
	fromName: string;
	toName: string;
	status: 'pending' | 'accepted' | 'declined';
};

export function parseFriendCode(input: string): string | undefined {
	const normal = input.trim().toUpperCase();
	return /^[0-9A-HJKMNP-TV-Z]{10}$/.test(normal) ? normal : undefined;
}

export function friendCodeFromHash(hash: string): string | undefined {
	return hash.startsWith('#friend=')
		? parseFriendCode(hash.slice(8))
		: undefined;
}

async function accountName(user: User) {
	const { claims } = await user.getIdTokenResult();
	const name = claims.name;
	return typeof name === 'string' && name.length > 0 && name.length <= 80
		? name
		: 'PlanIt';
}

export async function getOrCreateFriendCode(
	db: Firestore,
	user: User
): Promise<string> {
	const profile = doc(db, profiles, user.uid);
	const name = await accountName(user);
	for (let attempt = 0; attempt < 5; attempt++) {
		const bytes = crypto.getRandomValues(new Uint8Array(10));
		const code = Array.from(bytes, (byte) => alphabet[byte & 31]).join('');
		const result = await runTransaction(db, async (transaction) => {
			const saved = await transaction.get(profile);
			if (saved.exists()) {
				const prior = parseFriendCode(saved.get('code'));
				if (!prior) throw new Error('Invalid saved friend code');
				return prior;
			}
			const invitation = doc(db, codes, code);
			if ((await transaction.get(invitation)).exists()) return undefined;
			transaction.set(profile, { code });
			transaction.set(invitation, { uid: user.uid, name });
			return code;
		});
		if (result) return result;
	}
	throw new Error('Could not allocate a unique friend code');
}

export async function findFriendInvite(
	db: Firestore,
	code: string
): Promise<FriendInvite | undefined> {
	const snapshot = await getDocFromServer(doc(db, codes, code));
	if (!snapshot.exists()) return undefined;
	return { uid: snapshot.get('uid'), name: snapshot.get('name'), code };
}

export async function sendFriendRequest(
	db: Firestore,
	user: User,
	invite: FriendInvite
) {
	if (invite.uid === user.uid) throw new Error('Cannot add yourself');
	await setDoc(doc(db, requests, user.uid + ':' + invite.uid), {
		from: user.uid,
		to: invite.uid,
		fromName: await accountName(user),
		toName: invite.name,
		code: invite.code,
		status: 'pending',
		sentAt: serverTimestamp()
	});
}

export function watchFriendRequests(
	db: Firestore,
	uid: string,
	receive: (requests: FriendRequest[]) => void,
	fail: (error: Error) => void
) {
	const lists: Record<'from' | 'to', FriendRequest[]> = { from: [], to: [] };
	const ready = new Set<string>();
	const unsubs = (['from', 'to'] as const).map((field) =>
		onSnapshot(
			query(collection(db, requests), where(field, '==', uid)),
			(snapshot) => {
				lists[field] = snapshot.docs.map(
					(entry: QueryDocumentSnapshot<DocumentData>) => ({
						id: entry.id,
						from: entry.get('from'),
						to: entry.get('to'),
						fromName: entry.get('fromName'),
						toName: entry.get('toName'),
						status: entry.get('status')
					})
				);
				ready.add(field);
				if (ready.size === 2) receive([...lists.from, ...lists.to]);
			},
			fail
		)
	);
	return () => unsubs.forEach((unsubscribe) => unsubscribe());
}

export async function respondToFriendRequest(
	db: Firestore,
	request: FriendRequest,
	status: 'accepted' | 'declined'
) {
	await updateDoc(doc(db, requests, request.id), { status });
}
