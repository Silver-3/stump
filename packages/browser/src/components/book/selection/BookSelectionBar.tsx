import { Button, cn, Text } from '@stump/components'
import { CheckCheck, ListChecks, ListX, Loader2, Undo2, X } from 'lucide-react'

import { useTranslate } from '@/hooks/useTranslate'

type Props = {
	selectedCount: number
	isAllSelected: boolean
	isWorking: boolean
	onToggleSelectAll: () => void
	onMarkRead: () => void
	onMarkUnread: () => void
	onCancel: () => void
	className?: string
}

/**
 * A bar shown while multi-selecting books. Holds the actions that can be run on the selection.
 */
export default function BookSelectionBar({
	selectedCount,
	isAllSelected,
	isWorking,
	onToggleSelectAll,
	onMarkRead,
	onMarkUnread,
	onCancel,
	className,
}: Props) {
	const { translate } = useTranslate()
	const disabled = selectedCount === 0 || isWorking

	return (
		<div
			role="toolbar"
			aria-label="Selected books"
			className={cn(
				'gap-3 px-3 py-2 flex flex-wrap items-center justify-between',
				'shadow-lg rounded-lg border border-border bg-background',
				className,
			)}
		>
			<div className="gap-2 flex items-center">
				<Button
					variant="ghost"
					size="icon"
					className="h-8 w-8"
					onClick={onCancel}
					aria-label="Exit selection"
					title="Exit selection (Esc)"
				>
					<X className="h-4 w-4" />
				</Button>
				<Text className="font-medium">{selectedCount} selected</Text>
				{isWorking && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
			</div>

			<div className="gap-2 flex flex-wrap items-center">
				<Button variant="ghost" size="sm" onClick={onToggleSelectAll} disabled={isWorking}>
					{isAllSelected ? (
						<ListX className="mr-1.5 h-4 w-4" />
					) : (
						<ListChecks className="mr-1.5 h-4 w-4" />
					)}
					{isAllSelected ? 'Select none' : 'Select all'}
				</Button>
				<Button variant="outline" size="sm" onClick={onMarkRead} disabled={disabled}>
					<CheckCheck className="mr-1.5 h-4 w-4" />
					{translate('shared.bookActions.markAsRead.label')}
				</Button>
				<Button variant="outline" size="sm" onClick={onMarkUnread} disabled={disabled}>
					<Undo2 className="mr-1.5 h-4 w-4" />
					Mark unread
				</Button>
			</div>
		</div>
	)
}
