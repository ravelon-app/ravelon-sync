/**
 * A drop-in for `react-style-singleton` that works under this server's CSP.
 *
 * The server sends `style-src 'self'`, which blocks the `<style>` elements the
 * original package appends while a dialog or menu locks page scrolling. A
 * constructed stylesheet is CSSOM, not inline markup, so the policy allows it
 * and stays as strict as it is. Wired in as a Vite alias in `vite.config.ts`.
 */
import { useEffect } from "react";

function adopt(css: string): CSSStyleSheet | null {
  if (typeof document === "undefined" || !("adoptedStyleSheets" in document)) return null;
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    return sheet;
  } catch {
    return null;
  }
}

function release(sheet: CSSStyleSheet): void {
  document.adoptedStyleSheets = document.adoptedStyleSheets.filter((entry) => entry !== sheet);
}

/** Same contract as the original: added on first use, removed after the last. */
export function stylesheetSingleton(): { add(style: string): void; remove(): void } {
  let counter = 0;
  let sheet: CSSStyleSheet | null = null;
  return {
    add(style: string) {
      if (counter === 0) sheet = adopt(style);
      counter++;
    },
    remove() {
      counter--;
      if (!counter && sheet) {
        release(sheet);
        sheet = null;
      }
    },
  };
}

export function styleHookSingleton(): (styles: string, isDynamic?: boolean) => void {
  const sheet = stylesheetSingleton();
  return (styles: string, isDynamic?: boolean) => {
    // biome-ignore lint/correctness/useExhaustiveDependencies: mirrors the original package, which re-applies only for dynamic styles
    useEffect(() => {
      sheet.add(styles);
      return () => sheet.remove();
    }, [styles && isDynamic]);
  };
}

export function styleSingleton(): (props: { styles: string; dynamic?: boolean }) => null {
  const useStyle = styleHookSingleton();
  // biome-ignore lint/correctness/noComponentHookFactories: the package API is a factory; callers invoke it once at module scope
  return function Sheet({ styles, dynamic }) {
    useStyle(styles, dynamic);
    return null;
  };
}

/** For sonner, whose stylesheet is otherwise injected as an inline `<style>`. */
export function adoptStyles(css: string): void {
  adopt(css);
}
