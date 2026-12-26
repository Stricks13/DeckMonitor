# DeckMonitor

[English](README.md) · [Windows x64 다운로드](https://raw.githubusercontent.com/Stricks13/DeckMonitor/2ae460492fcd27c0e259899de1afe456ffd28d73/DeckMonitor-0.20.0-win64.zip) · [Android APK 다운로드](https://raw.githubusercontent.com/Stricks13/DeckMonitor/2ae460492fcd27c0e259899de1afe456ffd28d73/DeckMonitor-0.3.1-android.apk) · [변경 사항과 체크섬](https://github.com/Stricks13/DeckMonitor/releases/tag/v0.20.0)

Windows 보조 모니터나 남는 안드로이드 기기를 PC 제어판으로 활용하세요. 게임을 하면서 GPU 온도를 확인하고, 자주 쓰는 앱을 열거나, 음악 앱의 볼륨만 따로 조절할 수 있습니다.

[![PC 공간 대시보드와 모바일 버튼 덱을 나란히 놓은 데모 화면](docs/deckmonitor-ko.jpg)](docs/windows-ko.jpg)

## 설치와 연결

1. **Windows 0.20.0** — 기존 버전을 트레이에서 종료한 뒤 ZIP 전체를 새 폴더에 풉니다. 같은 폴더에 `WebView2Loader.dll`이 있는지 확인하고 `DeckMonitor-0.20.0.exe`를 실행하세요. Microsoft Edge WebView2 Runtime이 필요합니다. Windows 시험판에는 코드 서명이 없습니다.
2. **Android 0.3.1** — Android 7 이상 기기에 APK를 설치하세요. Android System WebView는 최신 버전을 권장합니다. **데모 모드로 둘러보기**를 누르면 PC 없이 화면을 확인할 수 있습니다.
3. **QR 연결** — 두 기기를 같은 신뢰할 수 있는 네트워크에 연결합니다. PC에서 **설정 → 모바일 연결 · QR → 서버 켜고 QR 표시**를 누르고 휴대전화의 **QR 스캔**으로 읽으세요. 일회용 QR은 2분간 유효합니다. 연결 중에는 PC 앱을 켜 두세요.

PC만 사용할 때는 모바일 연결 서버를 켤 필요가 없습니다. 로그인 시 자동 실행을 사용한다면 새 실행 파일에서 다시 등록하세요.

## 내 책상에 맞게 설정하기

| Windows | Android |
| --- | --- |
| 클래식, 리빙 월페이퍼, 모드 전환, 공간 대시보드, 컴팩트 덱 중 선택 | 가로·세로별로 버튼 배치를 저장하고 세 가지 아이콘 스타일 중 선택 |
| 앱과 파일을 폴더로 묶고 단축키 지정 | 좌우로 밀어 폴더 이동, PC에서 사용 중인 앱에 따라 자동 전환 |
| 하드웨어 상태와 그래프 확인, 앱별 음량 및 출력 장치 변경 | PC 미디어 및 볼륨 조절, 충전 중 시계 모드 사용 |
| 사진과 동영상 배경의 구도 조정 | PC 배경 가져오기, 사진·GIF·영상 선택, PC 테마 연동 또는 독립 테마 사용 |

[![오른쪽에 볼륨 조절기가 있는 모바일 가로 화면](docs/android-landscape.png)](docs/android-portrait.png)

*이미지에는 데모 데이터를 사용했습니다. 표시 가능한 센서는 하드웨어와 드라이버에 따라 달라집니다.*

## 재연결과 보안

- 본인 PC에서 표시한 QR만 스캔하세요. 앱은 QR에 담긴 인증서 지문을 저장해 재연결할 때 확인합니다. 구버전 평문 호환 옵션은 꺼 두세요.
- 기본 포트는 **TCP 47821**입니다. 방화벽은 신뢰하는 개인 네트워크에서만 허용하고 인터넷에 포트를 공개하지 마세요.
- 앱을 다시 열면 마지막 PC에 자동으로 연결합니다. 주소가 바뀌면 PC 검색을 다시 시도하거나 **IP · 포트 직접 지정**에서 새 주소를 입력하세요.
- 응답 시간 초과 후 **Wi-Fi로 직접 재연결**을 선택하면 기기 정책이 허용하는 범위에서 해당 PC 연결만 VPN 밖의 Wi-Fi를 사용합니다. 인증서 검증은 유지됩니다.
- PC의 **연결된 기기**에서 활성 앱 이름 공유와 전원 제어를 각각 허용할 수 있습니다. 둘 다 기본으로 꺼져 있습니다. 전원 제어를 허용하면 휴대전화에서 버튼을 1.8초간 눌러 잠금·절전·재시작·종료를 실행합니다. 먼저 작업을 저장하세요.

## 개발 및 사용 안내

[Windows 빌드와 테스트](README.md#build-and-test) · [모바일 설정과 빌드](mobile/README.md) · [이전 버전 사용 기록](docs/legacy.ko.md)

저작권자의 사전 허가 없이 DeckMonitor의 수정본을 재배포하거나 원본 또는 수정본을 판매할 수 없습니다. 제3자 구성요소에는 [각 구성요소의 라이선스](NOTICE.md)가 적용됩니다.

[커피 한 잔 후원하기](https://buymeacoffee.com/stricks13)
