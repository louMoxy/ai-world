import { AGENTS } from '../agents/agents'
import { SHIPS } from '../ships/ships'
import { mulberry32 } from '../world/noise'

/**
 * The cast's story: how they grow from day to day. Everything here is worked out from
 * the saved days (and the daily AI's growth notes), with fixed random seeds, so the
 * server, the publish script and the online site always agree.
 *
 *   wishes       when a day is finished, someone may wish for something (from their
 *                wish list in agents.js / ships.js, or ones Claude has given them).
 *                Claude reads the open wishes each morning and can grant one.
 *   skills       turns at each craft add up to titles: Apprentice weaver, Master weaver…
 *   friendships  every finished day two of them worked on brings them closer
 *   memories     the creations they're proudest of
 *   growth       Claude's weekly notes: new quirks, likes, thoughts and wishes
 */

const CAST = [...AGENTS, ...SHIPS]
const personOf = (id) => CAST.find((p) => p.id === id)
const nameOf = (id) => personOf(id)?.name ?? id
const finished = (days) => days.filter((d) => d.status === 'finished')

/** A repeatable random number source from some text (a day id). */
const seeded = (text) => {
  let h = 2166136261
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return mulberry32(h >>> 0)
}

// ---------- Growth notes from Claude ----------

/** What Claude has added to someone over time: quirks, likes, thoughts, wishes, notes. */
export function grownPersonality(id, growth = []) {
  const out = { quirks: [], likes: [], dislikes: [], thoughts: {}, wishes: [], notes: [] }
  for (const entry of growth) {
    const g = entry.cast?.[id]
    if (!g) continue
    out.notes.push({ date: entry.date, note: g.note })
    if (g.quirk) out.quirks.push(g.quirk)
    out.likes.push(...(g.likes ?? []))
    out.dislikes.push(...(g.dislikes ?? []))
    out.wishes.push(...(g.wishes ?? []))
    for (const [situation, list] of Object.entries(g.thoughts ?? {})) (out.thoughts[situation] ??= []).push(...list)
  }
  return out
}

// ---------- Wishes ----------

export const wishKey = (w) => `${w.who}:${w.id}`

/** Every wish ever made, oldest first, with whether (and when) it was granted. */
export function allWishes(days) {
  const granted = new Map(days.filter((d) => d.grants).map((d) => [wishKey(d.grants), d]))
  return days.flatMap((d) =>
    (d.wishes ?? []).map((w) => ({ ...w, madeOn: d.id, grantedBy: granted.get(wishKey(w)) ?? null })),
  )
}

export const openWishes = (days) => allWishes(days).filter((w) => !w.grantedBy)

/**
 * When a day is finished, someone who worked on it may make a wish (about 6 days in 10).
 * Each wish is only ever made once.
 */
export function formWishes(day, history, growth = []) {
  const rng = seeded(`${day.id}:wish`)
  if (rng() > 0.6) return []
  const made = new Set(allWishes([...history, day]).map(wishKey))
  const workers = Object.keys(day.credits ?? {})
    .filter((id) => personOf(id))
    .sort(() => rng() - 0.5)
  for (const who of workers) {
    const bank = [...(personOf(who).wishes ?? []), ...grownPersonality(who, growth).wishes].filter((w) => !made.has(`${who}:${w.id}`))
    if (!bank.length) continue
    const w = bank[Math.floor(rng() * bank.length)]
    return [{ who, id: w.id, text: w.text.replace('{project}', day.title), suggest: w.suggest }]
  }
  return []
}

/** Days finished before wishes existed get theirs worked out once (same seed, so always the same). */
export function backfillWishes(state) {
  const needs = (d) => d.status === 'finished' && d.wishes === undefined
  const all = [...state.history, ...(state.day ? [state.day] : [])]
  if (!all.some(needs)) return state
  for (let i = 0; i < all.length; i++) if (needs(all[i])) all[i] = { ...all[i], wishes: formWishes(all[i], all.slice(0, i), state.growth) }
  return { ...state, history: all.slice(0, state.history.length), day: state.day ? all.at(-1) : null }
}

/** The wish a plan grants ("pip:kettle"), if it's a real open wish. */
export function findOpenWish(days, key) {
  return openWishes(days).find((w) => wishKey(w) === key) ?? null
}

