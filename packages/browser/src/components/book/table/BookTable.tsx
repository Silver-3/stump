import { FragmentType } from '@stump/graphql'
import { ColumnDef, OnChangeFn, SortingState } from '@tanstack/react-table'
import { useCallback, useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'

import { orderingToTableSort, tableSortToOrdering, useFilterContext } from '@/components/filters'
import { EntityTable, EntityTableProps } from '@/components/table'
import { useBooksLayout } from '@/stores/layout'

import { BookCardFragment } from '../BookCard'
import SelectionBadge from '../selection/SelectionBadge'
import { buildBookColumns } from '.'
import { defaultColumns } from './columns'

type BookItem = FragmentType<typeof BookCardFragment>

// The list queries always select `id` alongside the (masked) BookCard fragment, so it is present at runtime
const getBookId = (item: BookItem) => (item as unknown as { id: string }).id

export type BookTableSelection = {
	/** Whether any book is selected (i.e. selection mode is on) */
	isSelecting: boolean
	isSelected: (id: string) => boolean
	onToggle: (id: string, event: React.MouseEvent) => void
}

type Props = Omit<EntityTableProps<BookItem>, 'columns' | 'onRowClick' | 'getRowClassName'> & {
	layoutKey?: string
	/**
	 * Enables multi-select: a leading checkbox column, plus ctrl/cmd/shift-click on a row. While selecting,
	 * any click on a row toggles it.
	 */
	selection?: BookTableSelection
}

// Note: I needed global for book search page
export default function BookTable({ layoutKey = 'global', selection, ...props }: Props) {
	const configuration = useBooksLayout(
		layoutKey,
		useShallow((state) => ({
			columns: state.columns,
		})),
	)
	const { ordering, setOrdering } = useFilterContext()

	const baseColumns = useMemo(
		() =>
			configuration.columns?.length ? buildBookColumns(configuration.columns) : defaultColumns,
		[configuration.columns],
	)

	const columns = useMemo(() => {
		if (!selection) return baseColumns

		const selectColumn: ColumnDef<BookItem> = {
			id: 'select',
			header: () => null,
			size: 36,
			enableSorting: false,
			cell: ({ row: { original } }) => {
				const id = getBookId(original)
				return (
					<SelectionBadge
						isSelected={selection.isSelected(id)}
						isSelecting={selection.isSelecting}
						className="mx-auto"
						onClick={(event) => selection.onToggle(id, event)}
					/>
				)
			},
		}

		return [selectColumn, ...baseColumns]
	}, [baseColumns, selection])

	const handleRowClick = useCallback(
		(item: BookItem, event: React.MouseEvent) => {
			if (!selection) return
			if (!(selection.isSelecting || event.ctrlKey || event.metaKey || event.shiftKey)) return

			// Don't navigate via the links inside the row
			event.preventDefault()
			selection.onToggle(getBookId(item), event)
		},
		[selection],
	)

	const getRowClassName = useCallback(
		(item: BookItem) => {
			if (!selection?.isSelecting) return undefined
			return selection.isSelected(getBookId(item)) ? 'bg-primary/10!' : 'opacity-50'
		},
		[selection],
	)

	const handleSetSorting: OnChangeFn<SortingState> = useCallback(
		(updater) => {
			if (typeof updater === 'function') {
				setOrdering(tableSortToOrdering(updater(orderingToTableSort(ordering))))
			} else {
				setOrdering(tableSortToOrdering(updater))
			}
		},
		[ordering, setOrdering],
	)

	const sorting = useMemo(() => orderingToTableSort(ordering), [ordering])

	return (
		<EntityTable
			columns={columns}
			onRowClick={selection ? handleRowClick : undefined}
			getRowClassName={selection ? getRowClassName : undefined}
			options={{
				setSorting: handleSetSorting,
				sorting,
			}}
			{...props}
		/>
	)
}
