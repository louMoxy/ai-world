import { AGENTS } from '../agents/agents'
import { SHIPS } from '../ships/ships'
import { useWorld } from '../store'

/**
 * Thoughts: what goes through a character's (or ship's) head. Each one has thought lists
 * by situation in its personality (src/agents/agents.js, src/ships/ships.js).
 *
 * Situations:
 *   walkToWork, sketch, make, help, break, offDuty, arrive (by station id)  - characters
 *   sailOut, loading, delivering, offDuty                                   - ships
 *   sketchDone, finished, newDay                                            - everyone, on events
 *
 * Placeholders filled in from ctx: {place} {project} {maker} {theme} {cargo} {last} {n}
 *
 * The daily AI can also give each of them a few thoughts about that day's project
 * (day.thoughts). Those are mixed in while they're working on it.
 *
 * As they grow (src/minds/story.js), everyday moments sometimes bring up a friend
 * ({friend}) or something they made ({memory}), and the thoughts Claude has added to
 * their personality join their own.
 */

const people = new Map([...AGENTS, ...SHIPS].map((p) => [p.id, p]))
const lastThought = new Map() // id -> text, so nobody thinks the same thing twice in a row

const WORK_SITUATIONS = new Set(['walkToWork', 'sketch', 'make', 'help', 'sailOut', 'loading', 'delivering'])
let dayThoughts = {} // id -> today's thoughts from the daily AI

/** Today's thoughts from the daily AI, by id (or null for none). */
export function setDayThoughts(thoughts) {
  dayThoughts = thoughts ?? {}
}

const CASUAL = new Set(['walkToWork', 'break', 'offDuty', 'arrive'])
let story = {} // id -> { friends: [{ name, key }], memories: [title], thoughts: { situation: [..] } }

/** Who they're friends with, what they remember, and grown thoughts (from Minds.jsx). */
export function setStory(next) {
  story = next ?? {}
}

/** Sometimes an everyday moment brings up a friend or a memory instead. */
function storyThought(person, situation) {
  const mine = story[person.id]
  if (!CASUAL.has(situation) || !mine || Math.random() > 0.25) return null
  const friends = mine.friends?.filter((f) => f.key && person.thoughts.friend?.[f.key]) ?? []
  if (friends.length && (Math.random() < 0.5 || !mine.memories?.length)) {
    const f = pick(friends)
    return { list: person.thoughts.friend[f.key], ctx: { friend: f.name } }
  }
  if (mine.memories?.length && person.thoughts.memory) return { list: person.thoughts.memory, ctx: { memory: pick(mine.memories.slice(0, 4)) } }
  return null
}

const pick = (list) => list[Math.floor(Math.random() * list.length)]

/** "the The Spire" -> "the Spire" (some place names already start with "The"). */
export const tidyThe = (text) => text.replace(/\b(the|The) The /g, '$1 ')

function fill(text, ctx) {
  return tidyThe(
    text.replace(/\{(\w+)\}/g, (match, key) => {
      if (key === 'n') return String(12 + Math.floor(Math.random() * 60))
      return ctx[key] ?? match
    }),
  )
}

/**
 * A thought for this situation, or null. Everyday situations only produce a thought some
 * of the time (how "thinky" they are); events always do.
 */
export function thoughtFor(id, situation, ctx = {}, { always = false } = {}) {
  const person = people.get(id)
  const bank = person?.thoughts?.[situation]
  if (!bank) return null
  let list = Array.isArray(bank) ? bank : (bank[ctx.stationId] ?? bank.default)
  const grown = story[id]?.thoughts?.[situation]
  if (grown?.length && Array.isArray(bank)) list = [...list, ...grown]
  const memoryOrFriend = storyThought(person, situation)
  if (memoryOrFriend) {
    list = memoryOrFriend.list
    ctx = { ...ctx, ...memoryOrFriend.ctx }
  }
  const today = dayThoughts[id]
  if (WORK_SITUATIONS.has(situation) && today?.length && Math.random() < 0.4) list = today
  if (!list?.length) return null
  if (!always && Math.random() > (person.behaviour?.thinky ?? 0.5)) return null

  const options = list.length > 1 ? list.filter((t) => t !== lastThought.get(id)) : list
  const raw = pick(options)
  const text = fill(raw, ctx)
  if (/\{\w+\}/.test(text)) return null // a placeholder we couldn't fill: better to stay quiet
  lastThought.set(id, raw)
  return text
}

/** Think this exact thought now (a wish, for example). */
export function thinkText(id, text) {
  if (text) useWorld.getState().think(id, text)
}

/** Have a thought right now (shown in a thought bubble and kept in their recent thoughts). */
export function think(id, situation, ctx, options) {
  const text = thoughtFor(id, situation, ctx, options)
  if (text) useWorld.getState().think(id, text)
  return text
}

export const personOf = (id) => people.get(id)
