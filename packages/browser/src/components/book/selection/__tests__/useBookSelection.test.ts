import { act, renderHook } from '@testing-library/react'

import { useBookSelection } from '../useBookSelection'

const ids = ['a', 'b', 'c', 'd', 'e']

describe('useBookSelection', () => {
	it('starts empty and not selecting', () => {
		const { result } = renderHook(() => useBookSelection({ ids }))

		expect(result.current.isSelecting).toBe(false)
		expect(result.current.selectedCount).toBe(0)
	})

	it('enters selection mode on the first toggle and exits when the last book is deselected', () => {
		const { result } = renderHook(() => useBookSelection({ ids }))

		act(() => result.current.toggle('b'))
		expect(result.current.isSelecting).toBe(true)
		expect(result.current.isSelected('b')).toBe(true)

		act(() => result.current.toggle('b'))
		expect(result.current.isSelecting).toBe(false)
	})

	it('selects a range with shift from the last toggled book', () => {
		const { result } = renderHook(() => useBookSelection({ ids }))

		act(() => result.current.toggle('b'))
		act(() => result.current.toggle('d', { shiftKey: true }))

		expect([...result.current.selected].sort()).toEqual(['b', 'c', 'd'])
	})

	it('toggles select all / none', () => {
		const { result } = renderHook(() => useBookSelection({ ids }))

		act(() => result.current.toggleSelectAll())
		expect(result.current.isAllSelected).toBe(true)
		expect(result.current.selectedCount).toBe(5)

		act(() => result.current.toggleSelectAll())
		expect(result.current.isSelecting).toBe(false)
	})

	it('exits selection mode on Escape', () => {
		const { result } = renderHook(() => useBookSelection({ ids }))

		act(() => result.current.toggle('a'))
		act(() => {
			window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
		})

		expect(result.current.isSelecting).toBe(false)
	})

	it('drops books which are no longer on screen', () => {
		const { result, rerender } = renderHook(({ ids }) => useBookSelection({ ids }), {
			initialProps: { ids },
		})

		act(() => result.current.toggleSelectAll())
		rerender({ ids: ['a', 'b'] })

		expect([...result.current.selected].sort()).toEqual(['a', 'b'])
	})
})
