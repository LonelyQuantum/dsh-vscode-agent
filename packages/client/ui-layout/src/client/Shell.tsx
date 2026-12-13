/** Stable application root: content replacements retain shared overlay entries. */
import type { PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots/client'
import css from './Shell.module.css'

/**
 * Compose replaceable application content with the persistent floating layer.
 * @param props Framework-authorized child renderers.
 * @returns Application content and the shared overlays.
 */
export function Shell({ renderSlot }: PropsRenderSlots<'shell.content' | 'shell.overlay'>) {
  return <div className={css.shell}>
    {renderSlot('shell.content', {})}
    <div className={css.overlayLayer} data-shell-overlay>{renderSlot('shell.overlay', {})}</div>
  </div>
}
