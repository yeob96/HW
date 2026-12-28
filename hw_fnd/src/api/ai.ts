import { apiGet, apiSend } from './client'

// 내 AI(Claude·ChatGPT) 연결 — docs/ai-access.md. 서버에서 꺼 두면 아래 주소가 모두 404 다

export type AiService = 'CLAUDE' | 'CHATGPT'

/** AI 서비스가 브라우저에 실어 보낸 연결 요청 (백엔드 AiAccess.Request) */
export interface AiRequest {
  clientId: string | null
  redirectUri: string | null
  responseType: string | null
  state: string | null
  codeChallenge: string | null
  codeChallengeMethod: string | null
  resource: string | null
}

export interface AiAsked {
  service: AiService
  name: string
}

export interface AiConnection {
  service: AiService
  name: string
  approvedAt: string
  lastUsedAt: string | null
}

export interface MyAiConnections {
  /** 회원이 AI 서비스에 붙여 넣을 주소 */
  url: string
  connections: AiConnection[]
}

/** 어느 서비스의 요청인지. 하나라도 어긋나면 400 */
export const checkAiRequest = (request: AiRequest) => apiSend<AiAsked>('/api/ai/connections/check', 'POST', request) as Promise<AiAsked>
/** 허락 — 돌아갈 주소를 받는다 */
export const allowAi = (request: AiRequest) => apiSend<{ redirectTo: string }>('/api/ai/connections', 'POST', request) as Promise<{ redirectTo: string }>
export const refuseAi = (request: AiRequest) => apiSend<{ redirectTo: string }>('/api/ai/connections/refuse', 'POST', request) as Promise<{ redirectTo: string }>

export const fetchAiConnections = (signal?: AbortSignal) => apiGet<MyAiConnections>('/api/ai/connections', { signal })
export const disconnectAi = (service: AiService) => apiSend<null>(`/api/ai/connections/${service}`, 'DELETE')
