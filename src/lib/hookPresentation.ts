import { Bot, Clock, FileSearch, Mail, MessageSquare, Send, SquareTerminal, Webhook, Zap, type LucideIcon } from 'lucide-react'

/**
 * The icon for what started a hook turn or notice: the runtime's source
 * ("cron", "telegram", "webhook:/path", "file:/path") or the notice kind
 * ("terminal", "subagent", "message" from another session).
 */
export function hookIcon({ source, event, hook }: { source?: string; event?: string; hook?: string }): LucideIcon {
  const kind = (event || source || '').split(':')[0].toLowerCase()
  if (kind === 'subagent') return Bot
  if (kind === 'terminal') return SquareTerminal
  if (kind === 'message') return MessageSquare
  if (kind === 'cron') return Clock
  if (kind === 'telegram') return Send
  if (kind === 'webhook') return Webhook
  if (kind === 'file') return FileSearch
  if (/mail/i.test(hook ?? '')) return Mail
  return Zap
}
