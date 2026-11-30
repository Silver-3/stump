import { Check } from 'lucide-react-native'
import { StyleProp, View, ViewStyle } from 'react-native'

import { cn } from '~/lib/utils'

import { Icon } from '../ui/icon'

type Props = {
	className?: string
	style?: StyleProp<ViewStyle>
	/** Diameter of the badge in px */
	size?: number
}

/**
 * A small blue check badge shown over a thumbnail to indicate that a book has been
 * downloaded to the device.
 */
export function DownloadedBadge({ className, style, size = 22 }: Props) {
	return (
		<View
			pointerEvents="none"
			className={cn(
				'border-white bg-blue-500 items-center justify-center rounded-full border-2',
				className,
			)}
			style={[{ height: size, width: size }, style]}
		>
			<Icon as={Check} size={Math.round(size * 0.6)} color="#ffffff" strokeWidth={3.5} />
		</View>
	)
}
