export type OverviewBookMetadata = {
	summary?: string | null
	genres?: readonly string[] | null
	writers?: readonly string[] | null
	pencillers?: readonly string[] | null
	characters?: readonly string[] | null
	publisher?: string | null
	year?: number | null
	ageRating?: number | null
}

export type SeriesOverviewMetadata = {
	summary?: string | null
	descriptionFormatted?: string | null
	genres?: readonly string[] | null
	writers?: readonly string[] | null
	characters?: readonly string[] | null
	publisher?: string | null
	status?: string | null
	year?: number | null
	ageRating?: number | null
}

export type AggregatedBookMetadata = {
	summary?: string
	genres: string[]
	writers: string[]
	artists: string[]
	characters: string[]
	publisher?: string
	year?: number
	ageRating?: number
}

const uniq = (lists: (readonly string[] | null | undefined)[]) =>
	Array.from(
		new Set(
			lists
				.flatMap((list) => list ?? [])
				.map((item) => item.trim())
				.filter(Boolean),
		),
	)

const firstNonBlank = (values: (string | null | undefined)[]) =>
	values.find((value): value is string => !!value?.trim())

/**
 * Whether the series-level metadata (series.json) has anything worth showing. If it doesn't,
 * the overview falls back to whatever its books carry
 */
export const seriesHasOverviewInfo = (metadata?: SeriesOverviewMetadata | null) =>
	!!(
		metadata?.summary ||
		metadata?.descriptionFormatted ||
		metadata?.genres?.length ||
		metadata?.writers?.length
	)

/**
 * Aggregate overview details from the metadata of a series' books (ComicInfo.xml style):
 * first non-empty summary, unique genres/writers/pencillers(=artists)/characters,
 * first publisher, earliest year, first age rating
 */
export function aggregateBookMetadata(
	books: (OverviewBookMetadata | null | undefined)[],
): AggregatedBookMetadata {
	const metas = books.filter((meta): meta is OverviewBookMetadata => !!meta)
	const years = metas
		.map((meta) => meta.year)
		.filter((year): year is number => typeof year === 'number' && year > 0)
	const ageRating = metas.map((meta) => meta.ageRating).find((rating) => !!rating)

	return {
		summary: firstNonBlank(metas.map((meta) => meta.summary)),
		genres: uniq(metas.map((meta) => meta.genres)),
		writers: uniq(metas.map((meta) => meta.writers)),
		artists: uniq(metas.map((meta) => meta.pencillers)),
		characters: uniq(metas.map((meta) => meta.characters)),
		publisher: firstNonBlank(metas.map((meta) => meta.publisher)),
		year: years.length ? Math.min(...years) : undefined,
		ageRating: ageRating ?? undefined,
	}
}

export type ResolvedSeriesOverview = {
	facts: string[]
	summary?: string
	genres: string[]
	writers: string[]
	artists: string[]
	characters: string[]
	tags: string[]
}

/**
 * Merge series-level metadata with the book-level fallback, preferring the series
 */
export function resolveSeriesOverview(
	metadata: SeriesOverviewMetadata | null | undefined,
	tags: string[],
	fromBooks: AggregatedBookMetadata,
): ResolvedSeriesOverview {
	const pick = (primary?: readonly string[] | null, fallback: string[] = []) =>
		primary?.length ? [...primary] : fallback

	const year = metadata?.year || fromBooks.year
	const ageRating = metadata?.ageRating || fromBooks.ageRating

	return {
		facts: [
			metadata?.status,
			metadata?.publisher || fromBooks.publisher,
			year ? String(year) : undefined,
			ageRating ? `${ageRating}+` : undefined,
		].filter((fact): fact is string => !!fact),
		summary: metadata?.summary || metadata?.descriptionFormatted || fromBooks.summary,
		genres: pick(metadata?.genres, fromBooks.genres),
		writers: pick(metadata?.writers, fromBooks.writers),
		artists: fromBooks.artists,
		characters: pick(metadata?.characters, fromBooks.characters),
		tags,
	}
}

/**
 * Nothing worth showing: the section should render nothing at all
 */
export const isOverviewEmpty = (overview: ResolvedSeriesOverview) =>
	!overview.summary &&
	!overview.facts.length &&
	!overview.genres.length &&
	!overview.writers.length &&
	!overview.tags.length
