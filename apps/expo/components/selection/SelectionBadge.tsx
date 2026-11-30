import { Check } from 'lucide-react-native'
import { View } from 'react-native'

import { cn } from '~/lib/utils'

import { Icon } from '../ui/icon'

type Props = {
	isSelected: boolean
	className?: string
}

/**
 * A small circular indicator shown over a thumbnail while in selection mode. Filled
 * with a check when selected, an empty ring otherwise.
 */
export function SelectionBadge({ isSelected, className }: Props) {
	return (
		<View
			pointerEvents="none"
			className={cn(
				'h-7 w-7 items-center justify-center rounded-full border-2',
				isSelected ? 'border-fill-brand bg-fill-brand' : 'border-white/90 bg-black/30',
				className,
			)}
		>
			{isSelected && <Icon as={Check} size={16} color="#ffffff" strokeWidth={3} />}
		</View>
	)
}
