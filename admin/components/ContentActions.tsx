import { actOnAuthor, revealAuthor, setContentStatus } from '@/app/actions';

type Props = {
  targetType: string;
  targetId: string;
  status: string;
  isAnonymous: boolean;
  back: string;
  isAdmin: boolean;
};

/** Remove/restore, act on the author, and (admins only) reveal an anonymous author. */
export function ContentActions({ targetType, targetId, status, isAnonymous, back, isAdmin }: Props) {
  const hidden = (
    <>
      <input type="hidden" name="target_type" value={targetType} />
      <input type="hidden" name="target_id" value={targetId} />
      <input type="hidden" name="back" value={back} />
    </>
  );
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      {status !== 'removed' ? (
        <form action={setContentStatus} className="inline">
          {hidden}
          <input type="hidden" name="status" value="removed" />
          <input name="reason" placeholder="Reason (shown to author)" required />
          <button className="danger">Remove</button>
        </form>
      ) : null}
      {status !== 'published' ? (
        <form action={setContentStatus} className="inline">
          {hidden}
          <input type="hidden" name="status" value="published" />
          <input name="reason" placeholder="Note (optional)" />
          <button>{status === 'removed' ? 'Restore' : 'Approve'}</button>
        </form>
      ) : null}
      <details>
        <summary>Act on the author{isAnonymous ? ' (identity stays hidden)' : ''}</summary>
        <form action={actOnAuthor} className="inline" style={{ marginTop: 6 }}>
          {hidden}
          <select name="status" defaultValue="suspended">
            <option value="suspended">Suspend</option>
            <option value="banned">Ban</option>
          </select>
          <select name="duration" defaultValue="7d" aria-label="Suspension length">
            <option value="1d">1 day</option>
            <option value="7d">7 days</option>
            <option value="30d">30 days</option>
          </select>
          <input name="reason" placeholder="Reason" required />
          <button className="danger">Apply</button>
        </form>
      </details>
      {isAnonymous && isAdmin ? (
        <details>
          <summary>Reveal anonymous author (admins only, logged)</summary>
          <form action={revealAuthor} className="inline" style={{ marginTop: 6 }}>
            {hidden}
            <input name="reason" placeholder="Why do you need to know? (min 10 chars)" minLength={10} required style={{ minWidth: 320 }} />
            <button className="danger">Reveal</button>
          </form>
        </details>
      ) : null}
    </div>
  );
}
