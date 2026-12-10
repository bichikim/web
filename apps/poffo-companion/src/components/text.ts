export const formatText = (template: string, values: Readonly<Record<string, string>>): string =>
  template.replace(/\{(?<key>\w+)\}/gu, (placeholder, key: string) => values[key] ?? placeholder)
