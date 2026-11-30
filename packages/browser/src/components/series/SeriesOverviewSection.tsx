import { useGraphQL, useSDK } from '@stump/client'
import { Badge, Button, cn, Text } from '@stump/components'
import { graphql } from '@stump/graphql'
import { ChevronDown, ChevronUp, Info } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'

import { useTranslate } from '@/hooks/useTranslate'
import { usePaths } from '@/paths'

import { useSeriesContext } from './context'
import { SeriesOverviewSheet } from './SeriesOverviewSheet'
import {
	aggregateBookMetadata,
	isOverviewEmpty,
	resolveSeriesOverview,
	seriesHasOverviewInfo,
} from './seriesOverview'

const seriesMetadataQuery = graphql(`
	query SeriesOverviewSection($id: ID!) {
		seriesById(id: $id) {
			id
			metadata {
				ageRating
				characters
				descriptionFormatted
				genres
				publisher
				status
				summary
				writers
				year
			}
		}
	}
`)

const seriesBookMetadataQuery = graphql(`
	query SeriesOverviewSectionBooks($id: ID!) {
		seriesById(id: $id) {
			id
			media {
				id
				metadata {
					ageRating
					characters
					genres
					pencillers
					publisher
					summary
					writers
					year
				}
			}
		}
	}
`)

const FALLBACK_STALE_TIME = 5 * 60 * 1000

/**
 * An at-a-glance overview of a series (status, publisher, summary, genres, etc.) which sits above
 * the book list.
 *
 * Series-level metadata (series.json) is preferred. When the series doesn't have any, whatever the
 * books themselves carry (e.g. ComicInfo.xml) is used instead. Renders nothing when there is nothing
 * worth showing.
 */
export function SeriesOverviewSection() {
	const {
		series: { id, tags },
	} = useSeriesContext()
	const { sdk } = useSDK()

	const { data } = useGraphQL(
		seriesMetadataQuery,
		[sdk.cacheKeys.seriesById, id, 'overviewSection'],
		{
			id,
		},
	)
	const metadata = data?.seriesById?.metadata
	const isSeriesLoaded = !!data?.seriesById

	// Only hit the server for book metadata if the series itself has nothing to show
	const { data: fallback } = useGraphQL(
		seriesBookMetadataQuery,
		[sdk.cacheKeys.seriesById, id, 'overviewSectionBooks'],
		{ id },
		{ enabled: isSeriesLoaded && !seriesHasOverviewInfo(metadata), staleTime: FALLBACK_STALE_TIME },
	)

	const overview = useMemo(
		() =>
			resolveSeriesOverview(
				metadata,
				tags.map((tag) => tag.name),
				aggregateBookMetadata(fallback?.seriesById?.media.map((book) => book.metadata) ?? []),
			),
		[metadata, tags, fallback],
	)

	const [isDetailsOpen, setIsDetailsOpen] = useState(false)

	if (!isSeriesLoaded || isOverviewEmpty(overview)) {
		return null
	}

	return (
		<section className="gap-3 px-4 pt-4 flex flex-col" aria-label="Series overview">
			{overview.facts.length > 0 && (
				<Text size="sm" variant="muted">
					{overview.facts.join(' • ')}
				</Text>
			)}

			{overview.tags.length > 0 && (
				<div className="gap-x-3 gap-y-1 flex flex-wrap">
					{overview.tags.map((tag) => (
						<Text key={tag} size="sm" variant="muted">
							#{tag}
						</Text>
					))}
				</div>
			)}

			{!!overview.summary && <ClampedSummary text={overview.summary} />}

			<BadgeRow label="Genres" field="genres" items={overview.genres} />
			<BadgeRow label="Writers" field="writers" items={overview.writers} variant="primary" />
			<BadgeRow label="Artists" field="pencillers" items={overview.artists} />
			<BadgeRow label="Characters" field="characters" items={overview.characters} />

			<div>
				<Button
					variant="ghost"
					size="sm"
					className="gap-1.5 px-2 -ml-2 text-muted-foreground"
					onClick={() => setIsDetailsOpen(true)}
				>
					<Info className="h-4 w-4" />
					All details
				</Button>
			</div>

			<SeriesOverviewSheet isOpen={isDetailsOpen} onClose={() => setIsDetailsOpen(false)} />
		</section>
	)
}

function ClampedSummary({ text }: { text: string }) {
	const { translate } = useTranslate()
	const ref = useRef<HTMLParagraphElement>(null)
	const [expanded, setExpanded] = useState(false)
	const [canExpand, setCanExpand] = useState(false)

	// Overflow can only be measured while clamped. Once expanded we keep what we learned.
	useEffect(() => {
		const el = ref.current
		if (!el || expanded) return

		const measure = () => setCanExpand(el.scrollHeight > el.clientHeight + 1)
		measure()

		const observer = new ResizeObserver(measure)
		observer.observe(el)
		return () => observer.disconnect()
	}, [text, expanded])

	return (
		<div className="gap-1 flex flex-col items-start">
			<p
				ref={ref}
				className={cn('text-sm text-foreground-muted whitespace-pre-line', {
					'line-clamp-4': !expanded,
				})}
			>
				{text}
			</p>

			{(canExpand || expanded) && (
				<button
					type="button"
					className="gap-1 text-sm font-medium flex items-center text-muted-foreground hover:text-foreground"
					aria-expanded={expanded}
					onClick={() => setExpanded((prev) => !prev)}
				>
					{expanded ? translate('shared.common.readLess') : translate('shared.common.readMore')}
					{expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
				</button>
			)}
		</div>
	)
}

type BadgeRowProps = {
	label: string
	field: 'genres' | 'writers' | 'pencillers' | 'characters'
	items: string[]
	variant?: 'primary' | 'secondary'
}

function BadgeRow({ label, field, items, variant = 'secondary' }: BadgeRowProps) {
	const paths = usePaths()

	if (!items.length) return null

	return (
		<div className="gap-1.5 flex flex-col">
			<Text size="xs" variant="muted" className="font-medium uppercase">
				{label}
			</Text>
			<div className="gap-1.5 flex flex-wrap">
				{items.map((item) => (
					<Link
						key={item}
						to={paths.bookSearchWithFilter({
							metadata: {
								[field]: field === 'characters' ? { contains: item } : { likeAnyOf: [item] },
							},
						})}
					>
						<Badge size="sm" rounded="full" variant={variant} className="cursor-pointer">
							{item}
						</Badge>
					</Link>
				))}
			</div>
		</div>
	)
}
