/**
 * The ids between two indices (inclusive, in either order) of an ordered id list
 */
export function getRangeIds(ids: string[], fromIndex: number, toIndex: number): string[] {
	if (fromIndex < 0 || toIndex < 0) return []
	const start = Math.min(fromIndex, toIndex)
	const end = Math.max(fromIndex, toIndex)
	return ids.slice(start, end + 1)
}
