/**
 * Pulls a JSON object out of model text. Handles bare JSON, fenced ```json blocks,
 * and prose around the object (common with smaller local models).
 */
export function extractJson(text: string): unknown {
  const trimmed = text.trim()
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed)
  const candidates = [trimmed, fenced?.[1]?.trim()]

  const start = trimmed.indexOf('{')
  const end = trimmed.lastIndexOf('}')
  if (start !== -1 && end > start) candidates.push(trimmed.slice(start, end + 1))

  for (const c of candidates) {
    if (!c) continue
    try {
      return JSON.parse(c)
    } catch {
      // try the next candidate
    }
  }
  throw new Error('response did not contain a parseable JSON object')
}
