import {
	aggregateBookMetadata,
	isOverviewEmpty,
	resolveSeriesOverview,
	seriesHasOverviewInfo,
} from '../seriesOverview'

describe('seriesHasOverviewInfo', () => {
	it('is false without series-level info', () => {
		expect(seriesHasOverviewInfo(null)).toBe(false)
		expect(seriesHasOverviewInfo({ summary: '', genres: [], writers: [] })).toBe(false)
		// publisher/year alone don't stop the fallback, matching mobile
		expect(seriesHasOverviewInfo({ publisher: 'Acme', year: 2020 })).toBe(false)
	})

	it('is true with a summary, description, genres, or writers', () => {
		expect(seriesHasOverviewInfo({ summary: 'hi' })).toBe(true)
		expect(seriesHasOverviewInfo({ descriptionFormatted: 'hi' })).toBe(true)
		expect(seriesHasOverviewInfo({ genres: ['Action'] })).toBe(true)
		expect(seriesHasOverviewInfo({ writers: ['Someone'] })).toBe(true)
	})
})

describe('aggregateBookMetadata', () => {
	it('aggregates from book metadata', () => {
		const result = aggregateBookMetadata([
			null,
			{ summary: '  ', genres: ['Action', ' Drama '], year: 2021, publisher: '' },
			{
				summary: 'First real summary',
				genres: ['Drama', 'Comedy'],
				writers: ['W1'],
				pencillers: ['P1'],
				characters: ['C1'],
				publisher: 'Acme',
				year: 2019,
				ageRating: 13,
			},
			{
				summary: 'Second',
				writers: ['W1', 'W2'],
				pencillers: ['P1', 'P2'],
				publisher: 'Other',
				year: 2020,
			},
		])

		expect(result).toEqual({
			summary: 'First real summary',
			genres: ['Action', 'Drama', 'Comedy'],
			writers: ['W1', 'W2'],
			artists: ['P1', 'P2'],
			characters: ['C1'],
			publisher: 'Acme',
			year: 2019,
			ageRating: 13,
		})
	})

	it('is empty when there is nothing', () => {
		expect(aggregateBookMetadata([])).toEqual({
			summary: undefined,
			genres: [],
			writers: [],
			artists: [],
			characters: [],
			publisher: undefined,
			year: undefined,
			ageRating: undefined,
		})
	})

	it('ignores non-positive years', () => {
		expect(aggregateBookMetadata([{ year: 0 }, { year: 2005 }]).year).toBe(2005)
	})
})

describe('resolveSeriesOverview', () => {
	const fromBooks = aggregateBookMetadata([
		{
			summary: 'book summary',
			genres: ['G'],
			writers: ['W'],
			pencillers: ['A'],
			publisher: 'BP',
			year: 2000,
			ageRating: 16,
		},
	])

	it('prefers series metadata and falls back per field', () => {
		const overview = resolveSeriesOverview(
			{ summary: 'series summary', genres: ['SG'], status: 'ONGOING', publisher: 'SP', year: 2010 },
			['tag'],
			fromBooks,
		)

		expect(overview.summary).toBe('series summary')
		expect(overview.genres).toEqual(['SG'])
		expect(overview.writers).toEqual(['W'])
		expect(overview.artists).toEqual(['A'])
		expect(overview.facts).toEqual(['ONGOING', 'SP', '2010', '16+'])
		expect(overview.tags).toEqual(['tag'])
	})

	it('uses the formatted description before the book summary', () => {
		expect(resolveSeriesOverview({ descriptionFormatted: 'desc' }, [], fromBooks).summary).toBe(
			'desc',
		)
		expect(resolveSeriesOverview(null, [], fromBooks).summary).toBe('book summary')
	})
})

describe('isOverviewEmpty', () => {
	it('renders nothing when there is nothing worth showing', () => {
		expect(isOverviewEmpty(resolveSeriesOverview(null, [], aggregateBookMetadata([])))).toBe(true)
	})

	it('is not empty with only tags', () => {
		expect(isOverviewEmpty(resolveSeriesOverview(null, ['a'], aggregateBookMetadata([])))).toBe(
			false,
		)
	})

	it('treats artists/characters alone as nothing, like mobile', () => {
		const overview = resolveSeriesOverview(null, [], aggregateBookMetadata([{ pencillers: ['A'] }]))
		expect(isOverviewEmpty(overview)).toBe(true)
	})
})
