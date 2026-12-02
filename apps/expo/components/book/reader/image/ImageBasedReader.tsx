import { Zoomable, ZoomableRef } from '@likashefqet/react-native-image-zoom'
import { FlashList, useMappingHelper } from '@shopify/flash-list'
import { ReadingDirection, ReadingMode } from '@stump/graphql'
import { PageSetIndexes } from '@stump/sdk'
import { STUMP_SAVE_BASIC_SESSION_HEADER } from '@stump/sdk/constants'
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { NativeScrollEvent, NativeSyntheticEvent, useWindowDimensions, View } from 'react-native'
import {
	GestureStateChangeEvent,
	State,
	TapGestureHandlerEventPayload,
} from 'react-native-gesture-handler'
import { useSharedValue } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Success } from 'react-native-turbo-image'

import { TurboImage } from '~/components/image'
import { useDisplay, usePrevious } from '~/lib/hooks'
import { useReaderStore } from '~/stores'
import { useBookPreferences } from '~/stores/reader'

import { useImageBasedReader } from './context'

// TODO: The reading directions don't play well with the pinch and zoom, particularly the continuous
// scroll modes. I think when it is set to continuous, the zoom might have to be on the list?
// Not 100% sure, it is REALLY janky right now.
// When Zoomable is on the list for continuous scrolling, panning is weird because there is the list scroll
// and the Zoomable pan, but Zoomable pan vertically/horizontally won't scroll the vertical/horizontal list
// TODO: Account for the image scaling settings

type Props = {
	/**
	 * The initial page to start the reader on
	 */
	initialPage: number
	onPastEndReached?: () => void
	/**
	 * Called when the end of the book's content scrolls into (true) or out of (false) view. Unlike
	 * onPastEndReached, this works for every reading mode and on Android
	 */
	onAtEndChange?: (isAtEnd: boolean) => void
}

// How close (in px) to the end of the content counts as "at the end"
const AT_END_THRESHOLD = 48

// Taps closer together than this are treated as one navigation (the zoom view already holds a
// single tap back to rule out a double tap, so real taps are never this close)
const NAVIGATION_DEBOUNCE_MS = 100

/**
 * A reader for books that are image-based, where each page should be displayed as an image
 */
