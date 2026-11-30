import { cn, Text } from '@stump/components'
import { ChevronRight } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'

import { usePaths } from '@/paths'
import { useBookPreferences } from '@/scenes/book/reader/useBookPreferences'

import { useImageBaseReaderContext } from '../context'

const RESTING_MARGIN = 24

type Props = {
	/**
	 * Hide the button, e.g. while the next-in-series overlay is already showing
	 */
	hidden?: boolean
}

/**
 * Tracks the height of the reader footer, which is 0 whenever the controls are hidden
 */
function useFooterHeight(isShowing: boolean) {
	const [height, setHeight] = useState(0)

	useEffect(() => {
		if (!isShowing) {
			setHeight(0)
			return
		}

		const footer = document.querySelector<HTMLElement>('[data-reader-footer]')
		if (!footer) return

		const measure = () => setHeight(footer.getBoundingClientRect().height)
		measure()

		const observer = new ResizeObserver(measure)
		observer.observe(footer)
		return () => observer.disconnect()
	}, [isShowing])

	return height
}

/**
 * A button which floats at the bottom of the reader once the very end of the book has been reached,
 * in any reading mode, taking the reader straight into the next book in the series. It sits above the
 * footer controls when they are showing.
 */
export default function NextChapterButton({ hidden }: Props) {
	const paths = usePaths()
	const navigate = useNavigate()

	const { book, isAtEnd, isIncognito } = useImageBaseReaderContext()
	const {
		settings: { showToolBar },
	} = useBookPreferences({ book })

	const footerHeight = useFooterHeight(showToolBar)

	const next = book.nextInSeries.nodes.at(0)

	const onClick = useCallback(() => {
		if (!next) return
		// replace (rather than push) so back doesn't stack up a chain of finished chapters
		navigate(paths.bookReader(next.id, { page: 1, isIncognito }), { replace: true })
	}, [navigate, paths, next, isIncognito])

	if (!next || !isAtEnd || hidden) return null

	return (
		<div
			className="inset-x-0 ease-out pointer-events-none fixed z-60 flex justify-center transition-[bottom] duration-200"
			style={{ bottom: RESTING_MARGIN + footerHeight }}
		>
			<button
				type="button"
				onClick={onClick}
				aria-label={`Next chapter: ${next.name}`}
				className={cn(
					'gap-3 px-5 py-3 pointer-events-auto flex items-center rounded-full border border-border',
					'bg-white text-black shadow-lg max-w-[min(90vw,24rem)] transition-opacity hover:opacity-80',
					'focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none',
				)}
			>
				<span className="min-w-0 flex flex-col items-start text-left">
					<Text size="xs" className="text-black opacity-60">
						Next chapter
					</Text>
					<Text size="sm" className="font-medium text-black max-w-full truncate">
						{next.name}
					</Text>
				</span>
				<ChevronRight className="h-5 w-5 shrink-0" />
			</button>
		</div>
	)
}
