
export default function Menu_controller_history({ history = [] }) {
  if (!history.length) {
    return (
      <div className="rounded-2xl bg-[var(--second-background-color)] p-12 text-center text-sm ">
        No menu permission history
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-[var(--second-background-color)] overflow-hidden">
      <div className="divide-y divide-black/5">
        {history.map((row) => {
          let keys = [];
          try {
            keys = typeof row.menu_keys === 'string'
              ? JSON.parse(row.menu_keys)
              : row.menu_keys || [];
          } catch {
            keys = [];
          }

          return (
            <div key={row.id} className="px-4 py-4">
              <div className="font-medium">
                {row.account_fullname || row.account_username || `Account #${row.account_id}`}
              </div>
              <div className="text-xs  mt-1">
                Changed by {row.changed_by_fullname || row.changed_by_username || 'Unknown'}
                {' - '} {row.created_at}
              </div>
              <div className="flex flex-wrap gap-2 mt-3">
                {keys.length ? keys.map((key) => (
                  <span key={key} className="rounded-full bg-[var(--background-color)] px-3 py-1 text-xs">
                    {key}
                  </span>
                )) : <span className="text-xs ">No menus selected</span>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}