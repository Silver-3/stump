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

type ApplyOptions = {
	/**
	 * Re-fetches the current read state of the books. When provided, the result of each pass is
	 * verified against the server and anything that didn't actually change is retried
	 */
	refetchTargets?: () => Promise<BulkBookTarget[]>
}

// Extra passes to make when books still aren't in the expected state after an update
const MAX_VERIFY_ROUNDS = 4

const plural = (count: number) => `${count} ${count === 1 ? 'book' : 'books'}`

const MAX_ATTEMPTS = 3

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// Large series (hundreds of chapters) can trip server-side limits when many requests are made
// back to back, so each item is retried a few times with a growing delay before giving up
async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
	let lastError: unknown
	for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
		try {
			return await fn()
		} catch (error) {
			lastError = error
			if (attempt < MAX_ATTEMPTS - 1) {
				await sleep(500 * 2 ** attempt)
			}
		}
	}
	throw lastError
}

async function runInBatches<T>(
	items: T[],
	fn: (item: T) => Promise<unknown>,
	batchSize = BATCH_SIZE,
) {
	const results: PromiseSettledResult<unknown>[] = []
	for (let i = 0; i < items.length; i += batchSize) {
		const chunk = items.slice(i, i + batchSize)
		results.push(...(await Promise.allSettled(chunk.map((item) => withRetry(() => fn(item))))))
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
	/**
	 * Applies an update to every eligible book, then (when the caller can re-fetch the books)
	 * confirms with the server that the update stuck. The server can report success for a
	 * request without every change being applied when many are made at once, so books which are
	 * still in the wrong state are retried one at a time, which is slower but reliable.
	 */
	const applyAndVerify = useCallback(
		async (
			targets: BulkBookTarget[],
			isEligible: (t: BulkBookTarget) => boolean,
			apply: (t: BulkBookTarget) => Promise<unknown>,
			{ refetchTargets }: ApplyOptions,
		) => {
			let pending = targets.filter(isEligible)
			const firstPass = await runInBatches(pending, apply)
			await deleteLocalProgress(
				pending.filter((_, i) => firstPass[i]?.status === 'fulfilled').map((t) => t.id),
			)

			let leftover = 0
			if (refetchTargets) {
				for (let round = 0; round <= MAX_VERIFY_ROUNDS; round++) {
					pending = (await refetchTargets()).filter(isEligible)
					leftover = pending.length
					if (!leftover || round === MAX_VERIFY_ROUNDS) break

					const retry = await runInBatches(pending, apply, 1)
					await deleteLocalProgress(
						pending.filter((_, i) => retry[i]?.status === 'fulfilled').map((t) => t.id),
					)
				}
			}

			return { firstPass, leftover }
		},
		[deleteLocalProgress],
	)

	const reportLeftover = useCallback((leftover: number) => {
		if (leftover > 0) {
			toast.error(`${plural(leftover)} could not be updated`, {
				description: 'The server did not apply the change. Try again in a moment.',
			})
		}
	}, [])

	/**
	 * Mark every untouched or in-progress book as read. Books that were already completed
	 * are skipped so that we don't pile on extra reads.
	 */
	const markAsRead = useCallback(
		async (targets: BulkBookTarget[], options: ApplyOptions = {}) => {
			const isEligible = (t: BulkBookTarget) => t.isReading || !t.hasHistory
			if (!targets.some(isEligible)) {
				toast.info('Nothing to update', { description: 'The selected books are already read' })
				return
			}

			setIsWorking(true)
			try {
				const { firstPass, leftover } = await applyAndVerify(
					targets,
					isEligible,
					(t) => completeBook({ id: t.id }),
					options,
				)
				await refresh()
				report(firstPass, (n) => `Marked ${plural(n)} as read`)
				reportLeftover(leftover)
			} finally {
				setIsWorking(false)
			}
		},
		[applyAndVerify, completeBook, refresh, report, reportLeftover],
	)

	/**
	 * Mark books as unread by clearing the current read session and any reading history
	 */
	const markAsUnread = useCallback(
		async (targets: BulkBookTarget[], options: ApplyOptions = {}) => {
			const isEligible = (t: BulkBookTarget) => t.isReading || t.hasHistory
			if (!targets.some(isEligible)) {
				toast.info('Nothing to update', { description: 'The selected books are already unread' })
				return
			}

			setIsWorking(true)
			try {
				const { firstPass, leftover } = await applyAndVerify(
					targets,
					isEligible,
					async (t) => {
						if (t.isReading) {
							await clearProgress({ id: t.id })
						}
						if (t.hasHistory) {
							await clearHistory({ id: t.id })
						}
					},
					options,
				)
				await refresh()
				report(firstPass, (n) => `Marked ${plural(n)} as unread`)
				reportLeftover(leftover)
			} finally {
				setIsWorking(false)
			}
		},
		[applyAndVerify, clearHistory, clearProgress, refresh, report, reportLeftover],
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
