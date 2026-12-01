import { useMemo } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useWorld } from '../store'
import { useMaking, allDays } from '../making/store'
import { skillsOf, friendshipsOf, memoriesOf, allWishes, grownPersonality } from '../minds/story'

const openDay = (dayId) => useWorld.getState().select({ type: 'log', id: dayId })

/** How someone has grown: skills, friends, what they're proud of, wishes and Claude's notes. */
export function Growing({ id }) {
  const days = useMaking(useShallow(allDays))
  const growth = useMaking((s) => s.growth)
  const { skills, friends, proud, wishes, grown } = useMemo(
    () => ({
      skills: skillsOf(id, days).slice(0, 3),
      friends: friendshipsOf(id, days),
      proud: memoriesOf(id, days)[0],
      wishes: allWishes(days).filter((w) => w.who === id).reverse().slice(0, 3),
      grown: grownPersonality(id, growth),
    }),
    [id, days, growth],
  )

  return (
    <div className="growing">
      <h4>Growing</h4>

      {grown.notes.length > 0 && (
        <p className="lately">
          <span className="muted small">Lately · </span>
          {grown.notes.at(-1).note}
          {grown.quirks.length > 0 && <span className="muted"> New habit: {grown.quirks.at(-1)}</span>}
        </p>
      )}

      {skills.length > 0 && (
        <ul className="skills">
          {skills.map((s) => (
            <li key={s.craft}>
              <span>
                <strong>{s.title}</strong> <span className="muted small">· {s.skill}</span>
              </span>
              <div className="progress thin" title={s.next ? `${s.turns} of ${s.next} turns to the next level` : 'Top level!'}>
                <div style={{ width: `${s.next ? Math.round(((s.turns - s.from) / (s.next - s.from)) * 100) : 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="small">
        {friends.map((f, i) => (
          <span key={f.with}>
            {i > 0 && ' · '}
            {f.name}: <strong>{f.label}</strong>
          </span>
        ))}
      </p>

      {proud && (
        <p className="small">
          Proudest of{' '}
          <button className="link" onClick={() => openDay(proud.dayId)}>
            {proud.title}
          </button>
        </p>
      )}

      {wishes.length > 0 && (
        <ul className="wishes">
          {wishes.map((w) => (
            <li key={w.id} className={w.grantedBy ? 'granted' : ''}>
              {w.grantedBy ? '🌟' : '💭'} “{w.text}”
              <span className="muted small">
                {' '}
                {w.grantedBy ? (
                  <>
                    · granted:{' '}
                    <button className="link" onClick={() => openDay(w.grantedBy.id)}>
                      {w.grantedBy.title}
                    </button>
                  </>
                ) : (
                  '· still wishing'
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
