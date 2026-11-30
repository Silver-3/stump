import { cn } from '@stump/components'
import { Check } from 'lucide-react'

type Props = {
	isSelected: boolean
	/** Whether any book is selected. Outside of selection mode the badge only shows on hover */
	isSelecting: boolean
	className?: string
	onClick?: (event: React.MouseEvent) => void
}

/**
 * A round check indicator for selecting a book. It is a real checkbox for assistive tech.
 */
export default function SelectionBadge({ isSelected, isSelecting, className, onClick }: Props) {
	return (
		<button
			type="button"
			role="checkbox"
			aria-checked={isSelected}
			aria-label="Select book"
			data-selection-badge
			onClick={(event) => {
				// Never navigate (cards are links) and never bubble to the row/card handler
				event.preventDefault()
				event.stopPropagation()
				onClick?.(event)
			}}
			className={cn(
				'h-6 w-6 flex items-center justify-center rounded-full border-2 transition-opacity duration-100',
				'focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none',
				isSelected
					? 'border-primary bg-primary text-primary-foreground opacity-100'
					: 'border-white bg-black/40 backdrop-blur-sm text-transparent',
				!isSelected &&
					!isSelecting &&
					'opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
				className,
			)}
		>
			<Check className="h-4 w-4" strokeWidth={3} />
		</button>
	)
}
