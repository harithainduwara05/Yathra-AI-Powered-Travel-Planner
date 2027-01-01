import { useEffect, useRef } from 'react'

/** A small window over the page for one decision. The browser keeps the focus inside; Escape calls `onClose`. */
export default function Popup({ title, onClose, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])

  return (
    <dialog
      ref={ref} aria-labelledby="popup-title" onCancel={(e) => { e.preventDefault(); onClose() }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-3xl border border-white/80 bg-white p-6 text-ink shadow-glass-lg backdrop:bg-ink/50 backdrop:backdrop-blur-sm"
    >
      <h2 id="popup-title" className="text-xl font-extrabold tracking-tight">{title}</h2>
      {children}
    </dialog>
  )
}
