import type { Meta, StoryObj } from '@storybook/sveltekit';
import FriendsPage from '$lib/components/FriendCircles.svelte';
import { baseRouteData, routeState } from './fixtures';

const exampleCourses: CourseData = {
	'02340124': { code: '02340124', name: 'Introduction to Systems Programming' },
	'02340141': { code: '02340141', name: 'Combinatorics for Computer Science' },
	'02340218': { code: '02340218', name: 'Data Structures 1' }
};

const meta = {
	title: 'Pages/Friends',
	component: FriendsPage,
	args: {
		data: {
			...baseRouteData,
			courseData: Promise.resolve(exampleCourses),
			getCourseData: async (code: string) => exampleCourses[code] ?? { code }
		},
		storyPreview: true
	},
	parameters: {
		componentPath: 'src/lib/components/FriendCircles.svelte',
		covers: ['src/routes/app/(withCourseData)/friends/+page.svelte'],
		sveltekit_experimental: routeState('/app/friends')
	}
} satisfies Meta<typeof FriendsPage>;

export default meta;
type Story = StoryObj<typeof meta>;
export const Overview: Story = {};
