// MapLibre 6 은 지도 타일을 그리는 워커(maplibre-gl-worker.mjs)를 import.meta.url 기준 상대 경로로 찾는데,
// Vite 빌드는 그 파일을 dist 로 내보내지 않는다. 개발 서버에선 node_modules 를 그대로 서빙해서 멀쩡하지만
// 배포본에선 404 → 지도 영역이 통째로 비어 보였다. ?worker&url 로 가져오면 Vite 가 워커와 그 의존(maplibre-gl-shared)을 한 파일로 묶어 assets 에 내보내고 경로를 준다.
import { setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'

setWorkerUrl(workerUrl)
