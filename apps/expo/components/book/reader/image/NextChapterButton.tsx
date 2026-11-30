import { ReadingMode } from '@stump/graphql'
import { useRouter } from 'expo-router'
import { ChevronRight } from 'lucide-react-native'
import { useCallback, useEffect, useMemo } from 'react'
import { Pressable, View } from 'react-native'
import Animated, {
	Easing,
	useAnimatedStyle,
	useSharedValue,
	withTiming,
} from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { Icon, Text } from '~/components/ui'
import { useDisplay } from '~/lib/hooks'
import { usePreferencesStore, useReaderStore } from '~/stores'
import { useBookPreferences } from '~/stores/reader'

import { FADE_IN, FADE_OUT } from '../shared'
import { NextInSeriesBookRef, useImageBasedReader } from './context'

type Props = {
	/**
	 * Whether the reader has scrolled to the very end of the current book
	 */
	isVisible: boolean
	/**
	 * The next book in the series
	 */
	book: NextInSeriesBookRef
}

// Rough height of the footer's progress bar/slider + "Reading time / Page x of y" labels
const FOOTER_BASE_HEIGHT = 90
const RESTING_MARGIN = 24
// Mirrors the gallery sizing in ./Footer.tsx (current page's thumbnail is scaled by SIZE_MODIFIER)
const GALLERY_SIZE_MODIFIER = 1.5

/**
 * A button which floats at the bottom of the reader once the last page has been reached,
 * taking the reader straight into the next book in the series. It sits above the footer
 * controls when they are showing.
 */
export default function NextChapterButton({ isVisible, book: nextBook }: Props) {
	const router = useRouter()
	const insets = useSafeAreaInsets()
	const { isTablet } = useDisplay()
	const { book, serverId } = useImageBasedReader()
	const {
		preferences: { footerControls = 'slider', readingMode },
	} = useBookPreferences({ book, serverId })

	const showControls = useReaderStore((state) => state.showControls)
	const thumbnailRatio = usePreferencesStore((state) => state.thumbnailRatio)

	const footerHeight = useMemo(() => {
		const showsGallery =
			footerControls === 'images' && readingMode !== ReadingMode.ContinuousVertical
		if (!showsGallery) return FOOTER_BASE_HEIGHT

		const thumbnailWidth = isTablet ? 120 : 75
		const galleryHeight = (thumbnailWidth / thumbnailRatio) * GALLERY_SIZE_MODIFIER
		return FOOTER_BASE_HEIGHT + galleryHeight + 16
	}, [footerControls, readingMode, isTablet, thumbnailRatio])

	const targetBottom = insets.bottom + RESTING_MARGIN + (showControls ? footerHeight : 0)

	const bottom = useSharedValue(targetBottom)
	useEffect(() => {
		bottom.value = withTiming(targetBottom, { duration: 250, easing: Easing.out(Easing.quad) })
	}, [targetBottom, bottom])

	const containerStyle = useAnimatedStyle(() => ({ bottom: bottom.value }))

	const onPress = useCallback(() => {
		// replace (rather than push) so back doesn't stack up a chain of finished chapters
		router.replace({
			// @ts-expect-error: String path
			pathname: `/stump/${serverId}/books/${nextBook.id}/read`,
		})
	}, [router, serverId, nextBook.id])

	return (
		<Animated.View
			className="inset-x-0 absolute z-30 items-center"
			style={containerStyle}
			// let touches fall through to the reader everywhere except the button itself
			pointerEvents="box-none"
		>
			{isVisible && (
				<Animated.View entering={FADE_IN} exiting={FADE_OUT}>
					<Pressable
						onPress={onPress}
						accessibilityRole="button"
						accessibilityLabel={`Next chapter: ${nextBook.name}`}
						className="gap-3 px-5 py-3 border-edge bg-white flex-row items-center rounded-full border"
						style={({ pressed }) => ({ opacity: pressed ? 0.8 : 0.95 })}
					>
						<View style={{ maxWidth: 240 }}>
							<Text className="text-xs text-black opacity-60" numberOfLines={1}>
								Next chapter
							</Text>
							<Text className="text-sm font-medium text-black" numberOfLines={1}>
								{nextBook.name}
							</Text>
						</View>
						<Icon as={ChevronRight} size={20} color="black" />
					</Pressable>
				</Animated.View>
			)}
		</Animated.View>
	)
}
