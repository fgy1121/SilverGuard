import { useLayoutEffect, useRef, type ReactNode, type RefObject } from 'react';
import { X } from 'lucide-react';

export function Modal({ title, children, onClose, restoreFocusTo }: { title: string; children: ReactNode; onClose: () => void; restoreFocusTo?: RefObject<HTMLElement | null> }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const trigger = restoreFocusTo?.current ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    dialog.showModal();
    return () => {
      dialog.close();
      requestAnimationFrame(() => trigger?.focus());
    };
  }, [restoreFocusTo]);
  return <dialog ref={ref} className="modal" aria-labelledby="modal-title" onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <div className="modal-heading">
      <h2 id="modal-title">{title}</h2>
      <button className="icon-button" type="button" aria-label="关闭对话框" onClick={onClose}><X aria-hidden="true" /></button>
    </div>
    {children}
  </dialog>;
}
