import { createPortal } from 'react-dom';
import { useCallback, useEffect, useRef, type FormEventHandler, type ReactNode, type RefObject } from 'react';

const modalStack: symbol[] = [];
const modalElements = new Map<symbol, HTMLElement>();
let scrollLockCount = 0;
let previousBodyOverflow = '';
let rootInertCount = 0;
let previousRootInert = false;

type SurfaceRole = 'dialog' | 'alertdialog';

interface ModalLayerProps {
  backdropClassName: string;
  surfaceClassName: string;
  onClose: () => void;
  children: (requestClose: () => void) => ReactNode;
  surfaceAs?: 'section' | 'form';
  onSubmit?: FormEventHandler<HTMLFormElement>;
  role?: SurfaceRole;
  ariaLabel?: string;
  labelledBy?: string;
  initialFocusRef?: RefObject<HTMLElement | null>;
  closeOnBackdrop?: boolean;
  dirty?: boolean;
  discardMessage?: string;
}

function focusableElements(surface: HTMLElement): HTMLElement[] {
  return [...surface.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')]
    .filter((element) => !element.hidden && element.getAttribute('aria-hidden') !== 'true' && element.getClientRects().length > 0);
}

export function ModalLayer({
  backdropClassName,
  surfaceClassName,
  surfaceAs = 'section',
  onSubmit,
  role = 'dialog',
  ariaLabel,
  labelledBy,
  initialFocusRef,
  closeOnBackdrop = true,
  dirty = false,
  discardMessage,
  onClose,
  children,
}: ModalLayerProps) {
  const token = useRef(Symbol('modal-layer'));
  const layerRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  const dirtyRef = useRef(dirty);
  const discardMessageRef = useRef(discardMessage);
  onCloseRef.current = onClose;
  dirtyRef.current = dirty;
  discardMessageRef.current = discardMessage;

  const requestClose = useCallback(() => {
    if (dirtyRef.current && discardMessageRef.current && !window.confirm(discardMessageRef.current)) return;
    onCloseRef.current();
  }, []);

  useEffect(() => {
    const layerToken = token.current;
    const root = document.getElementById('root');
    previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousLayer = modalStack.at(-1);
    if (previousLayer) {
      const previousElement = modalElements.get(previousLayer);
      if (previousElement) previousElement.inert = true;
    }
    modalStack.push(layerToken);
    if (layerRef.current) modalElements.set(layerToken, layerRef.current);

    if (scrollLockCount === 0) previousBodyOverflow = document.body.style.overflow;
    scrollLockCount += 1;
    document.body.style.overflow = 'hidden';

    if (root) {
      if (rootInertCount === 0) previousRootInert = root.inert;
      rootInertCount += 1;
      root.inert = true;
    }

    const focusFrame = window.requestAnimationFrame(() => {
      const surface = surfaceRef.current;
      if (!surface || modalStack.at(-1) !== layerToken) return;
      const target = initialFocusRef?.current ?? focusableElements(surface)[0] ?? surface;
      target.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (modalStack.at(-1) !== layerToken || !surfaceRef.current) return;
      const nestedModal = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-modal-focus-managed="true"]') : null;
      if (nestedModal && nestedModal !== surfaceRef.current) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        requestClose();
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = focusableElements(surfaceRef.current);
      if (!focusable.length) {
        event.preventDefault();
        surfaceRef.current.focus();
        return;
      }
      const first = focusable[0]!;
      const last = focusable.at(-1)!;
      if (!surfaceRef.current.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(focusFrame);
      document.removeEventListener('keydown', handleKeyDown);
      const stackIndex = modalStack.lastIndexOf(layerToken);
      if (stackIndex >= 0) modalStack.splice(stackIndex, 1);
      modalElements.delete(layerToken);
      const nextLayer = modalStack.at(-1);
      if (nextLayer) {
        const nextElement = modalElements.get(nextLayer);
        if (nextElement) nextElement.inert = false;
      }

      scrollLockCount = Math.max(0, scrollLockCount - 1);
      if (scrollLockCount === 0) document.body.style.overflow = previousBodyOverflow;

      if (root) {
        rootInertCount = Math.max(0, rootInertCount - 1);
        if (rootInertCount === 0) root.inert = previousRootInert;
      }

      const target = previousFocus.current;
      if (target?.isConnected) window.requestAnimationFrame(() => target.focus());
    };
  }, [initialFocusRef, requestClose]);

  const surfaceContent = children(requestClose);
  const setSurfaceRef = (element: HTMLElement | null) => { surfaceRef.current = element; };
  const surface = surfaceAs === 'form' ? (
    <form ref={setSurfaceRef} className={surfaceClassName} role={role} aria-modal="true" aria-label={ariaLabel} aria-labelledby={labelledBy} tabIndex={-1} onSubmit={onSubmit}>
      {surfaceContent}
    </form>
  ) : (
    <section ref={setSurfaceRef} className={surfaceClassName} role={role} aria-modal="true" aria-label={ariaLabel} aria-labelledby={labelledBy} tabIndex={-1}>
      {surfaceContent}
    </section>
  );
  return createPortal(
    <div ref={layerRef} className={backdropClassName} role="presentation" onMouseDown={(event) => { if (closeOnBackdrop && event.target === event.currentTarget) requestClose(); }}>
      {surface}
    </div>,
    document.body,
  );
}
