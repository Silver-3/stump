import { getThumbnailTintColor } from '@stump/client'
import { formatBytes } from '@stump/client'
import { cn, ProgressBar, Text } from '@stump/components'
import { FragmentType, graphql, useFragment } from '@stump/graphql'
import pluralize from 'pluralize'
import { memo, useCallback, useEffect, useMemo, useRef } from 'react'

import { Link } from '@/context'
import { usePreferences } from '@/hooks/usePreferences'
import { useTheme } from '@/hooks/useTheme'
import { usePaths } from '@/paths'
import { usePrefetchBooksAfterCursor } from '@/scenes/book/BooksAfterCursor'
import { isEbookExtension, isEbookReadProgress, readProgressPercent } from '@/utils/readingProgress'

import { ThumbnailImage } from '../thumbnail/ThumbnailImage'
import SelectionBadge from './selection/SelectionBadge'
import { usePrefetchBook } from './useBookOverview'

export const BookCardFragment = graphql(`
	fragment BookCard on Media {
		id
		resolvedName
		extension
		pages
		size
		status
		thumbnail {
			url
			metadata {
				averageColor
				colors {
					color
					percentage
				}
				thumbhash
			}
			height
			width
		}
		readProgress {
			percentageCompleted
			page
			updatedAt
			locator {
				href
			}
		}
		readHistory {
			__typename
			completedAt
		}
		createdAt
		libraryConfig {
			skipBookOverview
		}
	}
`)

type Props = {
	fragment: FragmentType<typeof BookCardFragment>
	readingLink?: boolean
	onSelect?: () => void
	fullWidth?: boolean
	/**
	 * Multi-select support. When `onToggleSelect` is provided the card shows a selection badge on hover,
	 * and ctrl/cmd/shift-click or press-and-hold toggles the book instead of navigating. While
	 * `isSelecting`, any click toggles the book.
	 */
	onToggleSelect?: (id: string, event?: Pick<React.MouseEvent, 'shiftKey'>) => void
	/** Whether any book in the list is selected (i.e. selection mode is on) */
	isSelecting?: boolean
	/** Whether this book is selected */
	isSelected?: boolean
}

// How long a press has to be held to start selecting
const LONG_PRESS_MS = 450

