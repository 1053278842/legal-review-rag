import { reactive } from 'vue'
import type { ReviewSessionState } from '../types'

function initialState(): ReviewSessionState {
  return {
    step: 0,
    phase: 'idle',
    document: null,
    templateMatch: null,
    diffRows: [],
    findings: [],
    report: null,
    processIndex: 0,
  }
}

export const session = reactive<ReviewSessionState>(initialState())

export function resetSession(): void {
  Object.assign(session, initialState())
}
