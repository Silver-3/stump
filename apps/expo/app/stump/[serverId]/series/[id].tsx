import { TrueSheet } from '@lodev09/react-native-true-sheet'
import { FlashList, FlashListRef } from '@shopify/flash-list'
import {
	useGraphQLMutation,
	useInfiniteGraphQL,
	useRefetch,
	useSuspenseGraphQL,
} from '@stump/client'
import {
	graphql,
	SeriesBooksScreenQuery,
	useFragment as unmaskFragment,
	UserPermission,
} from '@stump/graphql'
import { keepPreviousData } from '@tanstack/react-query'
import { useFocusEffect, useLocalSearchParams } from 'expo-router'
import { useNavigationState, useScrollToTop } from 'expo-router/react-navigation'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { BackHandler, Platform } from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'
import { toast } from 'sonner-native'
import { useStore } from 'zustand'
import { useShallow } from 'zustand/react/shallow'

import { BackgroundGradient, useBackgroundGradient } from '~/components/BackgroundGradient'
import { BookListItem } from '~/components/book'
import { bookListItemFragment } from '~/components/book/BookListItem'
import { BookSelectionBar } from '~/components/book/BookSelectionBar'
import { SeriesBooksListHeader } from '~/components/book/listHeader/SeriesBooksListHeader'
import ListEmpty from '~/components/ListEmpty'
import { useListSizing } from '~/components/listLayout'
import RefreshControl from '~/components/RefreshControl'
import {
	SeriesOverviewSection,
	SeriesOverviewSheet,
	usePrefetchSeriesOverview,
} from '~/components/series'
import { Button, RefreshButton, Text } from '~/components/ui'
import { SystemAlert } from '~/components/ui/system-alert'
import { ON_END_REACHED_THRESHOLD } from '~/lib/constants'
import { useDownloadSeries } from '~/lib/hooks/db/downloadSeries'
import { useDownloadedBookIds } from '~/lib/hooks/db/downloads'
import { type BulkBookTarget, useBulkBookActions } from '~/lib/hooks/useBulkBookActions'
import { useDynamicHeader } from '~/lib/hooks/useDynamicHeader'
import { useStumpServer } from '~/providers/StumpServerProvider'
import {
	BookFilterContext,
	createBookFilterStore,
	resolveBookOrderBy,
	SERIES_POSITION_SORT,
} from '~/stores/filters'
import { useBooksLayout } from '~/stores/layout'
import { createSelectionStore } from '~/stores/selection'

const query = graphql(`
	query SeriesBooksSceneSeriesName($id: ID!) {
		seriesById(id: $id) {
			resolvedName
			stats {
				bookCount
				completedBooks
				inProgressBooks
				totalReadingTimeSeconds
			}
			libraryId
		}
	}
`)

const booksQuery = graphql(`
	query SeriesBooksScreen(
		$filter: MediaFilterInput!
		$pagination: Pagination
		$orderBy: [MediaOrderBy!]
	) {
		media(filter: $filter, pagination: $pagination, orderBy: $orderBy) {
			nodes {
				id
				...BookListItem
				thumbnail {
					metadata {
						averageColor
					}
				}
			}
			pageInfo {
				__typename
				... on OffsetPaginationInfo {
					totalPages
					currentPage
					pageSize
					pageOffset
					zeroBased
				}
			}
		}
	}
`)
type Node = SeriesBooksScreenQuery['media']['nodes'][number]

