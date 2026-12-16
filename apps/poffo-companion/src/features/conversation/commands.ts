const resetToken = /(?:^|\s)\/reset(?=\s|$)/gu

export const removeResetCommand = (draft: string): string => draft.replace(resetToken, '')
