import { MouseEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { getRangeIds } from './rangeSelect'

type Params = {
	/**
	 * The ids of the books currently on screen, in display order. Anything selected which is
	 * no longer on screen (e.g. after changing page or filters) is dropped from the selection.
	 */
	ids: string[]
}

type ToggleEvent = Pick<MouseEvent, 'shiftKey'> | undefined

/**
 * Multi-select state for a list of books.
 *
 * Selection mode is derived: it is active whenever at least one book is selected, so
 * deselecting the last book exits it. The selection lives in component state, so it is
 * cleared when leaving the page.
 */
export function useBookSelection({ ids }: Params) {
	const [selected, setSelected] = useState<Set<string>>(() => new Set())
	const anchorRef = useRef<string | null>(null)

	// Drop anything which isn't visible anymore
	useEffect(() => {
		setSelected((prev) => {
			if (!prev.size) return prev
			const visible = new Set(ids)
			const next = new Set([...prev].filter((id) => visible.has(id)))
			return next.size === prev.size ? prev : next
		})
	}, [ids])

	const clear = useCallback(() => {
		anchorRef.current = null
		setSelected((prev) => (prev.size ? new Set() : prev))
	}, [])

	/**
	 * Toggle a single book. With shift held (and a previous anchor), the whole range between the
	 * anchor and the book is selected instead.
	 */
	const toggle = useCallback(
		(id: string, event?: ToggleEvent) => {
			const anchor = anchorRef.current
			if (event?.shiftKey && anchor && anchor !== id) {
				const range = getRangeIds(ids, ids.indexOf(anchor), ids.indexOf(id))
				if (range.length) {
					setSelected((prev) => new Set([...prev, ...range]))
					anchorRef.current = id
					return
				}
			}

			anchorRef.current = id
			setSelected((prev) => {
				const next = new Set(prev)
				if (next.has(id)) {
					next.delete(id)
				} else {
					next.add(id)
				}
				return next
			})
		},
		[ids],
	)

	const selectAll = useCallback(() => setSelected(new Set(ids)), [ids])

	const isSelecting = selected.size > 0
	const isAllSelected = ids.length > 0 && selected.size === ids.length

	const toggleSelectAll = useCallback(() => {
		if (isAllSelected) {
			clear()
		} else {
			selectAll()
		}
	}, [isAllSelected, clear, selectAll])

	// Escape exits selection mode
	useEffect(() => {
		if (!isSelecting) return

		const onKeyDown = (event: KeyboardEvent) => {
			// Let open dialogs / menus handle their own escape
			if (event.key === 'Escape' && !event.defaultPrevented) {
				clear()
			}
		}

		window.addEventListener('keydown', onKeyDown)
		return () => window.removeEventListener('keydown', onKeyDown)
	}, [isSelecting, clear])

	return useMemo(
		() => ({
			selected,
			selectedCount: selected.size,
			isSelecting,
			isAllSelected,
			isSelected: (id: string) => selected.has(id),
			toggle,
			clear,
			selectAll,
			toggleSelectAll,
		}),
		[selected, isSelecting, isAllSelected, toggle, clear, selectAll, toggleSelectAll],
	)
}

export type BookSelection = ReturnType<typeof useBookSelection>
