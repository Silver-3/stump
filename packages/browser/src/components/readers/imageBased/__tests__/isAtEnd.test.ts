import { AT_END_THRESHOLD, isPagedAtEnd, isRangeAtEnd, isScrollAtEnd } from '../isAtEnd'

describe('isScrollAtEnd', () => {
	const base = { viewport: 800, content: 5000 }

	it('is false while far from the end', () => {
		expect(isScrollAtEnd({ ...base, position: 0 })).toBe(false)
		expect(isScrollAtEnd({ ...base, position: 4000 })).toBe(false)
	})

	it('is true within the threshold of the end', () => {
		expect(isScrollAtEnd({ ...base, position: 5000 - 800 - AT_END_THRESHOLD })).toBe(true)
		expect(isScrollAtEnd({ ...base, position: 5000 - 800 })).toBe(true)
	})

	it('is false just outside the threshold', () => {
		expect(isScrollAtEnd({ ...base, position: 5000 - 800 - AT_END_THRESHOLD - 1 })).toBe(false)
	})

	it('treats content shorter than the viewport as at the end', () => {
		expect(isScrollAtEnd({ position: 0, viewport: 800, content: 600 })).toBe(true)
	})
})

describe('isPagedAtEnd', () => {
	it('is true on the last page', () => {
		expect(isPagedAtEnd({ currentPage: 10, pages: 10 })).toBe(true)
	})

	it('is false before the last page', () => {
		expect(isPagedAtEnd({ currentPage: 9, pages: 10 })).toBe(false)
	})

	it('is true when the current page starts a final double spread', () => {
		const pageSets = [[0], [1, 2], [3, 4], [5, 6], [7, 8], [9]]
		expect(isPagedAtEnd({ currentPage: 10, pages: 10, pageSets })).toBe(true)

		const spread = [[0], [1, 2], [3, 4], [5, 6], [7, 8, 9]]
		expect(isPagedAtEnd({ currentPage: 8, pages: 10, pageSets: spread })).toBe(true)
		expect(isPagedAtEnd({ currentPage: 6, pages: 10, pageSets: spread })).toBe(false)
	})

	it('is false for an empty book', () => {
		expect(isPagedAtEnd({ currentPage: 1, pages: 0 })).toBe(false)
	})
})

describe('isRangeAtEnd', () => {
	it('is true once the last page is in range', () => {
		expect(isRangeAtEnd(9, 10)).toBe(true)
		expect(isRangeAtEnd(12, 10)).toBe(true)
	})

	it('is false before the last page', () => {
		expect(isRangeAtEnd(8, 10)).toBe(false)
		expect(isRangeAtEnd(0, 10)).toBe(false)
	})

	it('is false for an empty book', () => {
		expect(isRangeAtEnd(0, 0)).toBe(false)
	})
})
