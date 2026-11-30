import { Alert, AlertDescription, AlertTitle, ConfirmationModal } from '@stump/components'
import { AlertTriangle } from 'lucide-react'

import { useTranslate } from '@/hooks/useTranslate'

import { pluralizeBooks } from './bulkActions'

type Props = {
	count: number
	isOpen: boolean
	onCancel: () => void
	onConfirm: () => void
}

export default function MarkUnreadConfirmation({ count, isOpen, onCancel, onConfirm }: Props) {
	const { translate } = useTranslate()

	return (
		<ConfirmationModal
			title="Mark as unread"
			description={`This clears the reading progress and read history of ${pluralizeBooks(count)}`}
			isOpen={isOpen}
			onClose={onCancel}
			onConfirm={onConfirm}
			confirmVariant="destructive"
		>
			<Alert>
				<AlertTriangle />
				<AlertTitle>{translate('shared.common.thisActionCannotBeUndone')}</AlertTitle>
				<AlertDescription>
					{translate('shared.bookActions.deleteReadHistory.disclaimer')}
				</AlertDescription>
			</Alert>
		</ConfirmationModal>
	)
}
