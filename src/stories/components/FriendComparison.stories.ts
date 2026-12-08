import type { Meta, StoryObj } from '@storybook/sveltekit';
import FriendComparison from '$lib/components/FriendComparison.svelte';

const meta = {
	title: 'Planner/Friend comparison',
	component: FriendComparison,
	parameters: { componentPath: 'src/lib/components/FriendComparison.svelte' },
	args: { comparison: [], courses: {}, he: false, onTry: () => {} }
} satisfies Meta<typeof FriendComparison>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};
export const Choices: Story = {
	args: {
		comparison: [
			{ code: '02340124', names: ['Dana', 'Noa'], shared: true },
			{ code: '02340218', names: ['Noa'], shared: false }
		],
		courses: {
			'02340124': {
				code: '02340124',
				name: 'Introduction to Systems Programming'
			},
			'02340218': { code: '02340218', name: 'Data Structures 1' }
		}
	}
};
export const Hebrew: Story = {
	args: {
		...Choices.args,
		he: true,
		comparison: [{ code: '02340218', names: ['נועה'], shared: false }],
		courses: { '02340218': { code: '02340218', name: 'מבני נתונים 1' } }
	}
};
