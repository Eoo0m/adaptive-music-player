# Caro Frontend

## Overview
AI 기반 음악 추천 플레이어 프론트엔드. React + TypeScript SPA.

## Tech Stack
- **Framework**: React 19 + TypeScript (Vite)
- **상태관리**: Zustand
- **Deploy**: Cloudflare Pages (git push → 자동 빌드/배포)
- **Build**: `cd react-app && npm run build` → `react-app/dist/`
- **Backend**: https://api.caromusic.kr
- **Domain**: https://caromusic.kr/app

## Project Structure
```
react-app/src/
├── features/
│   ├── player/
│   │   ├── PlayerWidget.tsx   # 플레이어 위젯 UI
│   │   └── useMusicKit.ts     # MusicKit JS SDK 훅 (재생 로직)
│   └── collection/
│       ├── CollectionTray.tsx # 컬렉션 트레이 + 모듈 레벨 상태
│       └── PlaylistBuilder.tsx
├── components/                # 공통 UI (CaroLogo, MusicMap, TrackCard 등)
├── pages/
│   ├── SearchTab.tsx          # 검색탭 (홈 그리드, 검색, 트랙 상세)
│   └── FavoritesTab.tsx       # 찜탭
├── hooks/
│   └── useAuth.ts
├── store/                     # Zustand 전역 상태
├── api/                       # API 함수
├── types.ts
├── styles.css
└── tokens.css
```

> `components/`, `hooks/` 내 일부 파일은 `features/` 하위로의 re-export shim — 실제 코드는 `features/` 에 있음.

## UI 구조
1. **로그인 화면** — Caro 로고 + Apple 로그인 / Google 로그인 / 게스트 버튼
2. **사이드바** (좌측 72px 고정) — 검색 / 찜 / 취향지도 / Apple Music 연동 / 설정
3. **검색 탭**
   - 비검색 상태: 취향지도 트랙 랜덤 샘플 홈 그리드 + 쿼리 제안 카드
   - 검색 중: 로딩 dots
   - 검색 결과: 엔티티(제목/아티스트) + 무드(키워드) 결과 그리드
   - 트랙 클릭: TrackDetailPanel → 유사곡 48개 (로딩 중 shimmer 스켈레톤)
4. **찜 탭** — 프로필 카드 + 저장한 곡 그리드 (5분 캐시)
5. **취향지도 탭** — Canvas 기반 인터랙티브 지도
6. **설정 탭** — 프로필 카드 + 재생방식 선택 + 로그아웃
7. **PlayerWidget** (우측 고정) — 커버 + 재생/정지 + 유사곡 + 다이나믹

## 플레이어 (`features/player/useMusicKit.ts`)
- `play(track)` — 현재 재생 중지 후 새 트랙 재생 (중복재생 방지)
- `togglePlayPause()` — 일시정지/재개
- `nextSimilar()` / `dynamicNext()` — `/next-track`, `/dynamic-next` 호출
- Apple Music 미연동 시 YouTube 검색으로 fallback
- `playerIsPlaying` 상태는 `playbackStateDidChange` 이벤트(state===2)로 동기화
- **프리페치**: 재생 시작 시 유사곡/다이나믹 API 미리 호출 → 버튼 클릭 시 캐시 hit

## 컬렉션 트레이 (`features/collection/CollectionTray.tsx`)
- 모듈 레벨 상태 (`_ctTracks`, `_ctOpen`) + `ctSubscribe()` 패턴
- ct-pill: 검색창 우측 항상 표시, 트랙 추가 시 커버 스택 표시
- `ctToggleTrack()`, `ctIsInTray()`, `ctSetOpen()`, `ctTrackCount()` export

## 찜 캐싱
- `favoritesFetchedAt` timestamp 기반 5분 TTL
- 5분 이내 재방문 시 API 재요청 스킵

## 취향지도 캐싱 (3단계)
1. sessionStorage (`mapCache_<keys>`)
2. DB (`/user-maps/latest`) — 찜 목록 동일하면 hit
3. 재계산 (`/music-map`) — miss 시 호출 후 DB 저장

## Auth
- JWT를 localStorage에 저장 (`auth_token`)
- Apple / Google 로그인 → `/auth/apple|google/login` → JWT 발급
- `authToken`은 Zustand store에서 관리

## Action Logging
모든 유저 행동을 `/log-action`으로 전송:
- `search`, `select_from_search`, `select_from_recommend`, `favorite`, `play`

## Notes
- Cloudflare 캐시로 업데이트 지연 가능 → Cmd+Shift+R 필요
- 배포: `git push origin main` → Cloudflare Pages 자동 빌드
- 모든 재생 경로는 `useMusicKit`의 `play()` 직접 호출로 통일 (이벤트 방식 없음)
