/** Context-menu operation feedback, separate from plugin display metadata. */
export const dictionaries = {
  zh: { back: '返回', failed: '操作失败，请重试', retry: '重试' },
  en: { back: 'Back', failed: 'Could not complete the action. Try again.', retry: 'Retry' },
  ja: { back: '戻る', failed: '操作に失敗しました。再試行してください。', retry: '再試行' },
  es: { back: 'Atrás', failed: 'No se pudo completar la acción. Inténtelo de nuevo.', retry: 'Reintentar' },
  fr: { back: 'Retour', failed: 'Impossible de terminer l’action. Réessayez.', retry: 'Réessayer' },
  de: { back: 'Zurück', failed: 'Die Aktion konnte nicht abgeschlossen werden. Versuchen Sie es erneut.', retry: 'Erneut versuchen' },
  ru: { back: 'Назад', failed: 'Не удалось выполнить действие. Повторите попытку.', retry: 'Повторить' },
  pt: { back: 'Voltar', failed: 'Não foi possível concluir a ação. Tente novamente.', retry: 'Tentar novamente' },
} satisfies Record<string, { back: string; failed: string; retry: string }>
