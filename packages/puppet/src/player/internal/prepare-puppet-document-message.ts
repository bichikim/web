import {parseDocument, type ParseDocumentResult, parseDocumentValue} from '../parse-document'
import {parseDocumentBlob} from '../parse-document-blob'
import {compactDocumentTextures} from '../texture-assets'
import {preparedRuntimeSection, preparedTextures} from './prepared-document'
import type {PreparePuppetDocumentRequest} from './prepare-puppet-document-request'
import type {PreparePuppetDocumentResponse} from './prepare-puppet-document-response'

const prepareDocument = async (
  request: PreparePuppetDocumentRequest,
): Promise<ParseDocumentResult> => {
  switch (request.type) {
    case 'document':
      return parseDocumentValue(request.document)
    case 'source':
      return parseDocument(request.source)
    case 'blob':
      return parseDocumentBlob(request)
    default: {
      const exhaustive: never = request
      return exhaustive
    }
  }
}

export const preparePuppetDocumentMessage = async (
  request: PreparePuppetDocumentRequest,
): Promise<PreparePuppetDocumentResponse> => {
  try {
    const result = await prepareDocument(request)
    if (!result.ok) {
      return result
    }
    const runtimeSection = preparedRuntimeSection(result.document)
    const textures = preparedTextures(result.document)
    return {
      document: compactDocumentTextures(result.document),
      ok: true,
      ...(runtimeSection === undefined ? {} : {runtimeSection}),
      ...(textures === undefined ? {} : {textures}),
    }
  } catch (error) {
    return {
      error: {message: error instanceof Error ? error.message : String(error)},
      type: 'error',
    }
  }
}
