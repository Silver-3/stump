import { ReadingDirection } from '@stump/graphql'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'

import { usePaths } from '@/paths'
import { useBookPreferences } from '@/scenes/book/reader/useBookPreferences'

import { IImageBaseReaderContext, useImageBaseReaderContext } from '../../context'
import NextChapterButton from '../NextChapterButton'

const navigate = vi.fn()

vi.mock('react-router', async () => ({
	...(await vi.importActual<typeof import('react-router')>('react-router')),
	useNavigate: () => navigate,
}))

vi.mock('@/paths', () => ({
	usePaths: vi.fn(),
}))

vi.mock('@/scenes/book/reader/useBookPreferences', () => ({
	useBookPreferences: vi.fn(),
}))

vi.mock('../../context', async () => ({
	...(await vi.importActual<typeof import('../../context')>('../../context')),
	useImageBaseReaderContext: vi.fn(),
}))

const createReaderContext = (
	overrides: Partial<IImageBaseReaderContext> = {},
	nextNodes = [{ id: 'next-book', name: 'Next Book', thumbnail: { url: '/next-book.jpg' } }],
): IImageBaseReaderContext => ({
	book: {
		id: 'current-book',
		nextInSeries: { nodes: nextNodes },
		pages: 10,
	} as IImageBaseReaderContext['book'],
	currentPage: 10,
	getPageUrl: vi.fn(),
	imageSizes: {},
	pageSets: [],
	setCurrentPage: vi.fn(),
	setPageSize: vi.fn(),
	timer: {
		getCurrentTime: vi.fn(() => 0),
		pause: vi.fn(),
		reset: vi.fn(),
		resume: vi.fn(),
	},
	toggleToolbar: vi.fn(),
	isAtEnd: true,
	...overrides,
})

const renderButton = (props: React.ComponentProps<typeof NextChapterButton> = {}) =>
	render(
		<MemoryRouter>
			<NextChapterButton {...props} />
		</MemoryRouter>,
	)

describe('NextChapterButton', () => {
	beforeEach(() => {
		navigate.mockClear()
		vi.mocked(usePaths).mockReturnValue({
			bookReader: (id: string, params?: { isIncognito?: boolean; page?: number }) =>
				`/books/${id}/read${params?.isIncognito ? '?incognito=true' : ''}${params?.page ? '#page=1' : ''}`,
		} as unknown as ReturnType<typeof usePaths>)
		vi.mocked(useBookPreferences).mockReturnValue({
			bookPreferences: { readingDirection: ReadingDirection.Ltr },
			settings: { showToolBar: false },
		} as unknown as ReturnType<typeof useBookPreferences>)
		vi.mocked(useImageBaseReaderContext).mockReturnValue(createReaderContext())
	})

	it('shows the next chapter once the end is reached and navigates with replace', async () => {
		const user = userEvent.setup()
		renderButton()

		await user.click(screen.getByRole('button', { name: 'Next chapter: Next Book' }))

		expect(navigate).toHaveBeenCalledWith('/books/next-book/read#page=1', { replace: true })
	})

	it('stays in incognito when reading incognito', async () => {
		vi.mocked(useImageBaseReaderContext).mockReturnValue(createReaderContext({ isIncognito: true }))
		const user = userEvent.setup()
		renderButton()

		await user.click(screen.getByRole('button'))

		expect(navigate).toHaveBeenCalledWith('/books/next-book/read?incognito=true#page=1', {
			replace: true,
		})
	})

	it('is not shown before the end of the book', () => {
		vi.mocked(useImageBaseReaderContext).mockReturnValue(createReaderContext({ isAtEnd: false }))
		renderButton()

		expect(screen.queryByRole('button')).not.toBeInTheDocument()
	})

	it('is not shown when there is no next book', () => {
		vi.mocked(useImageBaseReaderContext).mockReturnValue(createReaderContext({}, []))
		renderButton()

		expect(screen.queryByRole('button')).not.toBeInTheDocument()
	})

	it('is hidden while told to defer to another overlay', () => {
		renderButton({ hidden: true })

		expect(screen.queryByRole('button')).not.toBeInTheDocument()
	})
})
