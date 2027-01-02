# 취향지도(MusicMap) React 마이그레이션 — 시도 역사와 기술 분석

## 핵심 과제

바닐라 JS의 취향지도는 **하나의 클로저 함수(`renderMusicMapCanvas`)** 안에 모든 상태(grid 배열, transform, 이미지 캐시 등)가 뮤테이블 변수로 존재하고, `requestAnimationFrame` 루프가 그것을 직접 그린다. 이것을 React의 선언적 렌더링 모델로 옮기는 과정에서 여러 충돌이 발생했다.

---

## 시도 1: Canvas + React 컴포넌트 wrapper (초기 버전, 커밋 `5c196f2`)

### 방법

React 컴포넌트 안에 `<canvas>` ref를 두고, `useEffect`에서 바닐라의 `renderMusicMapCanvas()` 함수를 그대로 호출한다. 추천 expand 로직도 canvas 클로저 안에 그대로 뒀다.

```
MusicMap (React)
  └─ <canvas ref={canvasRef} />
        └─ renderMusicMapCanvas(canvas, tracks)  ← 바닐라 클로저 그대로
              ├─ grid[]  (mutable)
              ├─ transform (mutable)
              ├─ expandWithRecommend()
              └─ requestAnimationFrame loop
```

### 왜 작동하는 것처럼 보였나

expand 로직이 canvas 클로저 안에 있어서 `grid`를 직접 뮤테이션하고 화면에 바로 반영됐다. 상태가 React 밖에 있으니 stale closure 문제가 없었다.

### 근본 문제

**React가 상태를 전혀 모른다.** `grid`가 바뀌어도 React는 리렌더링하지 않는다. 반대로 React가 리렌더링되면 `useEffect` cleanup → `renderMusicMapCanvas` 재실행 → canvas 초기화 → grid 날아감. 즉 React 상태(favorites, authToken 등)가 바뀔 때마다 지도가 리셋됐다.

호버 버튼을 DOM으로 올리려면 canvas 좌표계와 DOM 좌표계를 동기화해야 했는데, `transform` 상태가 canvas 클로저 안에 갇혀있어서 React에서 접근 불가였다.

---

## 시도 2: D3 zoom + Canvas 렌더링

### 방법

`d3-zoom`을 pan/zoom 상태 관리에 쓰고, canvas는 D3가 계산한 transform으로 그린다.

```
useEffect → d3.zoom().on('zoom', handler) → transform state → canvas redraw
```

### 왜 실패했나

D3 zoom은 DOM 엘리먼트에 `.call(zoom)`으로 붙는다. React의 `useEffect`에서 붙이면 cleanup/재실행 타이밍이 D3 내부 이벤트 등록과 충돌했다. D3가 `pointer-events`를 직접 조작해서 React synthetic event와 간섭이 생겼고, touch 이벤트가 iOS에서 passive listener 경고를 냈다.

결정적으로 D3 zoom의 transform 객체(`d3.ZoomTransform`)는 React state와 별개 객체라, `transform.x/y/k`를 state에 담으면 D3 내부 상태와 desync됐다.

---

## 시도 3: Canvas 유지 + DOM 버튼 오버레이 (`32e2d06`)

### 방법

canvas는 유지하되, 호버 시 `position: fixed`로 DOM 버튼을 canvas 위에 띄운다. canvas의 `mousemove`에서 hovered item을 계산하고, 모듈 레벨 ref(`_setMapHoveredItem`)로 React 컴포넌트에 전달한다.

### 왜 실패했나

canvas 클로저 안의 `transform`(pan/zoom 상태)이 React state와 별개라 DOM 버튼의 `top/left` 계산이 맞지 않았다. 특히 zoom 중이나 pan 직후에 버튼이 엉뚱한 위치에 그려졌다. canvas 좌표 → screen 좌표 역산 공식을 맞추는 것 자체가 fragile했다.

---

## 시도 4: useState로 items 관리 + Canvas 렌더링 (실패)

### 방법

`grid` 배열을 `useState`로 올리고, state가 바뀌면 canvas를 다시 그린다.

```
items (React state)
  → useEffect([items]) → canvas clear → redraw
```

### stale closure 문제

`expandWithRecommend`는 `useCallback`으로 감싼 async 함수다. 클릭 시점의 `items` state를 캡처하고, await 후에 그 캡처된 값으로 `setItems`를 계산한다. 그런데 await 중간에 다른 expand가 실행되면 state가 바뀌어 있고, 첫 번째 expand의 클로저는 **옛날 items**를 보고 계산한다 → 나중 expand가 첫 번째 expand의 결과를 덮어쓴다.

```
// 문제 패턴
const handleExpand = useCallback(async (track) => {
  const cur = items;  // 클릭 시점에 캡처됨 (stale)
  // ... await fetchRecommend() ...
  setItems([...cur, ...newItems]);  // await 후엔 items가 이미 바뀌어 있을 수 있음
}, [items]);  // items가 deps에 있으면 클릭할 때마다 함수 재생성 → timer 꼬임
```

