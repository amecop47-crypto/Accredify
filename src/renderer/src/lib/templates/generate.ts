import type { DocumentType, TemplateConfirmedMapping, TemplateRecord } from '@shared/types'
import { buildDocxTemplateContext, type CourseFileRenderPayload } from './data-builder'
import { fillPlaceholderTemplate } from './filler-tags'
import { fillPlainTemplate } from './filler-ooxml'

export function generateCourseFileDocx(params: {
  templateBuffer: ArrayBuffer
  template: TemplateRecord
  payload: CourseFileRenderPayload
  documentType: DocumentType
}): Uint8Array {
  const { templateBuffer, template, payload, documentType } = params

  if (template.mode === 'placeholder') {
    const context = buildDocxTemplateContext(payload)
    return fillPlaceholderTemplate(templateBuffer, context)
  }

  const confirmed = template.confirmed_mapping as TemplateConfirmedMapping | undefined
  if (!confirmed || !Array.isArray(confirmed.targets) || confirmed.targets.length === 0) {
    throw new Error(
      'Plain template mapping has not been confirmed yet. Please confirm the mapping in the Template Analysis panel first.'
    )
  }

  return fillPlainTemplate(templateBuffer, confirmed, payload, documentType)
}
