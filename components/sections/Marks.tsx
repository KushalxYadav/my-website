export function Arrow({ direction = "out" }: { direction?: "out" | "down" | "up" }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <path d="M4 12h16m-8-8 8 8-8 8" transform={`rotate(${direction === "out" ? -45 : direction === "down" ? 90 : -90} 12 12)`} />
    </svg>
  );
}

export function Star() {
  return (
    <svg aria-hidden="true" className="asterisk" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
      {Array.from({ length: 6 }, (_, i) => <path key={i} d="M12 0v24" transform={`rotate(${i*30} 12 12)`} />)}
    </svg>
  );
}