export default function ImageBasedReader({ initialPage, onPastEndReached, onAtEndChange }: Props) {
	const { book, onPageChanged, pageSets, currentPage, flashListRef, serverId } =
		useImageBasedReader()
	const {
		preferences: { readingMode, readingDirection, doublePageBehavior },
	} = useBookPreferences({ book, serverId })
	const { height, width } = useWindowDimensions()
	const insets = useSafeAreaInsets()

	const [zoomResetCounter, setZoomResetCounter] = useState(0)

	const deviceOrientation = useMemo(
		() => (width > height ? 'landscape' : 'portrait'),
		[width, height],
	)

	const deviceOrientationChanged = usePrevious(deviceOrientation) !== deviceOrientation
	const doublePageBehaviorChanged = usePrevious(doublePageBehavior) !== doublePageBehavior
	useEffect(
		() => {
			if (!currentPage) return
			if (deviceOrientationChanged || doublePageBehaviorChanged) {
				const scrollTo = pageSets.findIndex((set) => set.includes(currentPage - 1))
				if (scrollTo === -1) return
				flashListRef?.current?.scrollToIndex({ index: scrollTo, animated: false })
			}
		},
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[deviceOrientationChanged, doublePageBehaviorChanged],
	)

	/**
	 * A callback that updates the read progress of the current page. This will be
	 * called whenever the user changes the page in the reader.
	 *
	 * If the reader is in incognito mode, this will do nothing.
	 */
	const handlePageChanged = useCallback(
		async (page: number) => {
			onPageChanged?.(page)
		},
		[onPageChanged],
	)

	useEffect(() => {
		didCallEndReached.current = false
	}, [currentPage])

	// Page navigation from taps. It's driven by refs (rather than the index of whichever page
	// happened to receive the tap) so a recycled or stale page can never send us to the wrong place
	const currentIndexRef = useRef<number | null>(null)
	const lastNavigationRef = useRef(0)
	const pageSetsRef = useRef(pageSets)
	const currentPageRef = useRef(currentPage)
	const onPastEndReachedRef = useRef(onPastEndReached)
	useEffect(() => {
		pageSetsRef.current = pageSets
		currentPageRef.current = currentPage
		onPastEndReachedRef.current = onPastEndReached
	}, [pageSets, currentPage, onPastEndReached])

	const navigateBy = useCallback(
		(modifier: number) => {
			if (!modifier) return

			// A single tap should only ever move one page. Anything arriving this soon after the
			// last navigation is a duplicate event, not a deliberate second tap
			const now = Date.now()
			if (now - lastNavigationRef.current < NAVIGATION_DEBOUNCE_MS) return
			lastNavigationRef.current = now

			const sets = pageSetsRef.current
			const base =
				currentIndexRef.current ??
				Math.max(
					0,
					sets.findIndex((set) => set.includes((currentPageRef.current ?? initialPage) - 1)),
				)
			const next = base + modifier

			if (next >= 0 && next < sets.length) {
				currentIndexRef.current = next
				flashListRef.current?.scrollToIndex({ index: next, animated: false })
			}

			if (next === sets.length) onPastEndReachedRef.current?.()
		},
		[flashListRef, initialPage],
	)

	const isRtl = readingDirection === ReadingDirection.Rtl
	const isVertical = readingMode === ReadingMode.ContinuousVertical

	const isAtEndRef = useRef(false)
	const updateAtEnd = useCallback(
		(isAtEnd: boolean) => {
			if (isAtEndRef.current === isAtEnd) return
			isAtEndRef.current = isAtEnd
			onAtEndChange?.(isAtEnd)

			// onViewableItemsChanged only reports the *first* visible item. In the continuous modes, when
			// the end of the content is reached the last page is usually visible alongside earlier ones,
			// so it is never reported and progress stalls at "1 page left" (never marked as complete).
			// Reaching the end means the last page is on screen, so report it explicitly
			if (isAtEnd) {
				const sets = pageSetsRef.current
				const lastIndex = sets.at(-1)?.at(-1)
				if (lastIndex == null) return
				const lastPage = lastIndex + 1
				if (currentPageRef.current !== lastPage) {
					currentPageRef.current = lastPage
					handlePageChanged(lastPage)
				}
			}
		},
		[onAtEndChange, handlePageChanged],
	)

	// The list is remounted when these change, so whatever we knew about the end no longer applies
	useEffect(
		() => {
			isAtEndRef.current = false
			currentIndexRef.current = null
			onAtEndChange?.(false)
		},
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[isVertical, deviceOrientation],
	)

	// Note: The past-end check does not work for Android (or vertical scrolling), see updateAtEnd
	const didCallEndReached = useRef(false)
	const handleScroll = useCallback(
		(event: NativeSyntheticEvent<NativeScrollEvent>) => {
			const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent

			// Before the content is measured, "distance from end" is meaningless
			if (contentSize.width > 0 && contentSize.height > 0) {
				const distanceFromEnd = isVertical
					? contentSize.height - (contentOffset.y + layoutMeasurement.height)
					: contentSize.width - (contentOffset.x + layoutMeasurement.width)
				updateAtEnd(distanceFromEnd <= AT_END_THRESHOLD)
			}

			if (didCallEndReached.current) return

			const targetContentOffset = event.nativeEvent.targetContentOffset || contentOffset

			// invertion transform accounts for RTL already
			const isPastEnd = contentOffset.x + layoutMeasurement.width > contentSize.width
			const isTargetPastEnd = targetContentOffset.x + layoutMeasurement.width > contentSize.width

			if (isPastEnd && isTargetPastEnd) {
				// eslint-disable-next-line react-hooks/immutability
				didCallEndReached.current = true
				onPastEndReached?.()
			}
		},
		[isVertical, updateAtEnd, onPastEndReached],
	)

	return (
		<View style={[{ width, height }, isRtl && { transform: [{ scaleX: -1 }] }]}>
			<FlashList
				key={`${isVertical}-${deviceOrientation}`}
				ref={flashListRef}
				data={pageSets}
				keyExtractor={(item) => item.toString()}
				renderItem={({ item }) => (
					<PageSet
						pageIndexes={item}
						maxWidth={width}
						maxHeight={height}
						navigateBy={navigateBy}
						zoomResetCounter={zoomResetCounter}
					/>
				)}
				contentContainerStyle={
					isVertical && { paddingTop: insets.top, paddingBottom: insets.bottom }
				}
				horizontal={!isVertical}
				pagingEnabled={readingMode === ReadingMode.Paged}
				drawDistance={isVertical ? height : width}
				viewabilityConfig={{ viewAreaCoveragePercentThreshold: 20 }}
				onViewableItemsChanged={({ viewableItems }) => {
					const firstVisibleItem = viewableItems.filter(({ isViewable }) => isViewable).at(0)
					if (!firstVisibleItem) return

					const { item } = firstVisibleItem

					if (firstVisibleItem.index != null) {
						currentIndexRef.current = firstVisibleItem.index
					}

					const itemIdx = item[item.length - 1]
					if (itemIdx == null) return

					// This callback fires *after* scrolling settles, and only reports the first visible item.
					// If we're at the end, that would overwrite the last page reported by updateAtEnd with
					// an earlier one (e.g. 24 of 25), so keep reporting the last page while at the end
					const lastIndex = pageSetsRef.current.at(-1)?.at(-1)
					const page = isAtEndRef.current && lastIndex != null ? lastIndex + 1 : itemIdx + 1

					if (firstVisibleItem) {
						currentPageRef.current = page
						handlePageChanged(page)
					}
				}}
				initialScrollIndex={
					// If we change between 'vertical' and 'horizontal' key, we want the current page instead
					pageSets.findIndex((set) => set.includes((currentPage ?? initialPage) - 1)) || 0
				}
				initialScrollIndexParams={isVertical ? { viewOffset: -insets.top } : undefined}
				showsHorizontalScrollIndicator={false}
				onScroll={handleScroll}
				// Covers opening a book already sitting at the end, where no scroll event is fired. The
				// threshold is a fraction of the visible length, so this roughly matches AT_END_THRESHOLD
				onEndReached={() => updateAtEnd(true)}
				onEndReachedThreshold={0.02}
				onMomentumScrollEnd={() => setZoomResetCounter((c) => c + 1)}
			/>
		</View>
	)
}

