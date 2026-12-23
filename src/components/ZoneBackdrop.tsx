export function ZoneBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none"
      style={{
        background:
          'linear-gradient(180deg, #063A5C 0%, #03263F 55%, #011321 100%)',
      }}
    />
  );
}
