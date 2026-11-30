/**
 * The bits of a book's read state needed to decide which bulk actions apply to it
 */
export type BulkBookTarget = {
	id: string
	/** There is an active read session (in progress) */
	isReading: boolean
	/** The book has been completed at least once */
	hasHistory: boolean
}

/**
 * How many requests to have in flight at once, so selecting a huge number of
 * books doesn't hammer the server
 */
export const BULK_BATCH_SIZE = 5

/**
 * Books to mark as read: in progress, or never read. Books that were already
 * completed are skipped so that reads don't pile up.
 */
export const getMarkAsReadTargets = (targets: BulkBookTarget[]) =>
	targets.filter((target) => target.isReading || !target.hasHistory)

/**
 * Books to mark as unread: in progress, or with any read history
 */
export const getMarkAsUnreadTargets = (targets: BulkBookTarget[]) =>
	targets.filter((target) => target.isReading || target.hasHistory)

/**
 * Run `fn` over the items in sequential batches, with the items of each batch running
 * concurrently. Failures never short-circuit: every result is returned, in input order.
 */
export async function runInBatches<T>(
	items: T[],
	fn: (item: T) => Promise<unknown>,
	batchSize = BULK_BATCH_SIZE,
) {
	const results: PromiseSettledResult<unknown>[] = []
	for (let i = 0; i < items.length; i += batchSize) {
		const chunk = items.slice(i, i + batchSize)
		results.push(...(await Promise.allSettled(chunk.map(fn))))
	}
	return results
}

export const summarizeResults = (results: PromiseSettledResult<unknown>[]) => {
	const failed = results.filter((result) => result.status === 'rejected').length
	return { failed, succeeded: results.length - failed }
}

export const pluralizeBooks = (count: number) => `${count} ${count === 1 ? 'book' : 'books'}`
