# DeckMonitor 0.13 모듈 인계

StrataOps deck13b에서 src/paths.rs, ui/modules.js 초안을, deck13c에서 ui/metrics.js, ui/panel.js 초안을 생성하고 별도 검수했다. 통합 시 경로 구분자, 단위와 번역, 모듈 검증 및 재열기 처리를 교정했다.

## 버튼에서 새 기능 열기

1. ui/panel.js처럼 open()을 제공하는 독립 UI 파일을 만들고 ui/index.html에서 deck.js 전에 로드한다. 시스템 설정을 바꾸는 동작에는 별도 명시적 적용 절차를 둔다.
2. ui/deck.js의 monitor 등록부 옆에 DeckModules.register('equalizer','이퀄라이저',()=>Equalizer.open())와 icons.equalizer를 추가한다. ID는 센서 및 기존 동작과 겹치지 않는 영구 키를 사용한다. 이퀄라이저는 아직 구현하지 않았다.
3. 버튼 편집과 독의 선택지는 LABELS에서 만들어지고 invoke가 등록된 모듈을 먼저 처리한다. 외부 스크립트 로딩은 지원하지 않는다.
4. 추가 네이티브 기능은 입력 범위를 제한한 전용 명령으로 제공한다. 모듈이 닫히면 구독을 해제한다.

## 센서

ui/meters.js가 보이는 카드와 상세 창에서 필요한 그룹을 합쳐 초당 한 번 수집한다. ui/metrics.js에 표시명, 단위, 그래프 범위를 등록하고 ui/panel.js에 그룹을 추가한다. Rust 수집은 src/telemetry.rs에서 조합한다. 미측정은 null 또는 키 생략으로 처리한다.

## 회귀 검사

cargo test --locked --release, npm test, node tests/monitor.cjs, node tests/home.cjs, node tests/atelier.cjs, node tests/tide.cjs. 실제 온도와 전력은 지원 센서가 연결된 환경에서 추가 대조가 필요하다.

## 0.14 인계

홈 기능은 ui/inline.js의 InlineDeck.open(title, node)로 연다. 새 모달이나 별도 창을 만들지 않는다. 닫을 때 section의 dispose 이벤트에서 필요한 자원을 정리한다. ui/mixer.js는 세션별 상태를 사용자 조작 후 다시 조회한다. 스피커와 헤드폰을 바꾸는 동작은 active render endpoint 목록에서 다시 확인한 ID만 허용한다.

StrataOps deck14 및 deck14inline에서 오디오 세션, 믹서, 홈 패널 초안을 생성했다. Rust 초안에 잘못된 COM 서명과 GUID가 있어 프로젝트 windows 0.62 바인딩 기준으로 다시 작성했다. PolicyConfig ABI 참고 자료는 https://github.com/LizardByte/Sunshine/blob/master/src/platform/windows/PolicyConfig.h 이다. 소스와 이미지는 가져오지 않았다. 확인 항목은 tests/monitor.cjs 및 src/audio.rs의 읽기 전용 시험에 있다. 실제 볼륨과 장치 변경, 물리 터치 검증은 별도 진행한다.

## 0.14.1 투명 모듈

StrataOps deck141의 페이지 이동과 투명 스타일 초안을 적용했다. ui/inline.js가 홈 왼쪽 위젯과 하단 독의 위치를 고려해 영역을 정한다. 패널 바탕색과 블러를 사용하지 않는다. 모니터링은 논리 프로세서 12개씩, 오디오는 사용 가능한 높이에 따라 페이지를 나눈다. tests/monitor.cjs에서 16:10 창 세 크기와 30개 세션을 검사한다.

## 0.15.0

StrataOps deck15의 SVG 및 설정 저장 모듈 초안을 ui/art.js로 통합했다. 원형은 현재값만, 선 그래프는 최근 60회만 사용한다. ui/signal-settings.js는 설정 메뉴와 상세 모니터링이 공유한다. tests/signals.cjs에서 기준 역전 거부, 온도 색, 저장 및 복원, 해상도별 화면 넘침을 검사한다.

## 0.16.1

StrataOps deck161의 측정 초안과 검수 기준을 적용했다. ui/label-fit.js는 독과 실행 버튼의 실제 폭, 글꼴, 패딩, 높이를 읽고 필요시 두 줄과 가로 축소를 사용한다. tests/labels.cjs에서 한국어와 영어, 16:10 네 해상도를 검사한다. 기존 Tauri 식별자와 저장 키는 이전 버전과의 호환을 위해 유지한다.
