import { useState } from 'react';
import { Link2 } from 'lucide-react';
import { actions } from '../lib/store';
import { toast } from '../lib/toast';

/** For people who are not on Own yet. Opening it only invites them; they still say yes themselves. */
export function InviteLink({ circleId }: { circleId: string }) {
  const [url, setUrl] = useState('');
  if (!url)
    return (
      <button
        type="button"
        className="chip link-make"
        onClick={() =>
          actions.inviteLink(circleId).then(
            (token) => setUrl(`${location.origin}/join/${token}`),
            () => toast('Could not make a link. Check your connection.'),
          )
        }
      >
        <Link2 size={16} aria-hidden="true" /> Get an invite link
      </button>
    );
  return (
    <>
      <div className="link-out">
        <input readOnly aria-label="Invite link" value={url} onFocus={(e) => e.target.select()} />
        <button
          type="button"
          className="chip"
          onClick={() =>
            navigator.clipboard.writeText(url).then(
              () => toast('Link copied'),
              () => toast('Could not copy. Select the link and copy it yourself.'),
            )
          }
        >
          Copy
        </button>
      </div>
      <p className="help">Anyone with this link can join. It stops working within 7 days.</p>
    </>
  );
}
