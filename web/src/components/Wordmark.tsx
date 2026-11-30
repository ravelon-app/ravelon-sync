import { cx } from "./kit";

/**
 * The server's name, next to the Ravelon mark.
 *
 * The name is whatever the operator set, so it is the changeable half; the
 * mark stays fixed and is what makes a Ravelon Sync deployment recognisable
 * regardless of what it was named.
 */
export function Wordmark({ name, compact, large }: { name: string; compact?: boolean; large?: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <LogoMark className={large ? "size-10" : "size-7"} />
      <span className="min-w-0">
        <span
          className={cx(
            "block truncate font-semibold tracking-[-0.01em] text-fg",
            large ? "text-lg" : "text-[14px]",
          )}
        >
          {name}
        </span>
        {!compact && !large ? (
          <span className="block text-[10.5px] font-medium uppercase tracking-[0.11em] text-fg3">
            Ravelon Sync
          </span>
        ) : null}
      </span>
    </span>
  );
}

/**
 * The Ravelon shield, drawn from the official brand symbol (the same geometry
 * as ravelon-website's `LogoMark` and `public/ravelon-symbol.svg`). The body
 * uses the foreground token and the accent the teal token, so it follows the
 * palette rather than hard-coding colours.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="50 44 340 340" className={cx("shrink-0", className)} aria-hidden focusable="false">
      <path
        className="fill-fg"
        fillRule="evenodd"
        d="M100 132 L160 104 L160 145 L206 118 L206 66 L220 58 L234 66 L234 118 L280 145 L280 104 L340 132 L340 302 L220 370 L100 302 Z M142 162 L220 125 L298 162 L298 282 L220 328 L142 282 Z"
      />
      <path
        className="stroke-teal"
        d="M168 183 L199 214 L168 245"
        fill="none"
        strokeWidth="24"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <rect className="fill-teal" x="222" y="225" width="56" height="20" />
      <path className="fill-teal" d="M170 274 L210 252 L210 344 L170 320 Z" />
      <path className="fill-fg" d="M232 252 L270 274 L270 320 L232 344 Z" />
    </svg>
  );
}
