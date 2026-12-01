import { useGraphQLMutation } from '@stump/client'
import { graphql, SeriesBooksSceneSeriesNameQuery, UserPermission } from '@stump/graphql'
import { useQueryClient } from '@tanstack/react-query'
import { CheckCheck, DownloadCloud, Info, ScanLine, Undo2 } from 'lucide-react-native'
import { useMemo } from 'react'

import { useEntityListHeader } from '~/components/filter/EntityListHeader'
import { ActionDef } from '~/components/filter/types'
import { MiniEntityStatCards } from '~/components/stats'
import { SystemAlert } from '~/components/ui/system-alert'
import { useStumpServer } from '~/providers/StumpServerProvider'

import { useBooksFilterMenu } from './BooksFilterMenu'
import { useSeriesBooksSortAndDisplayMenu } from './SeriesBooksSortAndDisplayMenu'

const scanMutation = graphql(`
	mutation SeriesBooksListHeaderScanSeries($id: ID!) {
		scanSeries(id: $id)
	}
`)

type SeriesActionsProps = {
	onShowOverview: () => void
	onDownloadSeries: () => void
	onMarkSeriesRead: () => void
	onMarkSeriesUnread: () => void
}

type Props = {
	seriesId: string
	layoutKey: string
	stats: NonNullable<SeriesBooksSceneSeriesNameQuery['seriesById']>['stats']
	additionalActions: SeriesActionsProps
}

export function SeriesBooksListHeader({ seriesId, layoutKey, stats, additionalActions }: Props) {
	const client = useQueryClient()
	const { mutate: scanSeries } = useGraphQLMutation(scanMutation, {
		onSuccess: () => {
			setTimeout(
				() =>
					client.refetchQueries({
						queryKey: ['seriesById', seriesId],
						exact: false,
					}),
				2000,
			)
		},
	})

	const { checkPermission } = useStumpServer()

	const actions = useMemo(() => {
		const result: ActionDef[] = [
			{
				key: 'overview',
				label: 'Overview',
				icon: { ios: 'info.circle', android: Info },
				onPress: additionalActions.onShowOverview,
			},
		]

		result.push(
			{
				key: 'mark-read',
				label: 'Mark Series as Read',
				icon: { ios: 'checkmark.circle', android: CheckCheck },
				onPress: () => {
					SystemAlert.alert(
						'Mark Series as Read',
						'This marks every unread book in the series as read.',
						[
							{ text: 'Cancel', style: 'cancel' },
							{ text: 'Mark as read', onPress: additionalActions.onMarkSeriesRead },
						],
					)
				},
			},
			{
				key: 'mark-unread',
				label: 'Mark Series as Unread',
				icon: { ios: 'arrow.uturn.backward.circle', android: Undo2 },
				onPress: () => {
					SystemAlert.alert(
						'Mark Series as Unread',
						'This clears the reading progress and read history of every book in the series.',
						[
							{ text: 'Cancel', style: 'cancel' },
							{
								text: 'Mark as unread',
								style: 'destructive',
								onPress: additionalActions.onMarkSeriesUnread,
							},
						],
					)
				},
			},
		)

		if (checkPermission(UserPermission.ScanLibrary)) {
			result.push({
				key: 'scan',
				label: 'Scan Series',
				icon: { ios: 'document.viewfinder', android: ScanLine },
				onPress: () => scanSeries({ id: seriesId }),
			})
		}

		if (checkPermission(UserPermission.DownloadFile)) {
			result.push({
				key: 'download',
				label: 'Download Series',
				icon: { ios: 'arrow.down.circle', android: DownloadCloud },
				onPress: () => {
					SystemAlert.alert(
						'Download Series',
						'Are you sure you want to download the entire series?',
						[
							{ text: 'Cancel', style: 'cancel' },
							{ text: 'Download', onPress: additionalActions.onDownloadSeries },
						],
					)
				},
			})
		}

		return result
	}, [additionalActions, checkPermission, scanSeries, seriesId])

	const sortMenu = useSeriesBooksSortAndDisplayMenu({
		layoutKey,
		actions,
	})
	const filterMenu = useBooksFilterMenu({ libraryType: false })

	const menuFragment = useEntityListHeader({
		filterMenu,
		sortMenu,
	})

	return (
		<>
			{menuFragment}
			<MiniEntityStatCards stats={stats} />
		</>
	)
}
