import type { ReactNode } from "react";
import { Heading } from "@/components/ui/atoms/heading";

/** Props for {@link PageHeader}. */
export interface PageHeaderProps {
  /** Page title, rendered as the page's only h1. */
  title: ReactNode;
  /** Optional controls on the right (they wrap below the title on narrow screens). */
  actions?: ReactNode;
  /** Keeps the h1 for screen readers but hides it visually, for pages whose design shows no title. */
  titleHidden?: boolean;
  /** Optional id for the h1, for aria-labelledby. */
  titleId?: string;
}

/**
 * Page header: the h1 plus an optional actions slot.
 *
 * @example
 * <PageHeader title={translate("reports.title")} actions={<Button>{translate("export.csv")}</Button>} />
 *
 * @param props - Page header props.
 * @returns The header.
 */
export function PageHeader({ title, actions, titleHidden = false, titleId }: PageHeaderProps) {
  return (
    <header className="page-header" data-title-hidden={titleHidden ? "" : undefined}>
      <Heading level={1} size="title" id={titleId} className={titleHidden ? "visually-hidden" : undefined}>
        {title}
      </Heading>
      {actions ? <div className="page-header__actions">{actions}</div> : null}
    </header>
  );
}

/** Props for {@link Page}. */
export interface PageProps {
  /** Page content, usually a PageHeader followed by cards. */
  children: ReactNode;
  /** Extra class names. */
  className?: string;
}

/**
 * Page content container (`.page`): consistent padding, gap and max width inside the shell's
 * <main>. Pages render this as their root and never render their own <main>.
 *
 * @example
 * <Page>
 *   <PageHeader title={translate("settings.title")} />
 *   <SettingsPanel />
 * </Page>
 *
 * @param props - Page props.
 * @returns The container.
 */
export function Page({ children, className }: PageProps) {
  return <div className={className ? `page ${className}` : "page"}>{children}</div>;
}