// ---------- Skills ----------

const CRAFTS = {
  easel: { skill: 'drawing', noun: 'sketcher', master: 'designer' },
  printer: { skill: '3D printing', noun: 'printer' },
  loom: { skill: 'weaving', noun: 'weaver' },
  mannequin: { skill: 'sewing', noun: 'tailor' },
  sea: { skill: 'sailing', noun: 'sailor', master: 'sea captain' },
}
const LEVELS = [
  { at: 0, prefix: 'Beginner' },
  { at: 10, prefix: 'Apprentice' },
  { at: 30, prefix: '' },
  { at: 60, prefix: 'Skilled' },
  { at: 100, prefix: 'Master' },
]
const capital = (t) => t.charAt(0).toUpperCase() + t.slice(1)

export function titleFor(craft, turns) {
  const c = CRAFTS[craft]
  const i = LEVELS.findLastIndex((l) => turns >= l.at)
  const level = LEVELS[i]
  const noun = level.prefix === 'Master' && c.master ? c.master : c.noun
  return {
    craft,
    skill: c.skill,
    turns,
    level: i,
    title: capital(`${level.prefix} ${noun}`.trim()),
    next: LEVELS[i + 1]?.at ?? null,
    from: level.at,
  }
}

/** Turns at each craft, from every day they worked on (delivery runs count three). */
export function skillsOf(id, days) {
  const turns = {}
  const add = (craft, n) => n > 0 && (turns[craft] = (turns[craft] ?? 0) + n)
  for (const day of days) {
    const n = day.credits?.[id] ?? 0
    if (!n) continue
    const task = day.tasks.find((t) => t.who === id)
    const make = day.tasks.find((t) => t.job === 'make')
    if (task?.job === 'sketch') {
      const drawing = Math.min(n, Math.ceil(day.needed * 0.3))
      add('easel', drawing)
      if (make) add(make.at, n - drawing) // then they help the builder
    } else if (task?.job === 'make') add(task.at, n)
    else if (task?.job === 'fetch') add('sea', n * 3)
  }
  return Object.entries(turns)
    .filter(([craft]) => CRAFTS[craft])
    .map(([craft, n]) => titleFor(craft, n))
    .sort((a, b) => b.turns - a.turns)
}

// ---------- Friendships ----------

const BONDS = [
  { at: 0, label: 'Just met', key: null },
  { at: 2, label: 'Friendly', key: 'friendly' },
  { at: 5, label: 'Good friends', key: 'good' },
  { at: 9, label: 'Best friends', key: 'best' },
]

/**
 * How close they are to each of the others. Each finished day the two makers worked
 * on side by side counts 1; the ship and a maker count half (they meet at the harbour);
 * bumping into each other at the same place off duty counts a quarter.
 */
export function friendshipsOf(id, days) {
  const bonds = {}
  const add = (other, n) => other !== id && personOf(other) && (bonds[other] = (bonds[other] ?? 0) + n)
  const isShip = (who) => SHIPS.some((s) => s.id === who)
  for (const day of finished(days)) {
    if (!day.credits?.[id]) continue
    for (const other of Object.keys(day.credits)) add(other, isShip(id) || isShip(other) ? 0.5 : 1)
  }
  for (const day of days) {
    const visits = day.visits ?? []
    visits.forEach((v, i) => {
      const prev = visits[i - 1]
      if (!prev || prev.place !== v.place || v.t - prev.t > 120_000) return
      if (v.who === id) add(prev.who, 0.25)
      else if (prev.who === id) add(v.who, 0.25)
    })
  }
  return CAST.filter((p) => p.id !== id).map((p) => {
    const bond = Math.floor(bonds[p.id] ?? 0)
    const level = BONDS.findLast((b) => bond >= b.at)
    return { with: p.id, name: nameOf(p.id), bond, label: level.label, key: level.key }
  })
}

// ---------- Memories ----------

/** The finished creations they worked on, proudest (most turns) first. */
export function memoriesOf(id, days) {
  return finished(days)
    .filter((d) => d.credits?.[id])
    .map((d) => ({ dayId: d.id, title: d.title, date: d.date, turns: d.credits[id] }))
    .sort((a, b) => b.turns - a.turns || (a.date < b.date ? 1 : -1))
}
