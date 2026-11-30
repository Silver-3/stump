import { useGraphQLMutation, useSDK } from '@stump/client'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useState } from 'react'
import { toast } from 'sonner'

import {
	completedMutation,
	deleteHistoryMutation,
	deleteMutation as clearProgressMutation,
} from '../useBookReadingActions'
import {
	BulkBookTarget,
	getMarkAsReadTargets,
	getMarkAsUnreadTargets,
	pluralizeBooks,
	runInBatches,
	summarizeResults,
} from './bulkActions'

type Params = {
	seriesId: string
}

/**
 * Actions which can be applied to many books at once (e.g. from a multi-select list)
 */
export function useBulkBookActions({ seriesId }: Params) {
	const client = useQueryClient()
	const { sdk } = useSDK()

	const [isWorking, setIsWorking] = useState(false)

	const { mutateAsync: completeBook } = useGraphQLMutation(completedMutation)
	const { mutateAsync: clearProgress } = useGraphQLMutation(clearProgressMutation)
	const { mutateAsync: clearHistory } = useGraphQLMutation(deleteHistoryMutation)

	/**
	 * Refresh what the single-book actions refresh (the book overview, in progress / continue
	 * reading), plus what a book's read state shows up in around a series
	 */
	const refresh = useCallback(async () => {
		await Promise.all([
			client.invalidateQueries({ queryKey: ['bookOverview'], exact: false }),
			client.invalidateQueries({ queryKey: [sdk.cacheKeys.bookOverview], exact: false }),
			client.invalidateQueries({ queryKey: ['keepReading'], exact: false }),
			client.invalidateQueries({ queryKey: [sdk.cacheKeys.inProgress], exact: false }),
			client.invalidateQueries({ queryKey: ['seriesById', seriesId], exact: false }),
			client.invalidateQueries({ queryKey: [sdk.cacheKeys.seriesBooks, seriesId], exact: false }),
			client.invalidateQueries({ queryKey: ['seriesBooks', seriesId], exact: false }),
		])
	}, [client, sdk.cacheKeys, seriesId])

	const report = useCallback(
		(results: PromiseSettledResult<unknown>[], successMessage: (n: number) => string) => {
			const { failed, succeeded } = summarizeResults(results)
			if (succeeded > 0) {
				toast.success(successMessage(succeeded))
			}
			if (failed > 0) {
				results.forEach((result) => {
					if (result.status === 'rejected') console.error(result.reason)
				})
				toast.error(`Failed to update ${pluralizeBooks(failed)}`)
			}
		},
		[],
	)

	/**
	 * Mark every untouched or in-progress book as read. Books that were already completed
	 * are skipped so that we don't pile on extra reads.
	 */
	const markAsRead = useCallback(
		async (targets: BulkBookTarget[]) => {
			const eligible = getMarkAsReadTargets(targets)
			if (!eligible.length) {
				toast.info('Nothing to update', { description: 'The selected books are already read' })
				return
			}

			setIsWorking(true)
			try {
				const results = await runInBatches(eligible, (target) => completeBook({ id: target.id }))
				await refresh()
				report(results, (n) => `Marked ${pluralizeBooks(n)} as read`)
			} finally {
				setIsWorking(false)
			}
		},
		[completeBook, refresh, report],
	)

	/**
	 * Mark books as unread by clearing the current read session and any reading history
	 */
	const markAsUnread = useCallback(
		async (targets: BulkBookTarget[]) => {
			const eligible = getMarkAsUnreadTargets(targets)
			if (!eligible.length) {
				toast.info('Nothing to update', { description: 'The selected books are already unread' })
				return
			}

			setIsWorking(true)
			try {
				const results = await runInBatches(eligible, async (target) => {
					if (target.isReading) {
						await clearProgress({ id: target.id })
					}
					if (target.hasHistory) {
						await clearHistory({ id: target.id })
					}
				})
				await refresh()
				report(results, (n) => `Marked ${pluralizeBooks(n)} as unread`)
			} finally {
				setIsWorking(false)
			}
		},
		[clearHistory, clearProgress, refresh, report],
	)

	return { markAsRead, markAsUnread, isWorking }
}
