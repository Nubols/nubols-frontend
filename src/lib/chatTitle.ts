/** Matches nubols-agent's display_chat_title; never invent capitalization. */
export function displayChatTitle(name: string): string {
  const legacySlug = !/[_%A-Z ]/.test(name)
  const spaced = name.replace(/_/g, ' ')
  const decoded = spaced.replace(/(?:%(?!0[0-9a-f]|1[0-9a-f]|7f)[0-9a-f]{2})+/gi, escaped => {
    try { return decodeURIComponent(escaped) }
    catch { return escaped.replace(/%([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16))) }
  })
  return legacySlug ? decoded.replace(/-/g, ' ') : decoded
}

/** Names the runtime generates before a chat has a title. */
export function isGeneratedChatName(chatName: string): boolean {
  return /^chat-\d{13}-[a-f0-9]{8}$/i.test(chatName) ||
    /^\d{4}-\d{2}-\d{2}-\d{6}$/.test(chatName)
}

/** The title a sidebar row shows for a chat. */
export function chatRowTitle(chat: { name: string; display_name?: string | null }): string {
  return displayChatTitle(isGeneratedChatName(chat.name) ? (chat.display_name ?? 'New chat') : (chat.display_name ?? chat.name))
}
