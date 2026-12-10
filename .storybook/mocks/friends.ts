import type { FriendRequest } from '../../src/lib/friends';

const storyCode = '0123456789';

export function parseFriendCode(input: string) {
	const code = input.trim().toUpperCase();
	return /^[0-9A-HJKMNP-TV-Z]{10}$/.test(code) ? code : undefined;
}

export function friendCodeFromHash(hash: string) {
	return hash.startsWith('#friend=')
		? parseFriendCode(hash.slice(8))
		: undefined;
}

export async function getOrCreateFriendCode() {
	return storyCode;
}

export async function findFriendInvite(_db: unknown, code: string) {
	return code === storyCode
		? { uid: 'storybook-inviter', name: 'Alex', code }
		: undefined;
}

export function watchFriendRequests(
	_db: unknown,
	_uid: string,
	receive: (rows: FriendRequest[]) => void
) {
	receive([]);
	return () => {};
}

export async function sendFriendRequest() {}
export async function respondToFriendRequest() {}
