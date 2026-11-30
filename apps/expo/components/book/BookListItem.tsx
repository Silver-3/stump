import { parseGraphQLDateTime, parseGraphQLPercentageDecimal } from '@stump/client'
import { FragmentType, graphql, InterfaceLayout, useFragment } from '@stump/graphql'
import * as Haptics from 'expo-haptics'
import { useRouter } from 'expo-router'
import { View } from 'react-native'

import { useTranslate } from '~/lib/hooks'
import { useIsBookDownloaded } from '~/lib/hooks/db'
import { useActiveServer } from '~/providers/ActiveServerProvider'

import GridImageItem from '../listLayout/grid/GridImageItem'
import { ListRowItem } from '../listLayout/list'
import { Text } from '../ui'

export const bookListItemFragment = graphql(`
	fragment BookListItem on Media {
		id
		resolvedName
		thumbnail {
			url
			metadata {
				averageColor
				colors {
					color
					percentage
				}
				thumbhash
			}
			height
			width
		}
		pages
		readProgress {
			page
			percentageCompleted
		}
		readHistory {
			completedAt
		}
	}
`)

export type IBookListItemFragment = FragmentType<typeof bookListItemFragment>

export type BookItemSelection = {
	/** True while the parent list is in multi-select mode */
	isSelecting: boolean
	isSelected: boolean
	/** Add or remove this book from the selection */
	onToggle: () => void
	/** Enter multi-select mode with this book selected (triggered by long press) */
	onStart: () => void
}

type Props = {
	layout: InterfaceLayout
	book: IBookListItemFragment
	onPress?: () => void
	/** Opt-in multi-select behavior: long press to start, tap to toggle */
	selection?: BookItemSelection
}

export default function BookListItem({ layout, book, onPress, selection }: Props) {
	const router = useRouter()
	const { translate } = useTranslate()
	const {
		activeServer: { id: serverID },
	} = useActiveServer()
	const data = useFragment(bookListItemFragment, book)
	const isDownloaded = useIsBookDownloaded(data.id, serverID)

	// While technically completed if read history has length, an active read session
	// takes precedence
	const isComplete = !!data.readHistory?.length && !data.readProgress
	const percentageCompleted = isComplete
		? 100
		: parseGraphQLPercentageDecimal(data.readProgress?.percentageCompleted)
	const numberOfReads = data.readHistory?.length
	const latestCompletionDate = parseGraphQLDateTime(data.readHistory.at(0)?.completedAt)

	const sharedProps = {
		uri: data.thumbnail.url,
		title: data.resolvedName,
		onPress: () => {
			if (selection?.isSelecting) {
				selection.onToggle()
			} else if (onPress) {
				onPress()
			} else {
				router.navigate(`/stump/${serverID}/books/${data.id}`)
			}
		},
		onLongPress: selection
			? () => {
					Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
					if (selection.isSelecting) {
						selection.onToggle()
					} else {
						selection.onStart()
					}
				}
			: undefined,
		selectionMode: selection?.isSelecting,
		isSelected: selection?.isSelected,
		placeholderData: data.thumbnail.metadata,
		originalDimensions:
			data.thumbnail.width && data.thumbnail.height
				? { width: data.thumbnail.width, height: data.thumbnail.height }
				: null,
		percentageCompleted,
		numberOfReads,
		latestCompletionDate,
		isDownloaded,
	}

	if (layout === InterfaceLayout.Grid) {
		// TODO: a different color when series is ongoing and/or num issues on stump finished < total from meta?
		return (
			<View className="w-full items-center">
				<GridImageItem {...sharedProps} />
			</View>
		)
	}

	const currentPage = data.readProgress?.page

	// just demonstration, figure out what else
	const infoItems = (
		<>
			{currentPage != null && (
				<View className="squircle px-2.5 py-0.5 bg-black/5 dark:bg-white/10 flex-row items-end rounded-full">
					<Text size="sm">{`${translate('shared.common.page')} ${currentPage}`}</Text>
					<Text size="xs" className="pb-0.5 text-foreground-muted">{` / ${data.pages}`}</Text>
				</View>
			)}
			{currentPage == null && data.pages > 0 && (
				<View className="squircle px-2.5 py-0.5 bg-black/5 dark:bg-white/10 flex-row items-end rounded-full">
					<Text size="sm">{data.pages}</Text>
					<Text size="xs" className="pb-0.5 text-foreground-muted">
						{' '}
						{translate('shared.common.pages').toLocaleLowerCase()}
					</Text>
				</View>
			)}
		</>
	)

	return <ListRowItem {...sharedProps} infoItems={infoItems} />
}
