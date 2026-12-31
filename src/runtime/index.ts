import '../index.css'

export { default as RuntimeWorkspace } from '#nubols/components/workspace/WorkspaceApp'
export type { RuntimeNavigationItem, RuntimeWorkspaceProps, RuntimeWorkspaceView, RuntimeSettingsSection } from '#nubols/components/workspace/WorkspaceApp'
export { connectAgentTerminal } from '#nubols/lib/agentTerminal'
export { openProviderLoginTerminal, openRuntimeShell } from '#nubols/lib/api'
export type { AgentTerminalConnection, AgentTerminalRequest } from '#nubols/lib/agentTerminal'
export { ProviderSettings } from '#nubols/components/workspace/ProviderSettings'
export type { ProviderSettingsProps } from '#nubols/components/workspace/ProviderSettings'
export { AppearanceSettings } from '#nubols/components/workspace/AppearanceSettings'
export { CONNECT_GROUP, MachinesSettings } from '#nubols/components/workspace/MachinesSettings'
export type { MachineItem } from '#nubols/components/workspace/MachinesSettings'
export type { SettingsMachine } from '#nubols/components/workspace/SettingsMachines'
export { SettingsPage, SettingsRow, SettingsSection as SettingsRows } from '#nubols/components/ui/settings-layout'
export { MachineIcon } from '#nubols/components/ui/agent-icon'
export { readMachineLook, saveMachineLook, saveOwnLook, useMachineLooks, useOwnMachine, type MachineLook } from '#nubols/lib/machineLook'
export { OwnAccessSettings } from '#nubols/components/workspace/OwnAccessSettings'
export { ConfirmPopover } from '#nubols/components/ui/confirm-popover'
export { SettingsShell } from '#nubols/components/workspace/SettingsShell'
export type { SettingsSection, SettingsShellProps } from '#nubols/components/workspace/SettingsShell'
export { NebulaMark } from '#nubols/components/ui/NebulaMark'
export { windowChromeStyle, DESKTOP_TITLEBAR_HEIGHT } from '#nubols/lib/windowChrome'
export type { WindowChrome } from '#nubols/lib/windowChrome'
export { NebulaBackground } from '#nubols/components/shader/NebulaBackground'
export { Button, IconButton, LinkButton } from '#nubols/components/ui/button'
export { Badge, StatusBadge, StatusDot } from '#nubols/components/ui/badge'
export type { BadgeProps, StatusBadgeProps, StatusDotProps } from '#nubols/components/ui/badge'
export { Checkbox, Field, FormMessage, Input, Textarea } from '#nubols/components/ui/form'
export type { CheckboxProps, FieldProps, FormMessageProps, InputProps, TextareaProps } from '#nubols/components/ui/form'
export { EmptyState, LoadingState, Spinner } from '#nubols/components/ui/state'
export type { EmptyStateProps, LoadingStateProps, SpinnerProps } from '#nubols/components/ui/state'
export { CapabilityCountChip, MetadataChip } from '#nubols/components/ui/metadata-chip'
export type { CapabilityCountChipProps, MetadataChipProps } from '#nubols/components/ui/metadata-chip'
export { ContentContainer, PageHeader } from '#nubols/components/ui/layout'
export { PageClose } from '#nubols/components/ui/page-close'
export { PhonePage } from '#nubols/components/ui/phone-page'
export { usePhone } from '#nubols/hooks/usePhone'
export { ScrollArea } from '#nubols/components/ui/scroll-area'
export type { ScrollAreaProps } from '#nubols/components/ui/scroll-area'
export { ModelCompanyIcon, ModelSourceIcon } from '#nubols/components/ui/model-icon'
export type { ModelIconProps } from '#nubols/components/ui/model-icon'
export { Card, Surface } from '#nubols/components/ui/surface'
export { WorkspaceCard } from '#nubols/components/ui/workspace-card'
export type { WorkspaceCardProps } from '#nubols/components/ui/workspace-card'
export { Tabs, TabsContent, TabsList, TabsTrigger } from '#nubols/components/ui/tabs'
export { WorkspaceTab } from '#nubols/components/ui/workspace-tab'
export { ThemeModePicker } from '#nubols/components/ui/theme-mode-picker'
export { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '#nubols/components/ui/dialog'
export { Switch } from '#nubols/components/ui/switch'
export { SegmentedControl } from '#nubols/components/ui/segmented-control'
export type { SegmentedControlProps, SegmentedOption } from '#nubols/components/ui/segmented-control'
export { ContextSelect } from '#nubols/components/ui/context-select'
export type { ContextSelectOption } from '#nubols/components/ui/context-select'
export { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '#nubols/components/ui/tooltip'
export {
  applyTheme,
  getThemePreference,
  initializeTheme,
  resolveTheme,
  setBrowserChromeColor,
  setThemePreference,
  getPalette,
  setPalette,
  THEMES,
  useThemePreference,
} from '#nubols/theme/theme'
export {
  applyBorderPreference,
  getBorderPreference,
  initializeBorders,
  setBorderPreference,
  useBorderPreference,
} from '#nubols/theme/theme'
export type { BorderPreference, ResolvedTheme, ThemePreference } from '#nubols/theme/theme'
export { createDeferredRuntimeTransport, createHttpRuntimeTransport, createLocalRuntimeTransport } from '#nubols/runtime/transport'
export type {
  HttpRuntimeTransportOptions,
  LocalRuntimeTransportOptions,
  RuntimeReconnectOptions,
  RuntimeStreamCallbacks,
  RuntimeStreamOptions,
  RuntimeSubscription,
  RuntimeTransport,
} from '#nubols/runtime/transport'

export type {
  AgentInfo,
  CapabilityCatalog,
  ChatSession,
  McpInfo,
  ModelInfo,
  ReasoningEffort,
  ReasoningEffortChoice,
  SecurityMode,
  SessionInfo,
} from '#nubols/lib/api'

export { configureRuntimeHostServices, getRuntimeHostServices } from './hostServices'
export type { RuntimeHostServices, ClaudeSetupProps } from './hostServices'
export { AppErrorBoundary } from '../components/workspace/AppErrorBoundary'
export { RuntimeUnavailable } from '../components/workspace/RuntimeUnavailable'
export { UsageDashboard } from '../dashboard/UsageDashboard'
export { PersonalDashboard } from '../dashboard/PersonalDashboard'
export { runtimeUsageDataSource } from '../dashboard/runtimeUsage'
export type { PersonalDashboardProps } from '../dashboard/PersonalDashboard'
export type { UsageDashboardProps } from '../dashboard/UsageDashboard'
export type { UsageTotals, UsageSummary, UsageSnapshot, UsageDataSource, UsageRange, UsageComparison, UsageCompleteness, PersonalDashboardOverview } from '../dashboard/usage'
