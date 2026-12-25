import { Link } from 'react-router-dom'
import { Empty, Page } from '../components/platform/PageParts'
import { primaryButton } from '../components/platform/styles'

/** 없는 주소 — 머리말만 있는 빈 화면 대신 돌아갈 길을 보인다 */
export function NotFoundPage() {
  return (
    <Page title="없는 화면이에요">
      <Empty
        action={
          <Link to="/" className={primaryButton}>
            처음으로
          </Link>
        }
      >
        주소가 잘못 적혔거나, 옮겨진 화면이에요.
      </Empty>
    </Page>
  )
}
