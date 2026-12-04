import { test } from 'vitest';
import { requestBatch } from './SAPTransport.mjs';

test(
	'Read exact bilingual 2024 Data Science curriculum roots',
	{ timeout: 60_000 },
	async ({ expect }) => {
		const periods = ['200', '201', '202'];
		const parent = 'SC00001453';
		const queries = periods.map((period) => ({
			'sap-client': '700',
			$filter: `ParentOtjid eq '${parent}' and Peryr eq '2024' and Perid eq '${period}'`,
			$select: 'Otjid,ParentOtjid,Peryr,Perid,Stext'
		}));
		const [english, hebrew] = await Promise.all(
			['en', 'he'].map((language) =>
				requestBatch('TreeOnDemandSet', queries, language)
			)
		);
		for (const [i, period] of periods.entries()) {
			function roots(rows) {
				for (const row of rows) {
					expect([row.ParentOtjid, row.Peryr, row.Perid]).toEqual([
						parent,
						'2024',
						period
					]);
				}
				return rows
					.map((row) => row.Otjid)
					.filter((id) => !id.startsWith('SM'))
					.sort();
			}
			const en = roots(english[i]);
			expect(en.length).toBeGreaterThan(0);
			expect(roots(hebrew[i])).toEqual(en);
			console.info(`SAP 2024/${period} ${parent}: ${en.join(', ')}`);
		}
	}
);
