/**
 * Distance (px) from the end of the content within which the reader counts as "at the end"
 */
export const AT_END_THRESHOLD = 48

/**
 * Whether the scroll position is within the threshold of the end of the content
 */
export const isScrollAtEnd = (
	{ position, viewport, content }: { position: number; viewport: number; content: number },
	threshold = AT_END_THRESHOLD,
) => content - (position + viewport) <= threshold

type PagedAtEndParams = {
	currentPage: number
	pages: number
	/** Page sets with 0-indexed page numbers. Undefined/empty means single pages */
	pageSets?: number[][]
}

/**
 * Whether a paged reader is showing the last page of the book. Understands double spreads, where the
 * "current page" may be the first page of the final set
 */
export function isPagedAtEnd({ currentPage, pages, pageSets }: PagedAtEndParams) {
	if (pages <= 0) return false
	if (currentPage >= pages) return true
	const lastIdx = pages - 1
	const currentSet = pageSets?.find((set) => set.includes(currentPage - 1))
	return !!currentSet && currentSet.includes(lastIdx)
}

/**
 * Whether the last page is within the range of pages currently rendered by a continuous reader
 * (`endIndex` is 0-indexed)
 */
export const isRangeAtEnd = (endIndex: number, pages: number) => pages > 0 && endIndex >= pages - 1
