import { CheckCheck, Download, ListChecks, ListX, Trash2, Undo2, X } from 'lucide-react-native'
import { ActivityIndicator, Pressable, View } from 'react-native'
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { cn } from '~/lib/utils'

import { Icon, Text } from '../ui'

type Props = {
	selectedCount: number
	isAllSelected: boolean
	isWorking: boolean
	canDownload: boolean
	/** True when at least one selected book is downloaded to this device */
	canRemoveDownload: boolean
	onToggleSelectAll: () => void
	onMarkRead: () => void
	onMarkUnread: () => void
	onDownload: () => void
	onRemoveDownload: () => void
	onCancel: () => void
}

/**
 * A bottom bar shown while multi-selecting books. Holds the actions that can be run on the selection.
 */
export function BookSelectionBar({
	selectedCount,
	isAllSelected,
	isWorking,
	canDownload,
	canRemoveDownload,
	onToggleSelectAll,
	onMarkRead,
	onMarkUnread,
	onDownload,
	onRemoveDownload,
	onCancel,
}: Props) {
	const insets = useSafeAreaInsets()
	const disabled = selectedCount === 0 || isWorking

	return (
		<Animated.View
			entering={FadeInDown.duration(180)}
			exiting={FadeOutDown.duration(150)}
			className="left-0 right-0 bottom-0 border-edge absolute z-50 border-t bg-background"
			style={{ paddingBottom: Math.max(insets.bottom, 8) }}
		>
			<View className="px-4 pt-3 pb-1 flex-row items-center justify-between">
				<View className="gap-2 flex-row items-center">
					<Pressable onPress={onCancel} hitSlop={10} accessibilityLabel="Exit selection">
						<Icon as={X} size={22} />
					</Pressable>
					<Text className="text-lg font-medium">{selectedCount} selected</Text>
					{isWorking && <ActivityIndicator size="small" />}
				</View>

				<Pressable
					onPress={onToggleSelectAll}
					hitSlop={10}
					disabled={isWorking}
					className="gap-1.5 flex-row items-center"
				>
					<Icon as={isAllSelected ? ListX : ListChecks} size={18} />
					<Text className="font-medium">{isAllSelected ? 'Select none' : 'Select all'}</Text>
				</Pressable>
			</View>

			<View className="px-2 py-1 flex-row items-center justify-around">
				<BarAction icon={CheckCheck} label="Mark read" onPress={onMarkRead} disabled={disabled} />
				<BarAction icon={Undo2} label="Mark unread" onPress={onMarkUnread} disabled={disabled} />
				{canDownload && (
					<BarAction icon={Download} label="Download" onPress={onDownload} disabled={disabled} />
				)}
				<BarAction
					icon={Trash2}
					label="Remove download"
					onPress={onRemoveDownload}
					disabled={disabled || !canRemoveDownload}
				/>
			</View>
		</Animated.View>
	)
}

type BarActionProps = {
	icon: Parameters<typeof Icon>[0]['as']
	label: string
	onPress: () => void
	disabled?: boolean
}

function BarAction({ icon, label, onPress, disabled }: BarActionProps) {
	return (
		<Pressable
			onPress={onPress}
			disabled={disabled}
			className={cn('min-w-24 py-2 gap-1 items-center active:opacity-70', disabled && 'opacity-40')}
		>
			<Icon as={icon} size={22} />
			<Text size="sm">{label}</Text>
		</Pressable>
	)
}
