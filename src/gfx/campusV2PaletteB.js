// 캠퍼스 맵 새 그림체(B방식)의 색. 쓰는 곳: campusV2PaintB.js(바닥 · 소품) · campusV2BuildingsB.js(건물 외관). 기준: docs/GRAPHICS.md 14장.
// 색은 참고 사진(2026.09)을 보고 고른 값이며, 기존 베이지 길과 만나도 튀지 않게 따뜻한 회색을 바탕으로 했습니다.
export const B_PALETTE = {
  // 보행로(회색 블록 포장) · 진회색 띠 · 차도 · 주차장 선
  pave: "#cdc8b9", paveAlt: "#c5c0b1", paveLight: "#d6d1c3", paveJoint: "#b9b4a5",
  band: "#9c9d98", bandJoint: "#8e8f8a",
  road: "#bcb7a9", roadAlt: "#b4afa1", roadJoint: "#a8a395", parkingLine: "#eeeade", yellowLine: "#d9b94e",
  // 정문 광장(따뜻한 분홍빛 블록)
  plaza: "#d9c4b2", plazaAlt: "#d0baa7", plazaLight: "#e3d0bf", plazaJoint: "#c2ab98",
  // 분수 광장(붉은 벽돌빛 포장) · 분수(흰 수조 · 받침 기둥 · 지구본)
  brick: "#b98b79", brickAlt: "#ae806f", brickLight: "#c69987", brickJoint: "#a07464",
  basin: "#f1f3f0", basinShade: "#c3cacb", basinCup: "#3f9fd6", globe: "#e6ebee", globeShade: "#b4bec6", globeLand: "#5d6f7d",
  // 바깥 도로(아스팔트)
  asphalt: "#8f9291", asphaltDark: "#878a89", asphaltDash: "#dcdcd4",
  // 경사로(계단 아님): 높은 쪽이 밝고 낮은 쪽이 어두운 또렷한 3단계(섞지 않음) + 단계마다 줄눈. roadRamp는 차도 위 경사로
  ramp0: "#e8e4d9", ramp1: "#c9c3b3", ramp2: "#a39d8c", rampJoint0: "#d0cbbe", rampJoint1: "#b3ad9d", rampJoint2: "#8e8878",
  roadRamp0: "#d6d1c4", roadRamp1: "#b9b3a4", roadRamp2: "#968f80", roadRampJoint0: "#bfbaac", roadRampJoint1: "#a49e8f", roadRampJoint2: "#827b6d",
  // 화강석: 경계석 · 계단 · 스탠드 · 턱
  curb: "#e6e3da", curbFace: "#aeaba0",
  granite: "#d7d4ca", graniteLight: "#ebe8df", graniteMid: "#b9b6ab", graniteDark: "#8f8d85",
  // 잔디(초록) · 잔디 경사면 · 숲 바닥
  lawn: "#7ab356", lawnDark: "#6ca64c", lawnLight: "#8bc263", lawnPatch: "#80b95a", tuft: "#57913f", shade: "#72aa50",
  slope: "#62994a", slopeDark: "#53893f", slopeLight: "#97cc6e",
  forestFloor: "#5c9646", forestPatch: "#64a04b",
  // 판석 징검다리 · 흙길
  stone: "#8b9094", stoneDark: "#7b8186", stoneLight: "#9da3a5",
  sand: "#d2c5a3", sandDark: "#c5b792",
  // 운동장 · 트랙 · 코트 · 물
  turf: "#3f9153", turfDark: "#38844a", fieldLine: "#f2f0e6", track: "#b85c44", trackDark: "#aa523c", court: "#d9c59b", courtDark: "#cdb98e",
  water: "#62aed6", waterLight: "#a4d6ee", waterDark: "#4f97c2",
  // 나무 · 은행나무(진입로) · 화분 · 긴 의자
  canopy: "#3f8346", canopyMid: "#5a9e4e", canopyLight: "#7dbb5e", canopyDark: "#2f6a3a",
  ginkgo: "#8aae3c", ginkgoMid: "#a8c44c", ginkgoLight: "#c9db66", ginkgoDark: "#6c8f30",
  pot: "#b5674a", potLight: "#cf8563", potDark: "#8a4a35",
  bench: "#a9794c", benchLight: "#c79763", benchDark: "#7f5836",
  // 건물 공통: 처마 · 지붕 · 유리창 · 문
  eave: "#f4f6f3", eaveFace: "#dde3e0", eaveShade: "#3c5565",
  roofBase: "#cfd6d2", roofSpeck: "#c6cdc9", roofRim: "#e4e9e5", roofShade: "#b3bcb8", roofEdge: "#3c4a52",
  roofGray: "#aab3b0", roofGrayRim: "#c5cdca", roofGrayShade: "#96a09d",
  roofGreen: "#5f9a78", roofGreenRim: "#86b79a", roofGreenShade: "#4d8465",
  roofGreenDark: "#437a5e", roofGreenDarkRim: "#659a80", roofGreenDarkShade: "#356650",
  roofTeal: "#5f97a3", roofTealRim: "#86b6bf", roofTealShade: "#4d818c",
  solar: "#3f627a", solarLine: "#8fb3c6", unit: "#9ba7a4",
  winB: "#557d94", winBLight: "#8db3c6", winBDark: "#3e6074",
  doorGlass: "#2f4a57", doorGap: "#1f3440", canopyTop: "#a9b3b0", canopyFace: "#7f8b88", portico: "#e3b93f",
  plinth: "#56656c",
  // 벽 재질: 흰 벽 · 베이지 석재 · 분홍 화강암 · 회색 석재
  wallWhite: "#ebe8df", wallShade: "#cfcbc0", wallLine: "#dad6cb",
  beige: "#e6dcc4", beigeShade: "#cbbfa5", beigeLine: "#d6cbb2",
  stoneWall: "#e2dccd", stoneWallShade: "#c6bfae", stoneWallLine: "#d1cabb", stoneWallLight: "#f3efe4",
  pinkStone: "#d7ab9c", pinkShade: "#bb9082", pinkLine: "#c79b8c",
  // 본관: 열주(흰 기둥 · 기둥 사이 그늘) · 탑의 밝은 석재 · 세로 창 줄
  column: "#fbf8ef", columnShade: "#d9d3c4", porticoShade: "#8d8677", porticoDeep: "#6f695c", pediment: "#ece7da",
  towerWall: "#f1ede2", towerShade: "#d5cfc0", towerLine: "#e2ddd0", towerWin: "#6f93a6",
  // 본관(12/1 다시 그림): 아이보리 석재 3단계 · 흰 기둥 · 기둥 사이 그늘 · 청록 유리 3단계 · 남색 마크
  mainIvory: "#f4efe2", mainIvoryMid: "#ddd6c4", mainIvoryShade: "#bdb5a1", mainColumn: "#fffdf6", mainRecess: "#5e5a51",
  mainGlass: "#3d8f98", mainGlassLight: "#74bcc0", mainGlassDark: "#2f6f79", mainNavy: "#23366f",
  grayStone: "#c3c8c7", grayShade: "#a4abaa", grayLine: "#b3b9b8", grayFin: "#dfe3e1",
  // 도서관: 유리 커튼월(하늘색 3단계 + 흰 멀리온 · 층 띠) · 받침층(진한 청록) · 석재 코어
  glass: "#6fb0d2", glassLight: "#93c9e2", glassDark: "#5596bd", glassShine: "#c6e6f2", glassBand: "#f1f5f3", mullion: "#cfe4ec",
  topGlass: "#3d7391", recess: "#2b4656",
  podium: "#2f7884", podiumLight: "#4a98a2", podiumDark: "#245f6b", podiumLine: "#9fcfd2", podiumCap: "#dfe8e6",
  terrace: "#d5dbd8", rail: "#8ea2a8", brace: "#e9eeec",
  core: "#bcc2c1", coreShade: "#99a1a0",
  // 본관 앞 데크 계단(어두운 갈색 나무 데크) · 콘크리트 블록 · 회색 옆벽 · 검은 난간
  deck: "#7b5b44", deckLight: "#96735a", deckDark: "#523b2d", deckLine: "#6a4d3a", deckDeep: "#664a38", deckDeeper: "#553d2f",
  concrete: "#cfcec8", concreteShade: "#a3a29c", wallStone: "#bdbeb9", wallStoneShade: "#93948f", rail: "#23272b",
  // 지하주차장 경사로(안쪽으로 갈수록 어두운 4단계) · 터널 · 간판
  rampP0: "#aeafab", rampP1: "#949592", rampP2: "#7b7c7a", rampP3: "#5f6060", tunnel: "#16181b", tunnelLamp: "#f6ecb4", warn: "#e3b935", signBand: "#3b4045", signP: "#f4c531",
  // 미네르바 입구: 꺼진 마당 바닥(어두운 화강석) · 금색 글자 · 대나무
  courtFloor: "#84827b", courtJoint: "#6e6c66", gold: "#c9a23a", goldDeep: "#a9801c", goldShadow: "#e0d4a8", bamboo: "#6aa63f", bambooDark: "#3f7a2e", soil: "#4f6a3c",
  // 사이버관(12/1): 회백색 석재 타일 벽 · 깊은 창 · 진회색 석재 · 캔틸레버 아래 그늘 · 옅은 청록 유리 상자 · 유리 커튼월 · 세로 루버 · 은색 조형물
  cyWall: "#ecebe6", cyJoint: "#dcdbd5", cyShade: "#bebdb7", cyWin: "#55778a", cyWinDeep: "#2f4656", cyWinSill: "#f7f6f2",
  cyStone: "#62666a", cyStoneDark: "#4a4e52", cySoffit: "#2b3035", cySoffitEdge: "#8e9296",
  cyBox: "#a8d5cd", cyBoxLight: "#d4ece7", cyBoxDark: "#7db5ae", cyBoxLine: "#eef7f4",
  cyCurtain: "#4d98a4", cyCurtainLight: "#8fc8cd", cyCurtainDark: "#3a7c88", cyFin: "#cfd2d0", cyFinDark: "#70777a", cySilver: "#dfe6ea", cySilverDark: "#8f9aa2",
  // 역사관 남쪽 분수 수반: 검푸른 물 3단계 + 잔물결 · 물줄기(흰색 · 옅은 하늘색)
  fountainWater: "#24465c", fountainMid: "#2f5a73", fountainDeep: "#1a3446", fountainLight: "#5c8ea8", fountainSpark: "#cfe6f0", jet: "#f7fbfd", jetBlue: "#bfe0ef",
  // 운동장 골대(그물) · 농구 골대(기둥 · 백보드 · 링)
  goalNet: "#dfe4e4", goalNetDark: "#9aa5a8", hoopPole: "#5b656b", backboard: "#f6f7f4", backboardShade: "#b9c2c4", hoopRim: "#e0702e",
  // 신관(12/2): 청록빛 유리 커튼월 4단계 + 흰 멀리온 · 반사 · 기하 무늬, 유리 로비(흰 틀), 캔틸레버 밑 그늘, 회갈색 금속 기단, 철제 바깥 계단 + 빨간 기둥, 회색 코어, 붉은 벽돌 단
  nhGlass: "#58aab4", nhGlassLight: "#93d2d6", nhGlassDark: "#3f8c99", nhGlassDeep: "#2d6f7d", nhMullion: "#b9e0e2", nhBand: "#dff1f0", nhShine: "#e8f8f6", nhPattern: "#7fc6c8",
  nhLobby: "#8cc8cb", nhLobbyDark: "#5a99a2", nhFrame: "#f5f7f4", nhSoffit: "#262c31", nhSoffitEdge: "#dfe6e4",
  nhBronze: "#5d5349", nhBronzeLight: "#766a5d", nhBronzeDark: "#463e37", nhSteel: "#3a4046", nhSteelLight: "#69727a", nhRed: "#c93c31",
  nhCore: "#b4bab9", nhCoreShade: "#8f9796", nhBrick: "#ad5440", nhBrickDark: "#8c4133", nhBrickLight: "#c66e56",
  // 일반대학원 지붕(12/2 18차 손질): 회백색 화강석 격자 틀(밝은 윗면 · 틀 · 안쪽 그늘 · 칸 속 깊은 그늘) + 짙은 녹색 방수 바닥(줄눈 · 배수구) + 옥상 설비
  gdFrameLight: "#f4f1ea", gdFrame: "#e1ddd2", gdFrameShade: "#b8b2a5", gdCell: "#4a5a50", gdCellDeep: "#33403a",
  gdMembrane: "#335c4a", gdMembraneLine: "#294c3d", gdMembraneLight: "#3d6956", gdDrain: "#18221f", gdDrainRim: "#8e9893",
  gdUnitTop: "#c3cac7", gdUnit: "#9ba5a2", gdUnitSide: "#6f7a78", gdFan: "#4b5559",
  // 소품
  lampPole: "#dfe2e0", lampDark: "#4a5258",
  letter: "#f6f4ec", letterShade: "#5f6166", heart: "#d9443f", heartLight: "#ee7a70",
};
