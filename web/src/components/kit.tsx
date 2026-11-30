/**
 * The application's building blocks, composed from shadcn/ui primitives.
 *
 * Pages import from here rather than from `components/ui/*` directly, so the
 * product vocabulary (a "panel", a "notice", a danger button) stays in one
 * place and the generated shadcn sources can be refreshed without touching
 * every view.
 */
import {
  forwardRef,
  useEffect,
  useId,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { AlertTriangle, Check, ChevronDown, CircleCheck, Copy, Info, Loader2 } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge as UiBadge } from "@/components/ui/badge";
import { Button as UiButton } from "@/components/ui/button";
import { Card, CardDescription, CardTitle } from "@/components/ui/card";
import {
  Dialog as UiDialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input as UiInput } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea as UiTextarea } from "@/components/ui/textarea";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Kept for existing call sites; `cn` also resolves conflicting utilities. */
export const cx = cn;

/* --- surfaces ------------------------------------------------------------ */

export function Panel({
  children,
  className,
  ...rest
}: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <Card className={cn("gap-0 overflow-hidden py-0 shadow-xs", className)} {...rest}>
      {children}
    </Card>
  );
}

export function PanelHeader({
  title,
  description,
  action,
}: {
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
}) {
  // Flex rather than shadcn's header grid: the action centres on the title
  // whether or not there is a description under it.
  return (
    <div
      data-slot="card-header"
      className={cn(
        "flex justify-between gap-4 border-b border-line-soft px-5 py-4",
        description ? "items-start" : "items-center",
      )}
    >
      <div className="min-w-0">
        <CardTitle className="text-[15px] leading-snug tracking-[-0.01em]">{title}</CardTitle>
        {description ? (
          <CardDescription className="mt-1 text-[13px] leading-relaxed">{description}</CardDescription>
        ) : null}
      </div>
      {action ? <div className="-my-1 flex shrink-0 items-center gap-2">{action}</div> : null}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  action,
  eyebrow,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  eyebrow?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow ? <div className="mb-2">{eyebrow}</div> : null}
        <h1 className="text-2xl font-semibold tracking-[-0.02em] text-foreground">{title}</h1>
        {description ? (
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action ? <div className="flex flex-wrap items-center gap-2">{action}</div> : null}
    </header>
  );
}

/* --- buttons ------------------------------------------------------------- */

type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: "sm" | "md" | "icon";
  loading?: boolean;
  icon?: ReactNode;
}

const VARIANT_MAP = {
  // The accent is the one loud thing on a page, so it marks the single action
  // a view exists for and nothing else.
  primary: "default",
  secondary: "outline",
  ghost: "ghost",
  danger: "outline",
} as const;

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", loading, icon, children, className, disabled, type, ...rest },
  ref,
) {
  return (
    <UiButton
      ref={ref}
      type={type ?? "button"}
      variant={VARIANT_MAP[variant]}
      size={size === "sm" ? "sm" : size === "icon" ? "icon-sm" : "default"}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        variant === "primary" && "font-semibold",
        variant === "danger" &&
          "border-destructive/45 text-destructive hover:border-destructive/70 hover:bg-destructive/10 hover:text-destructive dark:border-destructive/45 dark:hover:bg-destructive/10",
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="animate-spin" aria-hidden /> : icon}
      {children}
    </UiButton>
  );
});

/* --- form fields --------------------------------------------------------- */

export function Field({
  label,
  hint,
  error,
  children,
  htmlFor,
}: {
  label: ReactNode;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="grid gap-2">
      <Label htmlFor={htmlFor} className="text-[13px]">
        {label}
      </Label>
      {children}
      {error ? (
        <p className="text-[12.5px] text-destructive" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[12.5px] leading-relaxed text-fg3">{hint}</p>
      ) : null}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input(
  { className, ...rest },
  ref,
) {
  return <UiInput ref={ref} className={cn("h-10", className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...rest }, ref) {
    return <UiTextarea ref={ref} className={cn("min-h-24", className)} {...rest} />;
  },
);

/**
 * A native select styled like the shadcn inputs.
 *
 * Native on purpose: it keeps the platform picker on phones and the plain
 * `value`/`onChange` contract the forms already use.
 */
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...rest },
  ref,
) {
  return (
    <div className="relative">
      <select
        ref={ref}
        className={cn(
          "h-10 w-full min-w-0 appearance-none rounded-md border border-input bg-input/30 pr-9 pl-3 text-sm shadow-xs outline-none",
          "transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
          "disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
        {...rest}
      >
        {children}
      </select>
      <ChevronDown
        className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden
      />
    </div>
  );
});

export function Toggle({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange(next: boolean): void;
  label: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} className="mt-0.5" />
      <label htmlFor={id} className="cursor-pointer select-none">
        <span className="block text-[13px] font-medium text-foreground">{label}</span>
        {hint ? <span className="mt-0.5 block text-[12.5px] leading-relaxed text-fg3">{hint}</span> : null}
      </label>
    </div>
  );
}

