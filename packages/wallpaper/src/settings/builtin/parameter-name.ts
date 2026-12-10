import catalog from './parameter-names.json'

const names = new Map(Object.entries(catalog))

interface NamedParameter {
  readonly id: string
  readonly name?: string
}

export const parameterName = (
  parameter: NamedParameter,
  translate?: (name: string) => string,
): string => {
  const name = parameter.name || parameter.id
  return names.get(parameter.id) === name ? (translate?.(name) ?? name) : name
}
