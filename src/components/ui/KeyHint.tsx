/** Tecla de un atajo junto a su control (decorativa: el atajo se anuncia con `aria-keyshortcuts`). */
export function KeyHint({ children }: { readonly children: string }) {
  return (
    <kbd className="hud-key" aria-hidden="true">
      {children}
    </kbd>
  );
}