type PageSetProps = {
	pageIndexes: PageSetIndexes
	maxWidth: number
	maxHeight: number
	navigateBy: (modifier: number) => void
	zoomResetCounter: number
}

const PageSet = React.memo(
	({
		pageIndexes: unresolvedPageIndexes,
		maxWidth,
		maxHeight,
		navigateBy,
		zoomResetCounter,
	}: PageSetProps) => {
		const {
			book,
			pageURL,
			imageSizes = {},
			setImageSizes,
			requestHeaders,
			serverId,
		} = useImageBasedReader()
		const {
			preferences: { tapSidesToNavigate, readingDirection, readingMode, allowDownscaling },
		} = useBookPreferences({ book, serverId })
		const { isTablet } = useDisplay()
		const { getMappingKey } = useMappingHelper()

		const scale = useSharedValue(1)
		const showControls = useReaderStore((state) => state.showControls)
		const setShowControls = useReaderStore((state) => state.setShowControls)

		const tapThresholdRatio = isTablet ? 4 : 5

		const zoomableRef = useRef<ZoomableRef>(null)

		const isRtl = readingDirection === ReadingDirection.Rtl
		const pageIndexes = isRtl ? [...unresolvedPageIndexes].reverse() : unresolvedPageIndexes

		useEffect(() => {
			zoomableRef.current?.reset()
		}, [zoomResetCounter])

		const onCheckForNavigationTaps = useCallback(
			(x: number) => {
				const isLeft = x < maxWidth / tapThresholdRatio
				const isRight = x > maxWidth - maxWidth / tapThresholdRatio

				let modifier = 0
				if (isLeft) modifier = readingDirection === ReadingDirection.Rtl ? 1 : -1
				if (isRight) modifier = readingDirection === ReadingDirection.Rtl ? -1 : 1

				navigateBy(modifier)

				return isLeft || isRight
			},
			[maxWidth, tapThresholdRatio, readingDirection, navigateBy],
		)

		const onSingleTap = useCallback(
			(event: GestureStateChangeEvent<TapGestureHandlerEventPayload>) => {
				if (event.state !== State.ACTIVE) return

				if (!tapSidesToNavigate || readingMode !== ReadingMode.Paged) {
					setShowControls(!showControls)
					return
				}

				// event.absoluteX vs event.x bc event.x is the coordinate on the image not the screen. so
				// if e.g. zoomed in, event.x could be in the middle of the image but the user actually an edge
				const didNavigate = onCheckForNavigationTaps(event.absoluteX)
				if (didNavigate) {
					zoomableRef.current?.reset()
				} else {
					setShowControls(!showControls)
				}
			},
			[showControls, setShowControls, onCheckForNavigationTaps, tapSidesToNavigate, readingMode],
		)

		const onImageLoaded = useCallback(
			(event: NativeSyntheticEvent<Success>, pageIndex: number) => {
				const { height, width } = event.nativeEvent
				if (!height || !width) return
				const ratio = width / height

				setImageSizes((prev) => {
					const prevSize = prev[pageIndex]
					const isDifferent =
						prevSize?.height !== height || prevSize?.width !== width || prevSize?.ratio !== ratio

					if (isDifferent) {
						return { ...prev, [pageIndex]: { height, width, ratio } }
					}
					return prev
				})
			},
			[setImageSizes],
		)

		const imageRatios = pageIndexes.map((pageIndex) => imageSizes?.[pageIndex]?.ratio)
		const roughPageRenderWidth = pageIndexes.length > 1 ? maxWidth / 2 : maxWidth

		return (
			<View style={isRtl && { transform: [{ scaleX: -1 }] }}>
				<Zoomable
					ref={zoomableRef}
					minScale={1}
					maxScale={5}
					scale={scale}
					doubleTapScale={2.5}
					isSingleTapEnabled={true}
					isDoubleTapEnabled={true}
					onSingleTap={onSingleTap}
					onDoubleTap={(zoomType) => {
						if (zoomType === 'ZOOM_OUT') {
							setTimeout(() => {
								zoomableRef.current?.reset()
							}, 0)
						}
					}}
				>
					<View
						className="relative flex-row items-center justify-center"
						style={{
							height:
								// For the paged reader, this container takes the whole height so we can center vertically,
								// but for the vertical reader we only want it to take the image height
								readingMode === ReadingMode.ContinuousVertical && imageRatios[0]
									? maxWidth / imageRatios[0]
									: maxHeight,
							width: maxWidth,
						}}
					>
						{pageIndexes.map((pageIndex, i) => {
							const imageRatio = imageRatios[i]

							return (
								<TurboImage
									key={getMappingKey(pageIndex, i)}
									source={{
										uri: pageURL(pageIndex + 1),
										headers: {
											...requestHeaders?.(),
											[STUMP_SAVE_BASIC_SESSION_HEADER]: 'false',
										},
									}}
									style={{
										height: '100%',
										maxWidth: pageIndexes.length > 1 ? '50%' : '100%',
										aspectRatio: imageRatio,
									}}
									resizeMode="contain"
									resize={allowDownscaling ? roughPageRenderWidth * 1.2 : undefined}
									onSuccess={(event) => onImageLoaded(event, pageIndex)}
								/>
							)
						})}
					</View>
				</Zoomable>
			</View>
		)
	},
)
PageSet.displayName = 'PageSet'