export default function Screen() {
	const navigationState = useNavigationState((state) => state.routes)
	const { id } = useLocalSearchParams<{ id: string }>()
	const {
		data: { seriesById: series },
	} = useSuspenseGraphQL(query, ['seriesById', id], { id })
	const { downloadSeries } = useDownloadSeries()

	const showBackButton = useMemo(() => {
		return navigationState?.length <= 1 && Platform.OS === 'ios'
	}, [navigationState])

	const sheetRef = useRef<TrueSheet>(null)
	const prefetch = usePrefetchSeriesOverview()

	if (!series) {
		throw new Error(`Series with ID ${id} not found`)
	}

	// eslint-disable-next-line react-hooks/refs
	const selectionStore = useRef(createSelectionStore()).current
	const isSelecting = useStore(selectionStore, (state) => state.isSelecting)
	const selectionState = useStore(selectionStore, (state) => state.selectionState)

	useDynamicHeader({
		title: isSelecting ? `${selectionState.size} selected` : series.resolvedName,
		showBackButton,
	})

	useEffect(() => {
		prefetch(id)
	}, [id, prefetch])

	// eslint-disable-next-line react-hooks/refs
	const store = useRef(createBookFilterStore({}, SERIES_POSITION_SORT)).current
	const { filters, sort, resetFilters } = useStore(
		store,
		useShallow((state) => ({
			filters: state.filters,
			sort: state.sort,
			resetFilters: state.resetFilters,
		})),
	)

	const { data, hasNextPage, fetchNextPage, refetch } = useInfiniteGraphQL(
		booksQuery,
		['seriesBooks', id, filters, sort],
		{
			filter: {
				...filters,
				seriesId: { eq: id },
			},
			orderBy: resolveBookOrderBy(sort),
			pagination: { offset: { page: 1 } },
		},
		{
			placeholderData: keepPreviousData,
		},
	)

	const nodes = data?.pages.flatMap((page) => page.media.nodes) || []

	const { checkPermission } = useStumpServer()
	const { markAsRead, markAsUnread, downloadBooks, removeDownloads, isWorking } =
		useBulkBookActions({
			seriesId: id,
		})
	const downloadedBookIds = useDownloadedBookIds()

	const exitSelection = useCallback(
		() => selectionStore.getState().resetSelection(),
		[selectionStore],
	)

	const startSelection = useCallback(
		(bookId: string) => {
			const { setIsSelecting, setSelection } = selectionStore.getState()
			setIsSelecting(true)
			setSelection([bookId])
		},
		[selectionStore],
	)

	const toggleSelection = useCallback(
		(bookId: string) => {
			const { toggleSelection: toggle, resetSelection } = selectionStore.getState()
			toggle(bookId)
			// Deselecting the last book leaves selection mode, like most galleries do
			if (selectionStore.getState().selectionState.size === 0) {
				resetSelection()
			}
		},
		[selectionStore],
	)

	const isAllSelected = nodes.length > 0 && selectionState.size >= nodes.length

	const onToggleSelectAll = useCallback(() => {
		const { setSelection, clearSelection } = selectionStore.getState()
		if (isAllSelected) {
			clearSelection()
		} else {
			setSelection(nodes.map((node) => node.id))
		}
	}, [selectionStore, isAllSelected, nodes])

	const getSelectedTargets = useCallback(
		(): BulkBookTarget[] =>
			nodes
				.filter((node) => selectionState.has(node.id))
				.map((node) => {
					const book = unmaskFragment(bookListItemFragment, node)
					return {
						id: node.id,
						isReading: !!book.readProgress,
						hasHistory: !!book.readHistory?.length,
					}
				}),
		[nodes, selectionState],
	)

	const onMarkRead = useCallback(async () => {
		await markAsRead(getSelectedTargets())
		exitSelection()
	}, [markAsRead, getSelectedTargets, exitSelection])

	const onMarkUnread = useCallback(() => {
		const targets = getSelectedTargets()
		SystemAlert.alert(
			'Mark as unread',
			`This clears the reading progress and read history of ${targets.length} ${
				targets.length === 1 ? 'book' : 'books'
			}.`,
			[
				{ text: 'Cancel', style: 'cancel' },
				{
					text: 'Mark as unread',
					style: 'destructive',
					onPress: async () => {
						await markAsUnread(targets)
						exitSelection()
					},
				},
			],
		)
	}, [getSelectedTargets, markAsUnread, exitSelection])

	// The list only holds the pages loaded so far, so series-wide actions page through the
	// whole series to find every book rather than relying on what's currently on screen
	const { mutateAsync: fetchBooksPage } = useGraphQLMutation(booksQuery)

	const fetchAllTargets = useCallback(async (): Promise<BulkBookTarget[]> => {
		const targets: BulkBookTarget[] = []
		const seen = new Set<string>()
		let page = 1
		let totalPages = 1

		do {
			const result = await fetchBooksPage({
				filter: { seriesId: { eq: id } },
				// The server rejects a null orderBy, so always send the same ordering the list uses
				orderBy: resolveBookOrderBy(sort),
				pagination: { offset: { page, pageSize: 100 } },
			})
			const media = result.media
			if (media.nodes.length === 0) break

			for (const node of media.nodes) {
				if (seen.has(node.id)) continue
				seen.add(node.id)
				const book = unmaskFragment(bookListItemFragment, node)
				targets.push({
					id: node.id,
					isReading: !!book.readProgress,
					hasHistory: !!book.readHistory?.length,
				})
			}

			if (media.pageInfo.__typename === 'OffsetPaginationInfo') {
				totalPages = media.pageInfo.totalPages
			}
			page += 1
		} while (page <= totalPages)

		return targets
	}, [fetchBooksPage, id, sort])

	const runSeriesAction = useCallback(
		async (label: string, apply: (targets: BulkBookTarget[]) => Promise<void>) => {
			const toastId = toast.loading('Checking series…')
			try {
				const targets = await fetchAllTargets()
				console.log(`[series ${label}] fetched ${targets.length} books`, {
					reading: targets.filter((t) => t.isReading).length,
					withHistory: targets.filter((t) => t.hasHistory).length,
				})
				if (!targets.length) {
					toast.error('No books found in this series')
					return
				}
				toast.loading(`Updating ${targets.length} books…`, { id: toastId })
				await apply(targets)
			} catch (error) {
				console.error(`Failed to mark series as ${label}`, error)
				toast.error(`Failed to mark series as ${label}`)
			} finally {
				toast.dismiss(toastId)
			}
		},
		[fetchAllTargets],
	)

	const onMarkSeriesRead = useCallback(
		() =>
			runSeriesAction('read', (targets) =>
				markAsRead(targets, { refetchTargets: fetchAllTargets }),
			),
		[runSeriesAction, markAsRead, fetchAllTargets],
	)

	const onMarkSeriesUnread = useCallback(
		() =>
			runSeriesAction('unread', (targets) =>
				markAsUnread(targets, { refetchTargets: fetchAllTargets }),
			),
		[runSeriesAction, markAsUnread, fetchAllTargets],
	)

	const actions = useMemo(
		() => ({
			onShowOverview: () => sheetRef.current?.present(),
			onDownloadSeries: () => downloadSeries(id),
			onMarkSeriesRead,
			onMarkSeriesUnread,
		}),
		[id, downloadSeries, onMarkSeriesRead, onMarkSeriesUnread],
	)

	const onDownloadSelected = useCallback(async () => {
		await downloadBooks(Array.from(selectionState))
		exitSelection()
	}, [downloadBooks, selectionState, exitSelection])

	const selectedDownloadedIds = useMemo(
		() => Array.from(selectionState).filter((bookId) => downloadedBookIds.has(bookId)),
		[selectionState, downloadedBookIds],
	)

	const onRemoveDownloads = useCallback(() => {
		const count = selectedDownloadedIds.length
		if (!count) return
		SystemAlert.alert(
			'Remove downloads',
			`This removes ${count} downloaded ${count === 1 ? 'book' : 'books'} from this device. They stay on the server.`,
			[
				{ text: 'Cancel', style: 'cancel' },
				{
					text: 'Remove',
					style: 'destructive',
					onPress: async () => {
						await removeDownloads(selectedDownloadedIds)
						exitSelection()
					},
				},
			],
		)
	}, [selectedDownloadedIds, removeDownloads, exitSelection])

	// Back (Android hardware/gesture) leaves selection mode first, and selection never outlives the screen
	useFocusEffect(
		useCallback(() => {
			const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
				if (selectionStore.getState().isSelecting) {
					selectionStore.getState().resetSelection()
					return true
				}
				return false
			})
			return () => {
				subscription.remove()
				selectionStore.getState().resetSelection()
			}
		}, [selectionStore]),
	)

	const [isRefetching, handleRefetch] = useRefetch(refetch)

	const onEndReached = useCallback(() => {
		if (hasNextPage) {
			fetchNextPage()
		}
	}, [hasNextPage, fetchNextPage])

	const listRef = useRef<FlashListRef<Node>>(null)
	useScrollToTop(listRef)

	const isFiltered = Object.keys(filters).length > 0

	const layoutKey = `library-${series.libraryId}-seriesBooks`
	const layout = useBooksLayout(layoutKey, (state) => state.layout)
	const { numColumns, paddingHorizontal, ItemSeparatorComponent } = useListSizing({ layout })

	const { colors, headerColor, viewabilityConfigCallbackPairs } = useBackgroundGradient({
		data: nodes,
		layout,
		flashListRef: listRef,
	})
	useEffect(() => {
		listRef.current?.recomputeViewableItems()
	}, [filters, layout, sort])

	return (
		<BookFilterContext.Provider value={store}>
			<SafeAreaView style={{ flex: 1 }} edges={['left', 'right']}>
				<BackgroundGradient colors={colors} androidHeaderColor={headerColor} layout={layout} />

				<FlashList
					key={layout} // force re-render when layout changes
					ref={listRef}
					data={nodes}
					renderItem={({ item }) => (
						<BookListItem
							layout={layout}
							book={item}
							selection={{
								isSelecting,
								isSelected: selectionState.has(item.id),
								onToggle: () => toggleSelection(item.id),
								onStart: () => startSelection(item.id),
							}}
						/>
					)}
					// FlashList is a pure component, so changes in selection need to be passed explicitly
					extraData={{ isSelecting, selectionState }}
					contentContainerStyle={{
						paddingHorizontal,
						paddingVertical: 16,
						// leave room for the selection bar so the last items stay reachable
						paddingBottom: isSelecting ? 160 : 16,
					}}
					numColumns={numColumns}
					onEndReachedThreshold={ON_END_REACHED_THRESHOLD}
					onEndReached={onEndReached}
					viewabilityConfigCallbackPairs={viewabilityConfigCallbackPairs}
					ListHeaderComponent={
						<>
							<SeriesOverviewSection seriesId={id} onShowDetails={actions.onShowOverview} />
							<SeriesBooksListHeader
								seriesId={id}
								layoutKey={layoutKey}
								stats={series.stats}
								additionalActions={actions}
							/>
						</>
					}
					ListHeaderComponentStyle={{ paddingBottom: 16, marginHorizontal: -paddingHorizontal }}
					contentInsetAdjustmentBehavior="always"
					refreshControl={
						nodes.length > 0 ? (
							<RefreshControl refreshing={isRefetching} onRefresh={handleRefetch} />
						) : undefined
					}
					ListEmptyComponent={
						<ListEmpty
							message={isFiltered ? 'No books found matching your filters' : 'No books returned'}
							actions={
								<>
									{isFiltered && (
										<Button
											size="lg"
											roundness="full"
											variant="secondary"
											onPress={() => resetFilters()}
										>
											<Text>Clear Filters</Text>
										</Button>
									)}
									<RefreshButton
										size="lg"
										roundness="full"
										onPress={() => handleRefetch()}
										isRefreshing={isRefetching}
									>
										<Text>Refresh</Text>
									</RefreshButton>
								</>
							}
						/>
					}
					ItemSeparatorComponent={ItemSeparatorComponent}
				/>

				{isSelecting && (
					<BookSelectionBar
						selectedCount={selectionState.size}
						isAllSelected={isAllSelected}
						isWorking={isWorking}
						canDownload={checkPermission(UserPermission.DownloadFile)}
						canRemoveDownload={selectedDownloadedIds.length > 0}
						onToggleSelectAll={onToggleSelectAll}
						onMarkRead={onMarkRead}
						onMarkUnread={onMarkUnread}
						onDownload={onDownloadSelected}
						onRemoveDownload={onRemoveDownloads}
						onCancel={exitSelection}
					/>
				)}
			</SafeAreaView>

			<SeriesOverviewSheet ref={sheetRef} seriesId={id} />
		</BookFilterContext.Provider>
	)
}
