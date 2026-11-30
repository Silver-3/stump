import { useSDK, useSuspenseGraphQL } from '@stump/client'
import { useQuery } from '@tanstack/react-query'
import { ChevronDown, ChevronUp, Info } from 'lucide-react-native'
import { useMemo, useState } from 'react'
import { Pressable, View } from 'react-native'

import { seriesBooksForDownloadQuery } from '~/lib/hooks/db/downloadSeries'

import { MetadataBadgeSection } from '../overview'
import { Icon, Text } from '../ui'
import { seriesOverviewQuery } from './SeriesOverviewSheet'

type Props = {
	seriesId: string
	/** Opens the full overview sheet */
	onShowDetails: () => void
}

const SUMMARY_LINES = 4

const uniq = (lists: (readonly string[] | null | undefined)[]) =>
	Array.from(new Set(lists.flatMap((list) => list ?? []).map((item) => item.trim()))).filter(
		Boolean,
	)

/**
 * An at-a-glance overview of a series (status, publisher, summary, genres, etc.) which sits above
 * the book list. Shares its query (and cache) with the full overview sheet.
 *
 * Series-level metadata (series.json) is preferred. When the series doesn't have any, whatever the
 * books themselves carry (e.g. ComicInfo.xml) is used instead.
 */
export function SeriesOverviewSection({ seriesId, onShowDetails }: Props) {
	const { sdk } = useSDK()
	const {
		data: { seriesById: series },
	} = useSuspenseGraphQL(
		seriesOverviewQuery,
		sdk.cacheKey('seriesById', ['overviewSheet', seriesId]),
		{ id: seriesId },
	)
	const [expanded, setExpanded] = useState(false)
	const [canExpand, setCanExpand] = useState(false)

	const metadata = series?.metadata
	const seriesHasInfo = !!(
		metadata?.summary ||
		metadata?.descriptionFormatted ||
		metadata?.genres?.length ||
		metadata?.writers?.length
	)

	// Only hit the server for book metadata if the series itself has nothing to show
	const { data: fallback } = useQuery({
		queryKey: sdk.cacheKey('seriesById', ['overviewBookFallback', seriesId]),
		queryFn: () => sdk.execute(seriesBooksForDownloadQuery, { id: seriesId }),
		enabled: !!series && !seriesHasInfo,
		staleTime: 5 * 60 * 1000,
	})

	const fromBooks = useMemo(() => {
		const books = fallback?.seriesById?.media ?? []
		const metas = books.map((book) => book.metadata).filter(Boolean)
		const years = metas.map((m) => m?.year).filter((y): y is number => typeof y === 'number')
		return {
			summary: metas.map((m) => m?.summary).find((s) => !!s?.trim()),
			genres: uniq(metas.map((m) => m?.genres)),
			writers: uniq(metas.map((m) => m?.writers)),
			artists: uniq(metas.map((m) => m?.pencillers)),
			characters: uniq(metas.map((m) => m?.characters)),
			publisher: metas.map((m) => m?.publisher).find((p) => !!p?.trim()),
			year: years.length ? Math.min(...years) : undefined,
			ageRating: metas.map((m) => m?.ageRating).find((a) => !!a),
		}
	}, [fallback])

	if (!series) return null

	const tags = series.tags
	const summary = metadata?.summary || metadata?.descriptionFormatted || fromBooks.summary
	const genres = metadata?.genres?.length ? metadata.genres : fromBooks.genres
	const writers = metadata?.writers?.length ? metadata.writers : fromBooks.writers
	const characters = metadata?.characters?.length ? metadata.characters : fromBooks.characters
	const artists = fromBooks.artists

	const facts = [
		metadata?.status,
		metadata?.publisher || fromBooks.publisher,
		(metadata?.year ?? fromBooks.year)?.toString(),
		(metadata?.ageRating ?? fromBooks.ageRating)?.toString(),
	].filter(Boolean)

	// Nothing worth showing, don't take up space
	if (!summary && !facts.length && !genres.length && !writers.length && !tags.length) {
		return null
	}

	return (
		<View className="px-4 gap-4 pb-2">
			{facts.length > 0 && <Text className="text-foreground-muted">{facts.join(' • ')}</Text>}

			{tags.length > 0 && (
				<View className="gap-x-3 gap-y-1 flex-row flex-wrap">
					{tags.map((tag) => (
						<Text key={tag.name} className="text-foreground-muted">
							#{tag.name}
						</Text>
					))}
				</View>
			)}

			{!!summary && (
				<Pressable onPress={() => setExpanded((prev) => !prev)} disabled={!canExpand}>
					<View>
						{/*
						 * numberOfLines makes onTextLayout report only the visible lines on some platforms, so overflow
						 * is measured with an invisible, unclamped copy of the text instead
						 */}
						<Text
							pointerEvents="none"
							style={{ position: 'absolute', left: 0, right: 0, opacity: 0 }}
							onTextLayout={(e) => setCanExpand(e.nativeEvent.lines.length > SUMMARY_LINES)}
						>
							{summary}
						</Text>
						<Text numberOfLines={expanded ? undefined : SUMMARY_LINES}>{summary}</Text>
					</View>
					{canExpand && (
						<View className="mt-1 gap-1 flex-row items-center">
							<Text className="text-foreground-muted font-medium">
								{expanded ? 'Show less' : 'Show more'}
							</Text>
							<Icon
								as={expanded ? ChevronUp : ChevronDown}
								size={16}
								className="text-foreground-muted"
							/>
						</View>
					)}
				</Pressable>
			)}

			<MetadataBadgeSection label="Genres" items={genres.map((label) => ({ label }))} />
			<MetadataBadgeSection label="Writers" items={writers.map((label) => ({ label }))} />
			<MetadataBadgeSection label="Artists" items={artists.map((label) => ({ label }))} />
			<MetadataBadgeSection label="Characters" items={characters.map((label) => ({ label }))} />

			<Pressable onPress={onShowDetails} className="gap-1.5 flex-row items-center self-start">
				<Icon as={Info} size={16} className="text-foreground-muted" />
				<Text className="text-foreground-muted font-medium">All details</Text>
			</Pressable>
		</View>
	)
}