/* --- feedback ------------------------------------------------------------ */

type NoticeTone = "info" | "warn" | "danger" | "ok";

const NOTICE_TONES: Record<NoticeTone, { wrap: string; icon: ReactNode }> = {
  info: { wrap: "border-border bg-raised/50", icon: <Info className="text-fg3" /> },
  ok: { wrap: "border-ok/30 bg-ok/8", icon: <CircleCheck className="text-ok" /> },
  warn: { wrap: "border-warn/35 bg-warn/8", icon: <AlertTriangle className="text-warn" /> },
  danger: {
    wrap: "border-destructive/40 bg-destructive/8",
    icon: <AlertTriangle className="text-destructive" />,
  },
};

export function Notice({
  tone = "info",
  title,
  children,
  className,
}: {
  tone?: NoticeTone;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  const style = NOTICE_TONES[tone];
  return (
    <Alert
      // Only a failure interrupts a screen reader; the rest is read in order.
      role={tone === "danger" ? "alert" : "status"}
      className={cn("text-[13px] leading-relaxed", style.wrap, className)}
    >
      {style.icon}
      {title ? <AlertTitle className="line-clamp-none text-foreground">{title}</AlertTitle> : null}
      {children ? <AlertDescription className="text-[13px] text-fg2">{children}</AlertDescription> : null}
    </Alert>
  );
}

type BadgeTone = "neutral" | "accent" | "warn" | "danger" | "ok";

const BADGE_TONES: Record<BadgeTone, string> = {
  neutral: "border-border bg-raised text-fg2",
  accent: "border-teal/40 bg-teal/10 text-teal",
  warn: "border-warn/40 bg-warn/10 text-warn",
  danger: "border-destructive/40 bg-destructive/10 text-destructive",
  ok: "border-ok/40 bg-ok/10 text-ok",
};

export function Badge({
  tone = "neutral",
  children,
  className,
}: {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <UiBadge variant="outline" className={cn("rounded-md text-[11.5px]", BADGE_TONES[tone], className)}>
      {children}
    </UiBadge>
  );
}

export function Spinner({ className }: { className?: string }) {
  const { t } = useI18n();
  return (
    <span role="status" aria-label={t("common.loading")} className={cn("inline-flex", className)}>
      <Loader2 className="size-4 animate-spin text-fg3" aria-hidden />
    </span>
  );
}

/** Placeholder rows shaped like the list they stand in for. */
export function LoadingBlock({ rows = 3 }: { rows?: number }) {
  const { t } = useI18n();
  return (
    <div className="space-y-3 px-5 py-5" role="status" aria-label={t("common.loading")}>
      {Array.from({ length: rows }, (_, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders without identity
        <div key={index} className="flex items-center gap-3">
          <Skeleton className="size-9 shrink-0 rounded-lg" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-2/5" />
            <Skeleton className="h-3 w-1/4" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  children,
  action,
}: {
  icon?: ReactNode;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
      {icon ? (
        <div className="grid size-12 place-items-center rounded-xl border border-border bg-raised text-fg3 [&_svg]:size-5">
          {icon}
        </div>
      ) : null}
      <p className="text-sm font-medium text-foreground">{title}</p>
      {children ? <div className="max-w-sm text-[13px] leading-relaxed text-fg3">{children}</div> : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}

/* --- copyable values ----------------------------------------------------- */

export function useCopy(): { copied: boolean; copy(value: string): Promise<void> } {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(timer);
  }, [copied]);
  return {
    copied,
    copy: async (value: string) => {
      try {
        await navigator.clipboard.writeText(value);
        setCopied(true);
      } catch {
        // Clipboard access can be refused. The value is on screen and
        // selectable, so there is still a way to get it.
      }
    },
  };
}

export function CopyField({ value, label }: { value: string; label?: ReactNode }) {
  const { t } = useI18n();
  const { copied, copy } = useCopy();

  return (
    <div className="space-y-1.5">
      {label ? <p className="label-caps">{label}</p> : null}
      <div className="flex items-stretch gap-2">
        <code className="min-w-0 flex-1 overflow-x-auto rounded-md border border-border bg-ink px-3 py-2.5 font-mono text-[12.5px] whitespace-nowrap text-fg2">
          {value}
        </code>
        <Button
          onClick={() => void copy(value)}
          icon={copied ? <Check className="text-ok" /> : <Copy />}
          aria-label={t("common.copy")}
        >
          {copied ? t("common.copied") : t("common.copy")}
        </Button>
      </div>
    </div>
  );
}

/* --- dialog -------------------------------------------------------------- */

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  tone = "neutral",
  dismissible = true,
  wide,
}: {
  open: boolean;
  onClose(): void;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  tone?: "neutral" | "danger";
  /**
   * False hides the close button and ignores Escape and outside clicks, for
   * a dialog that must only close through its own footer (recovery codes).
   */
  dismissible?: boolean;
  wide?: boolean;
}) {
  return (
    <UiDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && dismissible) onClose();
      }}
    >
      <DialogContent
        showCloseButton={dismissible}
        onEscapeKeyDown={(event) => {
          if (!dismissible) event.preventDefault();
        }}
        onPointerDownOutside={(event) => {
          if (!dismissible) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (!dismissible) event.preventDefault();
        }}
        onOpenAutoFocus={(event) => {
          // A field first: focusing the first button meant the first Enter
          // cancelled the dialog instead of submitting it.
          const field = (event.currentTarget as HTMLElement | null)?.querySelector<HTMLElement>(
            "input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled])",
          );
          if (field) {
            event.preventDefault();
            field.focus();
          }
        }}
        className={cn(
          "flex max-h-[calc(100dvh-2rem)] flex-col gap-0 bg-card p-0",
          wide ? "sm:max-w-2xl" : "sm:max-w-lg",
        )}
      >
        <DialogHeader className="border-b border-line-soft px-5 py-4 pr-12 text-left">
          <DialogTitle
            className={cn("text-[15px]", tone === "danger" ? "text-destructive" : "text-foreground")}
          >
            {title}
          </DialogTitle>
          {description ? (
            <DialogDescription className="text-[13px] leading-relaxed">{description}</DialogDescription>
          ) : (
            <DialogDescription className="sr-only">{title}</DialogDescription>
          )}
        </DialogHeader>
        {children ? <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div> : null}
        {footer ? (
          <DialogFooter className="border-t border-line-soft px-5 py-3.5">{footer}</DialogFooter>
        ) : null}
      </DialogContent>
    </UiDialog>
  );
}

