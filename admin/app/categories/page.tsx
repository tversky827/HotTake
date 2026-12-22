import { requireStaff } from '@/lib/staff';
import { supabaseServer } from '@/lib/supabase';
import { Flash, one, type SearchParams } from '@/components/Flash';
import { upsertCategory } from '../actions';

type Category = {
  id: number; slug: string; name: string; sort_order: number; is_active: boolean; post_count: number;
  parent_id: number | null; parent_slug: string | null; is_arena: boolean; description: string | null; color: string | null; icon: string | null;
};

/** Categories and Arena subcategories. Changes are admin-only and audited in Postgres. */
export default async function Categories({ searchParams }: { searchParams: SearchParams }) {
  const staff = await requireStaff();
  const isAdmin = staff.role === 'admin';
  const sp = await searchParams;
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('admin_list_categories');
  const rows = (data ?? []) as Category[];
  const parents = rows.filter((c) => c.parent_id == null);
  return (
    <>
      <h1>Categories</h1>
      <p className="muted small">
        Top-level categories appear in compose and Discover. Arena categories (with color and description) appear in the
        Arena; subcategories belong to one top-level category.
      </p>
      <Flash ok={one(sp.ok)} error={one(sp.error) ?? error?.message} />
      {!isAdmin ? <p className="muted">Only admins can change categories.</p> : null}
      <table>
        <thead><tr><th>Category</th><th>Details</th><th>Takes</th><th>Status</th></tr></thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id}>
              {isAdmin ? (
                <td colSpan={4}>
                  <form action={upsertCategory} className="inline">
                    <input type="hidden" name="back" value="/categories" />
                    {c.parent_slug ? <input type="hidden" name="parent_slug" value={c.parent_slug} /> : null}
                    <span style={{ width: 18 }} className="dim">{c.parent_id ? '↳' : ''}</span>
                    {c.color ? <span className="swatch" style={{ background: c.color }} /> : null}
                    <input name="name" defaultValue={c.name} required aria-label="Name" style={{ width: 170 }} />
                    <input name="slug" defaultValue={c.slug} readOnly aria-label="Slug" style={{ width: 130 }} className="dim" />
                    <input name="sort_order" type="number" defaultValue={c.sort_order} aria-label="Sort order" style={{ width: 64 }} />
                    {c.parent_id == null ? (
                      <>
                        <select name="is_arena" defaultValue={String(c.is_arena)} aria-label="Arena"><option value="false">Not in Arena</option><option value="true">Arena</option></select>
                        <input name="color" defaultValue={c.color ?? ''} placeholder="#hex" aria-label="Color" style={{ width: 80 }} />
                        <input name="icon" defaultValue={c.icon ?? ''} placeholder="icon" aria-label="Icon name" style={{ width: 90 }} />
                        <input name="description" defaultValue={c.description ?? ''} placeholder="Arena description" aria-label="Description" style={{ width: 200 }} />
                      </>
                    ) : null}
                    <span className="small dim" style={{ width: 70 }}>{c.post_count} takes</span>
                    <select name="is_active" defaultValue={String(c.is_active)} aria-label="Active"><option value="true">Active</option><option value="false">Hidden</option></select>
                    <button>Save</button>
                  </form>
                </td>
              ) : (
                <>
                  <td>{c.parent_id ? '↳ ' : ''}{c.color ? <span className="swatch" style={{ background: c.color }} /> : null}{c.name} <span className="small dim">{c.slug}</span></td>
                  <td className="small">{c.is_arena ? 'Arena' : ''}{c.description ? ` · ${c.description}` : ''}</td>
                  <td>{c.post_count}</td>
                  <td>{c.is_active ? 'active' : 'hidden'}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      {isAdmin ? (
        <div className="card" style={{ marginTop: 20 }}>
          <h2 style={{ marginTop: 0 }}>Add a category or subcategory</h2>
          <form action={upsertCategory} className="inline">
            <input type="hidden" name="back" value="/categories" />
            <input name="name" placeholder="Name" required />
            <input name="slug" placeholder="slug" pattern="[a-z0-9-]{2,32}" required />
            <select name="parent_slug" defaultValue="" aria-label="Parent">
              <option value="">Top-level</option>
              {parents.map((p) => <option key={p.id} value={p.slug}>Subcategory of {p.name}</option>)}
            </select>
            <input name="sort_order" type="number" defaultValue={100} style={{ width: 70 }} />
            <select name="is_arena" defaultValue="false" aria-label="Arena"><option value="false">Not in Arena</option><option value="true">Arena (top-level only)</option></select>
            <input type="hidden" name="is_active" value="true" />
            <button className="primary">Add</button>
          </form>
        </div>
      ) : null}
    </>
  );
}
