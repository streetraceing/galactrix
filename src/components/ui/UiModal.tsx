import { Modal } from '@heroui/react';
import {
  useLayoutEffect,
  useState,
  useRef,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useMobileBackEntry } from '../../hooks/useMobileBackEntry';
import {
  dismissMobileKeyboard,
  resolveMobileModalViewport,
  type MobileModalViewport,
} from '../../lib/mobileViewport';
import { isMobilePlatform } from '../../lib/platform';

export function UiModal({
  isOpen,
  onOpenChange,
  title,
  description,
  headerActions,
  children,
  footer,
  size = 'md',
  onConfirm,
  isConfirmDisabled = false,
  bodyClassName,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  headerActions?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'cover' | 'full';
  onConfirm?: () => void;
  isConfirmDisabled?: boolean;
  bodyClassName?: string;
}) {
  const isMobile = isMobilePlatform();
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [mobileLayoutViewport, setMobileLayoutViewport] =
    useState<MobileModalViewport>();

  useMobileBackEntry(isOpen, () => onOpenChange(false));

  useLayoutEffect(() => {
    if (!isOpen || !isMobile) {
      setMobileLayoutViewport(undefined);
      return;
    }

    dismissMobileKeyboard();

    const syncLayoutViewport = () => {
      const viewport = resolveMobileModalViewport();
      if (!viewport) return;

      setMobileLayoutViewport((current) =>
        current?.width === viewport.width &&
        current.height === viewport.height &&
        current.top === viewport.top
          ? current
          : viewport,
      );
    };
    const visualViewport = window.visualViewport;
    let frame = 0;
    const scheduleLayoutViewportSync = () => {
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => {
        syncLayoutViewport();
        const body = bodyRef.current;
        const active = document.activeElement;
        if (!body || !(active instanceof HTMLElement) || !body.contains(active))
          return;
        const rect = active.getBoundingClientRect();
        const bounds = body.getBoundingClientRect();
        const visibleBottom =
          (window.visualViewport?.height ?? window.innerHeight) +
          (window.visualViewport?.offsetTop ?? 0);
        const bottom = Math.min(bounds.bottom, visibleBottom) - 12;
        const top = bounds.top + 12;
        if (rect.top < top) body.scrollTop -= top - rect.top;
        else if (rect.bottom > bottom)
          body.scrollTop += Math.min(
            rect.bottom - bottom,
            Math.max(0, rect.top - top),
          );
      });
    };

    syncLayoutViewport();
    scheduleLayoutViewportSync();
    window.addEventListener('resize', scheduleLayoutViewportSync);
    window.addEventListener('orientationchange', scheduleLayoutViewportSync);
    visualViewport?.addEventListener('resize', scheduleLayoutViewportSync);
    visualViewport?.addEventListener('scroll', scheduleLayoutViewportSync);
    document.addEventListener('focusin', scheduleLayoutViewportSync);
    document.addEventListener('focusout', scheduleLayoutViewportSync);
    window.screen.orientation?.addEventListener(
      'change',
      scheduleLayoutViewportSync,
    );

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener('resize', scheduleLayoutViewportSync);
      window.removeEventListener(
        'orientationchange',
        scheduleLayoutViewportSync,
      );
      visualViewport?.removeEventListener('resize', scheduleLayoutViewportSync);
      visualViewport?.removeEventListener('scroll', scheduleLayoutViewportSync);
      document.removeEventListener('focusin', scheduleLayoutViewportSync);
      document.removeEventListener('focusout', scheduleLayoutViewportSync);
      window.screen.orientation?.removeEventListener(
        'change',
        scheduleLayoutViewportSync,
      );
    };
  }, [isMobile, isOpen]);

  const mobileLayoutViewportStyle: CSSProperties | undefined =
    isMobile && mobileLayoutViewport
      ? ({
          width: mobileLayoutViewport.width,
          minWidth: mobileLayoutViewport.width,
          maxWidth: mobileLayoutViewport.width,
          height: mobileLayoutViewport.height,
          minHeight: mobileLayoutViewport.height,
          maxHeight: mobileLayoutViewport.height,
          '--ui-modal-layout-height': `${mobileLayoutViewport.height}px`,
          '--ui-modal-layout-top': `${mobileLayoutViewport.top}px`,
        } as CSSProperties)
      : undefined;

  const mobileBackdropViewportStyle: CSSProperties | undefined =
    mobileLayoutViewportStyle && mobileLayoutViewport
      ? ({
          ...mobileLayoutViewportStyle,
          top: mobileLayoutViewport.top,
          right: 'auto',
          bottom: 'auto',
          left: 0,
        } as CSSProperties)
      : undefined;

  const handleDialogKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (
      !onConfirm ||
      isConfirmDisabled ||
      event.defaultPrevented ||
      event.repeat ||
      event.key !== 'Enter' ||
      event.shiftKey ||
      event.altKey ||
      event.nativeEvent.isComposing
    ) {
      return;
    }

    const target =
      event.target instanceof HTMLElement ? event.target : undefined;
    if (!target) return;

    const isMultiline =
      target instanceof HTMLTextAreaElement || target.isContentEditable;
    if (isMultiline && !event.ctrlKey && !event.metaKey) return;

    if (
      target.closest(
        'button, a, [role="button"], [role="option"], [role="menuitem"], [role="checkbox"], [role="radio"], [role="slider"], [role="listbox"], select, summary',
      ) ||
      target.matches('[role="combobox"][aria-expanded="true"]')
    ) {
      return;
    }

    event.preventDefault();
    onConfirm();
  };

  return (
    <Modal>
      <Modal.Backdrop
        isOpen={isOpen}
        onOpenChange={onOpenChange}
        variant="blur"
        className={
          isMobile
            ? 'ui-modal-mobile-backdrop h-full min-h-0 max-h-full overflow-hidden'
            : undefined
        }
        style={mobileBackdropViewportStyle}
      >
        <Modal.Container
          size={isMobile ? 'full' : size}
          scroll="inside"
          className={
            isMobile
              ? 'h-(--ui-modal-layout-height)! min-h-(--ui-modal-layout-height)! max-h-(--ui-modal-layout-height)! w-full overflow-hidden p-0'
              : undefined
          }
        >
          <Modal.Dialog
            className={
              isMobile
                ? 'flex h-full min-h-0 max-h-full w-full max-w-none min-w-0 flex-col overflow-hidden rounded-none border-0! bg-background shadow-none! ring-0!'
                : 'ui-overlay-surface max-h-[90dvh] min-w-0 bg-background-secondary'
            }
            style={mobileLayoutViewportStyle}
          >
            <Modal.CloseTrigger />
            <div className="contents" onKeyDown={handleDialogKeyDown}>
              <Modal.Header className="ui-modal-mobile-header min-h-0 max-h-[40%] shrink-0 overflow-y-auto wrap-anywhere border-b border-separator px-3 pb-3 pt-4 pr-12 sm:px-5 sm:pb-4 sm:pt-5">
                <Modal.Heading className="min-w-0 wrap-anywhere">
                  {title}
                </Modal.Heading>
                {description ? (
                  <p className="mt-1 wrap-anywhere text-xs leading-4 text-muted sm:text-sm sm:leading-5">
                    {description}
                  </p>
                ) : null}
                {headerActions ? (
                  <div className="mt-2 flex min-w-0 flex-wrap items-center gap-1.5">
                    {headerActions}
                  </div>
                ) : null}
              </Modal.Header>
              <Modal.Body
                ref={bodyRef}
                className={`ui-modal-mobile-body scrollbar-thin min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-3 py-4 sm:px-5 sm:py-5 scrollbar-gutter-stable ${bodyClassName ?? ''}`}
              >
                {children}
              </Modal.Body>
              {footer ? (
                <Modal.Footer className="ui-modal-mobile-footer min-h-0 max-h-[40%] shrink-0 flex-row flex-wrap overflow-y-auto gap-2 [&>button]:h-auto [&>button]:whitespace-normal [&>button]:py-2 sm:flex-row border-t border-separator px-3 py-3 [&>button]:min-h-11 sm:px-5">
                  {footer}
                </Modal.Footer>
              ) : null}
            </div>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
