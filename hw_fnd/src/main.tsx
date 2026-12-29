import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './maplibreWorker'
import { startLanguage } from './i18n'
import './index.css'
import App from './App.tsx'

// 사전을 받지 못해도 한국어로는 열린다
void startLanguage().catch(() => {}).then(() =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </StrictMode>,
  ),
)