const BookCard = memo(function BookCard({
	fragment,
	readingLink,
	onSelect,
	fullWidth = true,
	onToggleSelect,
	isSelecting = false,
	isSelected = false,
}: Props) {
	const data = useFragment(BookCardFragment, fragment)
	const paths = usePaths()

	const {
		preferences: { thumbnailRatio },
	} = usePreferences()
	const { isDarkVariant, getColor: getThemeColor } = useTheme()

	const prefetchBook = usePrefetchBook()
	const prefetchBooksAfterCursor = usePrefetchBooksAfterCursor()

	const prefetch = useCallback(
		() => Promise.all([prefetchBook(data.id), prefetchBooksAfterCursor(data.id)]),
		[prefetchBook, prefetchBooksAfterCursor, data.id],
	)

	const progress = useMemo(() => {
		if (!data.readProgress && !data.readHistory) {
			return null
		} else if (data.readProgress) {
			const percent = readProgressPercent(data.readProgress, data.pages, data.extension)
			if (percent != null) {
				return percent
			}
		} else if (data.readHistory?.length) {
			return 100
		}

		return null
	}, [data])

	const placeholderData = useMemo(() => {
		const meta = data.thumbnail.metadata
		if (!meta) return undefined
		return {
			averageColor: meta.averageColor,
			colors: meta.colors,
			thumbhash: meta.thumbhash,
		}
	}, [data.thumbnail.metadata])

	const href = useMemo(() => {
		if (onSelect) {
			return undefined
		}

		const shouldSkipOverview = data.libraryConfig?.skipBookOverview === true

		return readingLink || shouldSkipOverview
			? paths.bookReader(data.id, {
					isEpub: isEbookExtension(data.extension),
					page: isEbookExtension(data.extension)
						? undefined
						: (data.readProgress?.page ?? undefined),
				})
			: paths.bookOverview(data.id)
	}, [readingLink, data.id, data.extension, onSelect, data.readProgress, data.libraryConfig, paths])

	const isMissing = data.status === 'MISSING'
	const isEbookProgress = isEbookReadProgress(data.readProgress, data.extension)
	const pagesLeft = data.pages - (data.readProgress?.page || 0)
	const progressPercent = progress ?? 0

	const renderSubtitle = () => {
		if (isMissing) {
			return (
				<Text size="xs" className="text-warning uppercase">
					File Missing
				</Text>
			)
		}

		if (progressPercent > 0 && progressPercent < 100) {
			return (
				<div className="gap-1 flex items-center justify-between">
					<Text size="xs" variant="muted">
						{progressPercent}%
					</Text>
					{!isEbookProgress && (
						<Text size="xs" variant="muted">
							{pagesLeft} {pluralize('page', pagesLeft)} left
						</Text>
					)}
				</div>
			)
		} else if (progressPercent === 100) {
			return (
				<Text size="xs" variant="muted">
					Completed
				</Text>
			)
		}

		return (
			<Text size="xs" variant="muted">
				{formatBytes(data.size.valueOf())}
			</Text>
		)
	}

	const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
	const didLongPress = useRef(false)

	const cancelLongPress = useCallback(() => {
		if (longPressTimer.current) {
			clearTimeout(longPressTimer.current)
			longPressTimer.current = null
		}
	}, [])
	useEffect(() => cancelLongPress, [cancelLongPress])

	// Press and hold to start selecting, like on mobile
	const handlePointerDown = (event: React.PointerEvent) => {
		if (!onToggleSelect || isSelecting || event.button !== 0) return

		didLongPress.current = false
		cancelLongPress()
		longPressTimer.current = setTimeout(() => {
			longPressTimer.current = null
			didLongPress.current = true
			onToggleSelect(data.id)
		}, LONG_PRESS_MS)
	}

	const handleClick = (event: React.MouseEvent) => {
		if (didLongPress.current) {
			// The click which ends a long press shouldn't also navigate (or toggle again)
			didLongPress.current = false
			event.preventDefault()
			return
		}

		if (onToggleSelect && (isSelecting || event.ctrlKey || event.metaKey || event.shiftKey)) {
			event.preventDefault()
			onToggleSelect(data.id, event)
			return
		}

		onSelect?.()
	}

	const Comp = href ? Link : 'div'
	const props = href ? { to: href } : {}

	const thumbnailAverageColor = placeholderData?.averageColor
	const backgroundColor = useMemo(() => {
		if (thumbnailAverageColor) {
			return getThumbnailTintColor(thumbnailAverageColor, { dark: isDarkVariant })
		}
		return (
			getThemeColor('thumbnail.stack.series') ??
			(isDarkVariant ? 'oklch(0.35 0.01 52.14)' : 'oklch(0.9 0.01 52.14)')
		)
	}, [thumbnailAverageColor, isDarkVariant, getThemeColor])

	return (
		// @ts-expect-error: It's okay
		<Comp
			{...props}
			onClick={handleClick}
			onPointerDown={onToggleSelect ? handlePointerDown : undefined}
			onPointerUp={cancelLongPress}
			onPointerLeave={cancelLongPress}
			onPointerCancel={cancelLongPress}
			onDragStart={cancelLongPress}
			onMouseEnter={prefetch}
			className={cn(
				'group gap-1 relative flex flex-col',
				'p-1 rounded-lg border border-transparent transition-colors duration-100',
				'focus-visible:outline-none',
				fullWidth ? 'w-full' : 'w-40 sm:w-[10.666rem] md:w-48 shrink-0',
				// Dim unselected books while selecting
				isSelecting && !isSelected && 'opacity-50',
				isSelected && 'border-primary',
			)}
			aria-selected={onToggleSelect ? isSelected : undefined}
		>
			<div
				className={cn(
					'-inset-0.5 absolute -z-10 rounded-thumbnail',
					'scale-95 opacity-0 duration-100',
					'group-hover:scale-100 group-hover:opacity-100',
					'group-focus-visible:scale-100 group-focus-visible:opacity-100',
				)}
				style={{ backgroundColor: backgroundColor }}
			/>

			<div className="relative w-full" style={{ aspectRatio: thumbnailRatio }}>
				<ThumbnailImage
					src={data.thumbnail.url}
					alt={data.resolvedName}
					size={{ width: '100%', height: '100%' }}
					placeholderData={placeholderData}
					lazy
					borderAndShadowStyle={{
						shadowColor: 'rgba(0, 0, 0, 0.15)',
						shadowRadius: 2,
					}}
				/>

				{onToggleSelect && (
					<SelectionBadge
						isSelected={isSelected}
						isSelecting={isSelecting}
						className="left-2 top-2 absolute z-40"
						onClick={(event) => onToggleSelect(data.id, event)}
					/>
				)}
			</div>

			{progressPercent > 0 && (
				<ProgressBar
					value={progressPercent}
					max={100}
					variant="primary-dark"
					size="sm"
					className="-mt-0.5"
				/>
			)}

			<div className="gap-0.5 px-0.5 flex h-[52px] flex-col">
				<Text
					size="sm"
					className="min-w-0 font-medium leading-tight line-clamp-2 whitespace-normal"
				>
					{data.resolvedName}
				</Text>
				{renderSubtitle()}
			</div>
		</Comp>
	)
})

export default BookCard
