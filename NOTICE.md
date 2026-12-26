# DeckMonitor 제작 기록

## 참고한 프로젝트

기존 개발 기록에 따르면 [OpenDeck](https://github.com/nekename/OpenDeck)의 프로필과 [jonocodes/deckd](https://github.com/jonocodes/deckd)의 상황별 제어 방식을 참고했습니다. [TouchSplit](https://github.com/Aplatt04/TouchSplit)의 터치 처리와 [Lively Wallpaper](https://github.com/lively-community/lively)의 배경 재생 방식도 비교했습니다. 해당 프로젝트의 코드나 이미지를 가져왔다는 기록은 없습니다.

## 포함된 자료

- ui/icons.js에 Lucide 아이콘 경로 일부가 포함됩니다. [Lucide와 Feather 고지 원문](docs/Lucide-LICENSE.txt)을 함께 제공합니다. 공개 후보에서는 Steam, Discord, YouTube, Strata의 식별용 그림을 일반 기능 아이콘으로 교체했습니다.
- 기본 풍경은 이미지 생성 도구로 제작했습니다. 이 풍경에 별똥별과 수면 효과 등을 합성한 무음 영상이 ui/bay.mp4입니다. 제작 도구 실행 파일은 포함하지 않습니다.
- [Windows Rust 의존성 목록](docs/rust-dependencies.txt)은 Cargo가 보고한 패키지와 라이선스 표기입니다. 바이너리 배포용 고지 원문 수집은 별도 확인이 필요합니다.
- Playwright는 화면 테스트용 개발 도구입니다. 앱에 번들하지 않습니다.
- 구현과 검수에 로컬 Strata와 Codex를 사용했습니다.

## 공개 전 남은 작업

자체 코드의 라이선스를 결정하고 앱 아이콘과 기본 배경의 배포 범위를 확인합니다. 실제 기기에서 터치와 미디어 공유를 검증하고 바이너리 배포 시 필요한 고지를 함께 준비합니다.

## Android 앱

- 모바일 아이콘 경로에는 [Lucide와 Feather](mobile/android/src/main/assets/Lucide-LICENSE.txt)가 포함됩니다.
- [ZXing, OkHttp, Okio 고지 및 Apache License 2.0](mobile/android/src/main/assets/NOTICE.txt)
