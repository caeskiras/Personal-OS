'use client'

/**
 * SidePanel — адаптивная боковая панель для модулей.
 *
 * Мобила (< lg): full-screen overlay поверх контента + backdrop для закрытия.
 * Десктоп (>= lg): фиксированной ширины flex-sibling в потоке документа.
 *
 * panelClass — Tailwind-классы для ширины на десктопе (напр. "lg:w-[420px]").
 * onClose    — вызывается при тапе по backdrop (мобила).
 */
export default function SidePanel({ children, panelClass = 'lg:w-[420px]', onClose }) {
  return (
    <>
      {/* Мобильный backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/60 backdrop-blur-[1px] lg:hidden"
        onClick={onClose}
        aria-hidden
      />
      {/* Панель: full-screen на мобиле, fixed-width на десктопе */}
      <div className={`
        fixed inset-0 max-lg:!w-full z-50 flex flex-col overflow-hidden bg-panel
        lg:relative lg:inset-auto lg:z-auto
        lg:shrink-0 lg:border-l lg:border-surface lg:h-full
        ${panelClass}
      `}>
        {children}
      </div>
    </>
  )
}
