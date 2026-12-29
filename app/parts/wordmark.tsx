/** The name of the app, as large as the screen allows. */
export function Wordmark({ as: Tag = "p" }: { as?: "h1" | "p" }) {
  return (
    <Tag className="wordmark" aria-label="100 Day Challenge" translate="no">
      <span aria-hidden="true">100</span>
      <span aria-hidden="true">Day Challenge</span>
    </Tag>
  );
}
