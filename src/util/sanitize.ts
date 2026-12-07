/**
 * Model output is derived from attacker-controlled PR content, so treat it as untrusted
 * before it reaches a PR comment: no HTML, no links or images, no @mentions, no
 * issue/PR cross-references, no breaking out of our own markdown structure.
 */
export function sanitizeMarkdown(text: string, maxLength = 2000): string {
  let out = text
    .replace(/\r/g, '')
    // HTML tags and comments (could hide content or inject markup)
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/[<>]/g, (c) => (c === '<' ? '&lt;' : '&gt;'))
    // Markdown images and links -> plain text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    // Bare URLs: break auto-linking
    .replace(/\bhttps?:\/\//gi, (m) => m.replace('://', ':\u200B//'))
    // @mentions and team mentions -> no notification
    .replace(/(^|[^\w`])@([\w-]+)/g, '$1@\u200B$2')
    // #123 / owner/repo#123 cross-references
    .replace(/(^|\s)#(\d+)/g, '$1#\u200B$2')
    // Headings and horizontal rules would break the comment layout
    .replace(/^\s{0,3}(#{1,6}\s|-{3,}|={3,}|\*{3,})/gm, '\\$1')
    // Code fences could swallow the rest of the comment
    .replace(/```/g, '\\`\\`\\`')

  if (out.length > maxLength) out = out.slice(0, maxLength) + '…'
  return out
}

/** For text placed inside inline code spans. */
export function sanitizeInline(text: string, maxLength = 200): string {
  return text.replace(/[`\n\r]/g, ' ').slice(0, maxLength)
}