/* --- data display -------------------------------------------------------- */

export function DataList({ rows }: { rows: Array<{ label: ReactNode; value: ReactNode }> }) {
  return (
    <dl className="divide-y divide-line-soft">
      {rows.map((row, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: rows are a fixed list with ReactNode labels and no stable id
        <div key={index} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-5 py-3">
          <dt className="text-[13px] text-fg2">{row.label}</dt>
          <dd className="text-[13px] font-medium text-foreground">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Stat({
  label,
  value,
  hint,
  icon,
  loading,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon?: ReactNode;
  loading?: boolean;
}) {
  return (
    <Card className="gap-0 px-5 py-4 shadow-xs">
      <div className="flex items-center justify-between gap-3">
        <p className="label-caps">{label}</p>
        {icon ? <span className="text-fg3 [&_svg]:size-4">{icon}</span> : null}
      </div>
      {loading ? (
        <Skeleton className="mt-3 h-7 w-16" />
      ) : (
        <p className="mt-2 font-mono text-2xl tracking-[-0.02em] text-foreground tabular-nums">{value}</p>
      )}
      {hint ? <p className="mt-1 text-[12.5px] text-fg3">{hint}</p> : null}
    </Card>
  );
}

/**
 * A horizontally scrollable table.
 *
 * Wide tables scroll inside their own container so the page body never scrolls
 * sideways on a narrow screen.
 */
export function TableWrap({ children }: { children: ReactNode }) {
  return <div className="relative w-full overflow-x-auto">{children}</div>;
}

export function Th({ children, className }: { children?: ReactNode; className?: string }) {
  return (
    <th
      scope="col"
      className={cn(
        "h-10 whitespace-nowrap px-5 text-left align-middle text-[11px] font-semibold uppercase tracking-[0.09em] text-fg3",
        className,
      )}
    >
      {children}
    </th>
  );
}

export function Td({ children, className }: { children?: ReactNode; className?: string }) {
  return <td className={cn("px-5 py-3 align-middle text-[13px] text-fg2", className)}>{children}</td>;
}
