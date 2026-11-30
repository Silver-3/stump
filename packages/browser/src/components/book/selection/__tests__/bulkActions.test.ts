import {
	BULK_BATCH_SIZE,
	BulkBookTarget,
	getMarkAsReadTargets,
	getMarkAsUnreadTargets,
	pluralizeBooks,
	runInBatches,
	summarizeResults,
} from '../bulkActions'
import { getRangeIds } from '../rangeSelect'

const target = (id: string, isReading: boolean, hasHistory: boolean): BulkBookTarget => ({
	id,
	isReading,
	hasHistory,
})

describe('bulk book action eligibility', () => {
	const untouched = target('untouched', false, false)
	const reading = target('reading', true, false)
	const completed = target('completed', false, true)
	const rereading = target('rereading', true, true)
	const all = [untouched, reading, completed, rereading]

	it('marks as read only books in progress or without history', () => {
		expect(getMarkAsReadTargets(all).map((t) => t.id)).toEqual([
			'untouched',
			'reading',
			'rereading',
		])
	})

	it('skips already completed books so reads do not pile up', () => {
		expect(getMarkAsReadTargets([completed])).toEqual([])
	})

	it('marks as unread only books in progress or with history', () => {
		expect(getMarkAsUnreadTargets(all).map((t) => t.id)).toEqual([
			'reading',
			'completed',
			'rereading',
		])
	})

	it('has nothing to mark unread for untouched books', () => {
		expect(getMarkAsUnreadTargets([untouched])).toEqual([])
	})
})

describe('runInBatches', () => {
	it('never has more than the batch size in flight and keeps input order', async () => {
		let inFlight = 0
		let maxInFlight = 0
		const items = Array.from({ length: BULK_BATCH_SIZE * 2 + 1 }, (_, i) => i)

		const results = await runInBatches(items, async (item) => {
			inFlight++
			maxInFlight = Math.max(maxInFlight, inFlight)
			await new Promise((resolve) => setTimeout(resolve, 1))
			inFlight--
			return item
		})

		expect(maxInFlight).toBe(BULK_BATCH_SIZE)
		expect(results.map((r) => (r.status === 'fulfilled' ? r.value : null))).toEqual(items)
	})

	it('settles every item even when some reject', async () => {
		const results = await runInBatches([1, 2, 3, 4, 5, 6, 7], async (item) => {
			if (item % 3 === 0) throw new Error(`failed ${item}`)
			return item
		})

		expect(results).toHaveLength(7)
		expect(summarizeResults(results)).toEqual({ failed: 2, succeeded: 5 })
	})

	it('handles an empty list', async () => {
		expect(await runInBatches([], async () => undefined)).toEqual([])
	})
})

describe('pluralizeBooks', () => {
	it('pluralizes', () => {
		expect(pluralizeBooks(1)).toBe('1 book')
		expect(pluralizeBooks(0)).toBe('0 books')
		expect(pluralizeBooks(12)).toBe('12 books')
	})
})

describe('getRangeIds', () => {
	const ids = ['a', 'b', 'c', 'd', 'e']

	it('returns an inclusive range in either direction', () => {
		expect(getRangeIds(ids, 1, 3)).toEqual(['b', 'c', 'd'])
		expect(getRangeIds(ids, 3, 1)).toEqual(['b', 'c', 'd'])
		expect(getRangeIds(ids, 2, 2)).toEqual(['c'])
	})

	it('returns nothing for an unknown index', () => {
		expect(getRangeIds(ids, -1, 2)).toEqual([])
	})
})
