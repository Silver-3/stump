import * as Sentry from '@sentry/react-native'
import { useGraphQLMutation } from '@stump/client'
import { useQueryClient } from '@tanstack/react-query'
import { and, eq, inArray } from 'drizzle-orm'
import { useCallback, useState } from 'react'
import { toast } from 'sonner-native'

import {
	completedMutation,
	deleteHistoryMutation,
	deleteMutation as clearProgressMutation,
} from '~/components/book/overview/BookMenu'
import { db, readProgress } from '~/db'
import { useActiveServer } from '~/providers/ActiveServerProvider'

import { useDownload } from './db/downloads'
import { useDownloadSeries } from './db/downloadSeries'

/**
 * The bits of a book's read state needed to decide which bulk actions apply to it.
 */
export type BulkBookTarget = {
	id: string
	/** There is an active read session (in progress) */
	isReading: boolean
	/** The book has been completed at least once */
	hasHistory: boolean
}

type Params = {
	seriesId: string
}

// How many requests to have in flight at once, so selecting a huge number of
// chapters doesn't hammer the server
const BATCH_SIZE = 5

const plural = (count: number) => `${count} ${count === 1 ? 'book' : 'books'}`

async function runInBatches<T>(items: T[], fn: (item: T) => Promise<unknown>) {
	const results: PromiseSettledResult<unknown>[] = []
	for (let i = 0; i < items.length; i += BATCH_SIZE) {
		const chunk = items.slice(i, i + BATCH_SIZE)
		results.push(...(await Promise.allSettled(chunk.map(fn))))
	}
	return results
}

/**
 * Actions which can be applied to many books at once (e.g. from a multi-select list)
 */
export function useBulkBookActions({ seriesId }: Params) {
	const client = useQueryClient()
	const {
		activeServer: { id: serverID },
	} = useActiveServer()
	const { downloadSeries } = useDownloadSeries()
	const { deleteManyBooks } = useDownload({ serverId: serverID })

	const [isWorking, setIsWorking] = useState(false)

	const { mutateAsync: completeBook } = useGraphQLMutation(completedMutation)
	const { mutateAsync: clearProgress } = useGraphQLMutation(clearProgressMutation)
	const { mutateAsync: clearHistory } = useGraphQLMutation(deleteHistoryMutation)

	const refresh = useCallback(async () => {
		// Mirrors the invalidation done by the single-book menu
		await Promise.all([
			client.refetchQueries({ queryKey: ['bookById'], exact: false }),
			client.invalidateQueries({ queryKey: ['continueReading'], exact: false }),
			client.invalidateQueries({ queryKey: ['readBook'], exact: false }),
			client.refetchQueries({ queryKey: ['onDeck'], exact: false }),
			client.refetchQueries({ queryKey: ['recentlyAddedBooks'], exact: false }),
			client.refetchQueries({ queryKey: ['recentlyAddedSeries'], exact: false }),
			client.invalidateQueries({ queryKey: ['seriesById', seriesId], exact: false }),
			client.invalidateQueries({ queryKey: ['seriesBooks', seriesId], exact: false }),
			client.invalidateQueries({ queryKey: ['booksStats', serverID], exact: false }),
			client.invalidateQueries({ queryKey: ['books', serverID], exact: false }),
		])
	}, [client, seriesId, serverID])

	const deleteLocalProgress = useCallback(
		async (bookIds: string[]) => {
			if (!bookIds.length) return
			try {
				await db
					.delete(readProgress)
					.where(and(inArray(readProgress.bookId, bookIds), eq(readProgress.serverId, serverID)))
			} catch (error) {
				console.error('Failed to delete local progress', { bookIds, serverId: serverID, error })
				Sentry.captureException(error, { extra: { bookIds, serverId: serverID } })
			}
		},
		[serverID],
	)

	const report = useCallback(
		(results: PromiseSettledResult<unknown>[], successMessage: (n: number) => string) => {
			const failed = results.filter((r) => r.status === 'rejected')
			const succeeded = results.length - failed.length
			if (succeeded > 0) {
				toast.success(successMessage(succeeded))
			}
			if (failed.length > 0) {
				failed.forEach((r) => Sentry.captureException((r as PromiseRejectedResult).reason))
				toast.error(`Failed to update ${plural(failed.length)}`)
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
			const eligible = targets.filter((t) => t.isReading || !t.hasHistory)
			if (!eligible.length) {
				toast.info('Nothing to update', { description: 'The selected books are already read' })
				return
			}

			setIsWorking(true)
			try {
				const results = await runInBatches(eligible, (t) => completeBook({ id: t.id }))
				await deleteLocalProgress(
					eligible.filter((_, i) => results[i]?.status === 'fulfilled').map((t) => t.id),
				)
				await refresh()
				report(results, (n) => `Marked ${plural(n)} as read`)
			} finally {
				setIsWorking(false)
			}
		},
		[completeBook, deleteLocalProgress, refresh, report],
	)

	/**
	 * Mark books as unread by clearing the current read session and any reading history
	 */
	const markAsUnread = useCallback(
		async (targets: BulkBookTarget[]) => {
			const eligible = targets.filter((t) => t.isReading || t.hasHistory)
			if (!eligible.length) {
				toast.info('Nothing to update', { description: 'The selected books are already unread' })
				return
			}

			setIsWorking(true)
			try {
				const results = await runInBatches(eligible, async (t) => {
					if (t.isReading) {
						await clearProgress({ id: t.id })
					}
					if (t.hasHistory) {
						await clearHistory({ id: t.id })
					}
				})
				await deleteLocalProgress(
					eligible.filter((_, i) => results[i]?.status === 'fulfilled').map((t) => t.id),
				)
				await refresh()
				report(results, (n) => `Marked ${plural(n)} as unread`)
			} finally {
				setIsWorking(false)
			}
		},
		[clearHistory, clearProgress, deleteLocalProgress, refresh, report],
	)

	/**
	 * Add the given books to the download queue. Already downloaded or queued books are skipped.
	 */
	const downloadBooks = useCallback(
		async (bookIds: string[]) => {
			setIsWorking(true)
			try {
				const count = await downloadSeries(seriesId, bookIds)
				toast.success(`Added ${plural(count)} to the download queue`)
			} catch (error) {
				Sentry.captureException(error)
				toast.error('Failed to start downloads')
			} finally {
				setIsWorking(false)
			}
		},
		[downloadSeries, seriesId],
	)

	/**
	 * Remove the downloaded files for the given books from this device. Books which aren't
	 * downloaded should be filtered out by the caller.
	 */
	const removeDownloads = useCallback(
		async (bookIds: string[]) => {
			if (!bookIds.length) {
				toast.info('Nothing to remove', {
					description: 'None of the selected books are downloaded',
				})
				return
			}

			setIsWorking(true)
			try {
				await deleteManyBooks(bookIds, serverID)
				toast.success(`Removed ${plural(bookIds.length)} from this device`)
			} catch (error) {
				Sentry.captureException(error)
				toast.error('Failed to remove downloads')
			} finally {
				setIsWorking(false)
			}
		},
		[deleteManyBooks, serverID],
	)

	return { markAsRead, markAsUnread, downloadBooks, removeDownloads, isWorking }
}