`useCallback`의 `deps`에 `items`를 넣으면 items가 바뀔 때마다 함수가 새로 생기고, `TrackTile`에 넘긴 ref들이 무효화되며, 싱글/더블클릭 타이머가 꼬였다.

---

## 시도 5: canvas 완전 제거 + 순수 DOM 렌더링 — **현재 방법**

### 방법

canvas를 없애고 각 타일을 `<div>`로 렌더링한다. pan/zoom은 `transform: translate/scale` CSS로 처리하고, 이벤트는 native DOM 이벤트를 직접 붙인다.

```
<div style="transform: translate(tx, ty) scale(k)">
  {items.map(item => <TrackTile ... />)}
</div>
```

### stale closure를 `itemsRef` + `forceRender`로 해결

```ts
const itemsRef = useRef<GridItem[]>([]);
const [, forceRender] = useState(0);

const setItems = useCallback((updater) => {
  const next = typeof updater === 'function' ? updater(itemsRef.current) : updater;
  itemsRef.current = next;       // 즉시 동기화 — 다음 setItems 호출이 stale을 안 봄
  forceRender(n => n + 1);       // React 리렌더 트리거
}, []);
```

`useState`의 setter는 React가 배치(batch) 처리하기 때문에 `setState` 직후에도 `state` 변수는 여전히 옛날 값이다. 반면 `useRef`는 `.current`를 쓰는 순간 항상 최신값이다. `setItems` wrapper가 `itemsRef.current`를 즉시 업데이트하기 때문에, async 함수 안에서 여러 번 `setItems`를 호출해도 항상 최신 items를 기반으로 계산한다.

### col/row 직접 저장으로 역산 오류 제거

초기에는 `GridItem`에 `px/py`(픽셀 좌표)만 저장하고, expand 시 `col = Math.round(px / STEP)`으로 역산했다. 부동소수점 오차로 col이 ±1 틀리는 경우가 생겨 BFS 중심점이 어긋났다.

해결: `GridItem`에 `col, row, colOffset, rowOffset`을 직접 저장.

```ts
type GridItem = {
  track: Track;
  col: number;
  row: number;
  colOffset: number;
  rowOffset: number;
  px: number;      // = col * STEP - colOffset * STEP
  py: number;      // = row * VSTEP - rowOffset * VSTEP
};
```

### pan/zoom: D3 제거 → native 이벤트

`useEffect([loading])`에서 `mousedown/mousemove/mouseup/wheel/touchstart/touchmove/touchend`를 직접 붙인다. transform은 `transformRef.current`에 즉시 쓰고 `setTransform`으로 React에도 알린다. D3 의존성 제거로 touch passive 경고도 없어졌다.

### didDragRef: 드래그 후 오발 클릭 차단

`mousedown` → `mousemove` 4px 이상 → `didDragRef.current = true` → `mouseup` → (다음 프레임) `false`. 타일의 `onClick`에서 `didDragRef.current`가 true면 클릭 무시.

---

## 왜 시도 5를 처음부터 못 했나

### 1. canvas 집착

바닐라가 canvas 기반이라 "canvas를 React로 감싸자"는 발상이 자연스러웠다. canvas를 버리는 것 = 바닐라의 핵심 렌더링 엔진을 버리는 것이라 큰 결정처럼 느껴졌다.

실제로는 canvas의 역할이 "DOM이 없을 때 직접 픽셀을 그리는 것"이고, React는 DOM을 선언적으로 관리하는 것이므로 처음부터 충돌 관계였다. 타일 수가 수십~수백 개 수준이면 DOM div가 canvas보다 느릴 이유가 없다.

### 2. stale closure를 "deps 추가"로 해결하려 했음

React hooks의 lint 규칙은 "useCallback deps에 모든 외부 변수를 넣어라"이다. `items`를 deps에 넣으면 함수가 계속 재생성되고, 그 함수를 타이머에 넘기면 타이머가 꼬인다. 올바른 해결책은 `useRef`로 항상 최신값을 가리키는 것인데, 이 패턴을 떠올리는 데 시간이 걸렸다.

### 3. D3가 "표준 답안"처럼 보였음

D3 zoom은 pan/zoom 구현의 대표적 라이브러리다. 그러나 D3는 DOM을 직접 조작(imperative)하는 라이브러리고 React는 선언적이라, 두 개를 같은 DOM 노드에 붙이면 소유권 충돌이 생긴다. native 이벤트 20줄이 D3 의존성보다 훨씬 단순하고 충돌도 없다.

---

## 결론 — 각 방법의 핵심 문제 한 줄 요약

| 시도 | 핵심 문제 |
|---|---|
| Canvas wrapper | React 리렌더 시 canvas 초기화 → grid 날아감 |
| D3 zoom | React와 DOM 소유권 충돌, touch passive 경고 |
| DOM 버튼 + canvas | canvas transform ↔ DOM 좌표 역산 fragile |
| useState items | stale closure — await 후 setItems가 옛날 items 기반으로 계산 |
| **itemsRef + forceRender + DOM tiles** | **해결: ref로 항상 최신 items, canvas 제거로 좌표계 통일** |
