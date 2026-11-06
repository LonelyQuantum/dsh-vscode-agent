/** Context-menu operation feedback, separate from plugin display metadata. */
export const dictionaries = {
  zh: { failed: '操作失败，请重试', retry: '重试' },
  en: { failed: 'Could not complete the action. Try again.', retry: 'Retry' },
  ja: { failed: '操作に失敗しました。再試行してください。', retry: '再試行' },
  es: { failed: 'No se pudo completar la acción. Inténtelo de nuevo.', retry: 'Reintentar' },
  fr: { failed: 'Impossible de terminer l’action. Réessayez.', retry: 'Réessayer' },
  de: { failed: 'Die Aktion konnte nicht abgeschlossen werden. Versuchen Sie es erneut.', retry: 'Erneut versuchen' },
  ru: { failed: 'Не удалось выполнить действие. Повторите попытку.', retry: 'Повторить' },
  pt: { failed: 'Não foi possível concluir a ação. Tente novamente.', retry: 'Tentar novamente' },
} satisfies Record<string, { failed: string; retry: string }>
