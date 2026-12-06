-- Published Projects and shared Quantum Notebooks are intentionally public.
-- Keep RLS enabled while allowing the public catalogue and notebook content to load.
drop policy if exists repo_items_public_read on public.repo_items;
create policy repo_items_public_read
on public.repo_items
for select
to anon, authenticated
using (true);
