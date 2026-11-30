import { ChevronRight } from 'lucide-react-native'
import { Pressable, View } from 'react-native'

import { Heading, Icon, Text } from '~/components/ui'
import { useTranslate } from '~/lib/hooks'

export type TitleSectionProps = {
	title: string | undefined | null
	subtitle?: string | undefined | null
	series?: string | undefined | null
	library?: string | undefined | null
	/**
	 * When provided, the series line becomes a button that calls this
	 */
	onSeriesPress?: () => void
}

export function TitleSection({
	title,
	subtitle,
	series,
	library,
	onSeriesPress,
}: TitleSectionProps) {
	const { translate } = useTranslate()

	return (
		<View className="gap-1.5">
			<Heading size="lg" className="leading-6 text-center">
				{title || translate('shared.common.unknownTitle')}
			</Heading>

			{subtitle && <Text className="text-lg text-foreground-muted text-center">{subtitle}</Text>}

			{series && onSeriesPress && (
				<Pressable
					onPress={onSeriesPress}
					hitSlop={8}
					accessibilityRole="link"
					accessibilityLabel={series}
					className="gap-1 flex-row items-center justify-center self-center"
					style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}
				>
					<Text className="text-base text-foreground-muted shrink text-center">{series}</Text>
					<Icon as={ChevronRight} size={16} className="text-foreground-muted" />
				</Pressable>
			)}

			{series && !onSeriesPress && (
				<Text className="text-base text-foreground-muted text-center">{series}</Text>
			)}

			{library && (
				<Text className="text-sm text-foreground-muted text-center" numberOfLines={1}>
					{library}
				</Text>
			)}
		</View>
	)
}
