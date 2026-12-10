import type { Meta, StoryObj } from '@storybook/sveltekit';
import { expect, within } from 'storybook/test';
import FriendsSection from '../../routes/app/(withCourseData)/settings/components/FriendsSection.svelte';
import { makeFirebase, routeState } from './fixtures';

const firebase = makeFirebase(true);
const meta = {
	title: 'Pages/Settings/Friends',
	component: FriendsSection,
	args: { firestore: firebase.firestore, account: firebase.auth.currentUser },
	parameters: {
		componentPath:
			'src/routes/app/(withCourseData)/settings/components/FriendsSection.svelte',
		sveltekit_experimental: routeState('/app/settings')
	}
} satisfies Meta<typeof FriendsSection>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Guest: Story = { args: { account: null } };

export const SignedIn: Story = {};

export const InviteQr: Story = {
	play: async ({ canvasElement, userEvent }) => {
		await userEvent.click(
			within(canvasElement).getByRole('button', {
				name: /Show invite QR|הצגת קוד הזמנה/
			})
		);
		const dialog = within(canvasElement).getByRole('dialog');
		await expect(await within(dialog).findByText('0123456789')).toBeVisible();
		await expect(within(dialog).getByRole('img')).toBeVisible();
	}
};
